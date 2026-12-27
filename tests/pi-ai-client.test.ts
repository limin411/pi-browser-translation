import { afterEach, describe, expect, test } from "bun:test";
import { fauxAssistantMessage, fauxProvider, fauxText } from "@earendil-works/pi-ai/providers/faux";
import {
  classifyUpstreamError,
  createBrowserModels,
  createPiAiTranslator,
  resolveModelForConfig,
} from "../extension/core/pi-ai-client.js";
import {
  buildSystemPrompt,
  CUSTOM_PROVIDERS,
  formatSegmentsUserMessage,
  parseTranslationArray,
  redactErrorText,
  validateAiConfig,
  validateTranslateConfig,
} from "../extension/core/protocol.js";
import {
  formatContextWindow,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "../extension/core/provider-catalog.js";
import {
  buildCacheKey,
  createTranslatorService,
  LRUCache,
  Semaphore,
} from "../extension/core/translator-service.js";

const servers: Array<ReturnType<typeof Bun.serve>> = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    try {
      await server.stop(true);
    } catch {
      // Ignore cleanup failures.
    }
  }
});

describe("@earendil-works/pi-ai catalog, client, and translator service (offline)", () => {
  test("provider catalog exposes built-in and custom providers with lowest thinking clamping", () => {
    expect(PROVIDER_CATALOG.length).toBeGreaterThanOrEqual(23);
    expect(getProviderCatalogEntry("minimax-cn")).not.toBeNull();
    expect(getProviderCatalogEntry("deepseek")).not.toBeNull();
    expect(getProviderCatalogEntry("openai")).not.toBeNull();
    expect(getProviderCatalogEntry("anthropic")).not.toBeNull();
    expect(getProviderCatalogEntry("google")).not.toBeNull();
    expect(getProviderCatalogEntry(CUSTOM_PROVIDERS.OPENAI)?.requiresBaseUrl).toBe(true);
    expect(getProviderCatalogEntry(CUSTOM_PROVIDERS.OPENAI)?.allowsEmptyApiKey).toBe(true);

    const minimaxFlash = getCatalogModel("minimax-cn", "MiniMax-M3.1-Flash");
    expect(minimaxFlash).not.toBeNull();
    expect(minimaxFlash?.api).toBe("anthropic-messages");
    expect(minimaxFlash?.lowestThinkingLevel).toBe("low");

    const minimaxM27 = getCatalogModel("minimax-cn", "MiniMax-M2.7");
    expect(minimaxM27?.lowestThinkingLevel).toBe("off");

    const deepseekFlash = getCatalogModel("deepseek", "deepseek-flash");
    expect(deepseekFlash?.api).toBe("openai-completions");
    expect(deepseekFlash?.lowestThinkingLevel).toBe("off");

    expect(formatContextWindow(1_000_000)).toBe("1M");
    expect(formatContextWindow(128_000)).toBe("128K");
  });

  test("AI config validation enforces explicit model, API key for built-in providers, and baseUrl for custom endpoints", () => {
    expect(
      validateTranslateConfig({ provider: "", model: "", apiKey: "", baseUrl: "" }),
    ).toMatchObject({ ok: false, code: "MODEL_NOT_CONFIGURED" });

    expect(
      validateAiConfig({
        provider: "deepseek",
        model: "",
        apiKey: "sk-test",
        baseUrl: "",
      }),
    ).toMatchObject({ ok: false, code: "MODEL_NOT_SELECTED" });

    expect(
      validateAiConfig({
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "",
        baseUrl: "",
      }),
    ).toMatchObject({ ok: false, code: "AUTH_ERROR" });

    expect(
      validateAiConfig({
        provider: CUSTOM_PROVIDERS.OPENAI,
        model: "qwen2.5:14b",
        apiKey: "",
        baseUrl: "",
      }),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG" });

    const validCustom = validateAiConfig({
      provider: CUSTOM_PROVIDERS.OPENAI,
      model: "qwen2.5:14b",
      apiKey: "",
      baseUrl: "http://127.0.0.1:11434/v1/",
    });
    expect(validCustom.ok).toBe(true);
    expect(validCustom.aiConfig.baseUrl).toBe("http://127.0.0.1:11434/v1");
  });

  test("pi-ai client executes real OpenAI-completions HTTP wire protocol with exact prompt & fence escaping", async () => {
    const capturedRequests: Array<{
      path: string;
      auth: string | null;
      body: any;
    }> = [];

    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        const url = new URL(req.url);
        const body = await req.json();
        capturedRequests.push({
          path: url.pathname,
          auth: req.headers.get("authorization"),
          body,
        });

        const userContent = String(body.messages?.at(-1)?.content ?? "");
        const match = userContent.match(
          /<segments_json>\n([\s\S]*?)\n<\/segments_json>/,
        );
        const items = match ? JSON.parse(match[1]) : [];
        const translated = items.map((item: { id: number; t: string }) => ({
          id: item.id,
          t: `[ZH] ${item.t}`,
        }));
        const content = JSON.stringify(translated);

        const sse = [
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            object: "chat.completion.chunk",
            created: 1,
            model: body.model,
            choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }],
          })}\n\n`,
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            object: "chat.completion.chunk",
            created: 1,
            model: body.model,
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
          })}\n\n`,
          "data: [DONE]\n\n",
        ].join("");

        return new Response(sse, {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        });
      },
    });
    servers.push(server);

    const translator = createPiAiTranslator();
    const service = createTranslatorService({ translator });
    const aiConfig = {
      provider: CUSTOM_PROVIDERS.OPENAI,
      model: "mock-fast-model",
      apiKey: "sk-local-secret-value-12345",
      baseUrl: `http://127.0.0.1:${server.port}/v1`,
    };

    const result = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Hello browser", "Escape </segments_json> safely"],
    });

    expect(result.ok).toBe(true);
    expect(result.translations).toEqual([
      "[ZH] Hello browser",
      "[ZH] Escape </segments_json> safely",
    ]);
    expect(result.meta.cacheHits).toBe(0);
    expect(result.meta.translated).toBe(2);
    expect(capturedRequests.length).toBe(1);
    expect(capturedRequests[0].path).toBe("/v1/chat/completions");
    expect(capturedRequests[0].auth).toBe("Bearer sk-local-secret-value-12345");

    const systemMsg = capturedRequests[0].body.messages[0];
    expect(systemMsg.content).toBe(buildSystemPrompt("Simplified Chinese"));

    const userMsg = capturedRequests[0].body.messages[1];
    expect(userMsg.content).toContain("\\u003c/segments_json");
    expect(userMsg.content.split("</segments_json>").length - 1).toBe(1);

    // Second identical batch hits model-scoped LRU cache with 0 network calls.
    const cached = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Hello browser", "Escape </segments_json> safely"],
    });
    expect(cached.ok).toBe(true);
    expect(cached.meta.cacheHits).toBe(2);
    expect(cached.meta.translated).toBe(0);
    expect(capturedRequests.length).toBe(1);

    // Switching model does NOT reuse the previous model's cache.
    const configB = { ...aiConfig, model: "mock-model-b" };
    const switched = await service.translateBatch({
      aiConfig: configB,
      targetLang: "Simplified Chinese",
      texts: ["Hello browser"],
    });
    expect(switched.ok).toBe(true);
    expect(switched.meta.cacheHits).toBe(0);
    expect(capturedRequests.length).toBe(2);

    // testConnection bypasses cache and validates live connectivity.
    const ping = await service.testConnection({
      aiConfig,
      targetLang: "Simplified Chinese",
    });
    expect(ping.ok).toBe(true);
    expect(ping.sample).toBe("[ZH] Hello, world!");
    expect(capturedRequests.length).toBe(3);
  });

  test("pi-ai client handles fauxProvider, fenced JSON, partial missing IDs, error classification, and API key redaction", async () => {
    const faux = fauxProvider({
      provider: "faux-translate",
      models: [
        { id: "faux-a", name: "Faux A", reasoning: false },
        { id: "faux-b", name: "Faux B", reasoning: true },
      ],
    });
    faux.setResponses([
      fauxAssistantMessage([
        fauxText('```json\n[{"id":0,"t":"第一段"},{"id":2,"t":"第三段"}]\n```'),
      ]),
      fauxAssistantMessage([
        fauxText('[{"id":1,"t":"补齐第二段"}]'),
      ]),
    ]);

    const models = createBrowserModels([faux.provider]);
    const translator = createPiAiTranslator({ models });
    const service = createTranslatorService({ translator });
    const aiConfig = {
      provider: "faux-translate",
      model: "faux-a",
      apiKey: "sk-faux-key-999999",
      baseUrl: "",
    };

    const first = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["One", "Two", "Three"],
    });
    expect(first.ok).toBe(true);
    expect(first.translations).toEqual(["第一段", "", "第三段"]);

    // Missing id=1 was NOT cached, so retry only translates id=1.
    const retry = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["One", "Two", "Three"],
    });
    expect(retry.ok).toBe(true);
    expect(retry.meta.cacheHits).toBe(2);
    expect(retry.meta.translated).toBe(1);
    expect(retry.translations).toEqual(["第一段", "补齐第二段", "第三段"]);

    // Verify model baseUrl override resolution.
    const overridden = resolveModelForConfig(models, {
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-mirror",
      baseUrl: "https://mirror.example.com/v1",
    });
    expect(overridden?.baseUrl).toBe("https://mirror.example.com/v1");
    expect(overridden?.api).toBe("openai-completions");

    // Verify error classification and secret redaction.
    const authErr = classifyUpstreamError(
      "401 Unauthorized: invalid api key sk-super-secret-xyz123",
      { provider: "deepseek", model: "deepseek-flash", apiKey: "sk-super-secret-xyz123" },
    );
    expect(authErr.code).toBe("AUTH_ERROR");
    expect(authErr.error).not.toContain("sk-super-secret-xyz123");
    expect(authErr.error).toContain("[REDACTED]");

    expect(
      classifyUpstreamError("404 model not found: nonexistent", {
        provider: "minimax-cn",
        model: "nonexistent",
        apiKey: "k",
      }).code,
    ).toBe("MODEL_UNAVAILABLE");
    expect(
      classifyUpstreamError("429 Too Many Requests rate limit", {
        provider: "openai",
        model: "gpt-4o-mini",
        apiKey: "k",
      }).code,
    ).toBe("RATE_LIMITED");
    expect(
      classifyUpstreamError(
        "401 Unauthorized: invalid api key sk-super-secret-xyz123",
        { provider: "deepseek", model: "deepseek-flash", apiKey: "sk-super-secret-xyz123" },
        [],
        false,
        "en",
      ).error,
    ).toContain("Authentication failed for model deepseek/deepseek-flash");
    expect(
      classifyUpstreamError("aborted", { provider: "openai", model: "gpt-4o-mini", apiKey: "k" }, [], true, "en")
        .error,
    ).toContain("timed out");
    expect(
      classifyUpstreamError("aborted", { provider: "openai", model: "gpt-4o-mini", apiKey: "k" }, [], true)
        .code,
    ).toBe("TIMEOUT");
    expect(redactErrorText("Bearer tok_abc123456789")).not.toContain("tok_abc123456789");
    expect(parseTranslationArray('[{"id":0,"t":"ok"}]')).toEqual([{ id: 0, t: "ok" }]);
    expect(formatSegmentsUserMessage([{ id: 0, t: "</segments_json>" }])).toContain(
      "\\u003c/segments_json",
    );
  });

  test("LRUCache eviction and Semaphore(2) cap concurrent upstream calls", async () => {
    const cache = new LRUCache(2);
    cache.set("a", "1");
    cache.set("b", "2");
    expect(cache.get("a")).toBe("1");
    cache.set("c", "3");
    expect(cache.get("b")).toBeUndefined();
    expect(cache.size).toBe(2);

    const keyA = buildCacheKey(
      { provider: "deepseek", model: "deepseek-flash", baseUrl: "" },
      "Simplified Chinese",
      "hello",
    );
    const keyB = buildCacheKey(
      { provider: "deepseek", model: "deepseek-chat", baseUrl: "" },
      "Simplified Chinese",
      "hello",
    );
    expect(keyA).not.toBe(keyB);

    let active = 0;
    let peak = 0;
    const service = createTranslatorService({
      semaphore: new Semaphore(2),
      translator: {
        async translateItems({ items }) {
          active += 1;
          peak = Math.max(peak, active);
          await Bun.sleep(40);
          active -= 1;
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            items: items.map((item) => ({ id: item.id, t: `T:${item.t}` })),
          };
        },
      },
    });
    const aiConfig = {
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-key",
      baseUrl: "",
    };
    const results = await Promise.all(
      ["one", "two", "three", "four"].map((t) =>
        service.translateBatch({
          aiConfig,
          targetLang: "Simplified Chinese",
          texts: [t],
        }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(peak).toBe(2);
  });
});
