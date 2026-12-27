import { afterEach, describe, expect, test } from "bun:test";
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
} from "@earendil-works/pi-ai/providers/faux";
import {
  buildModelsRequestSpec,
  fetchProviderModels,
} from "../extension/core/model-discovery.js";
import { extractFirstJsonObject } from "../extension/core/output-parsers.js";
import { createPersistentCache } from "../extension/core/persistent-cache.js";
import {
  classifyUpstreamError,
  createBrowserModels,
  createPiAiTranslator,
  resolveModelForConfig,
} from "../extension/core/pi-ai-client.js";
import {
  buildSystemPrompt,
  CUSTOM_PROVIDERS,
  CUSTOM_THINKING_MODES,
  createIncrementalTranslationParser,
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
    expect(
      getProviderCatalogEntry(CUSTOM_PROVIDERS.OPENAI)?.requiresBaseUrl,
    ).toBe(true);
    expect(
      getProviderCatalogEntry(CUSTOM_PROVIDERS.OPENAI)?.allowsEmptyApiKey,
    ).toBe(true);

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
      validateTranslateConfig({
        provider: "",
        model: "",
        apiKey: "",
        baseUrl: "",
      }),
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
            choices: [
              {
                index: 0,
                delta: { role: "assistant", content },
                finish_reason: null,
              },
            ],
          })}\n\n`,
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            object: "chat.completion.chunk",
            created: 1,
            model: body.model,
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: {
              prompt_tokens: 10,
              completion_tokens: 10,
              total_tokens: 20,
            },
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
    const recordedUsages: any[] = [];
    const service = createTranslatorService({
      translator,
      onUsage: (u) => recordedUsages.push(u),
    });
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
    expect(recordedUsages).toEqual([
      { input: 10, output: 10, cacheRead: 0, cacheWrite: 0, totalTokens: 20 },
      { input: 10, output: 10, cacheRead: 0, cacheWrite: 0, totalTokens: 20 },
    ]);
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
      fauxAssistantMessage([fauxText('[{"id":1,"t":"补齐第二段"}]')]),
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
      {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-super-secret-xyz123",
      },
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
        {
          provider: "deepseek",
          model: "deepseek-flash",
          apiKey: "sk-super-secret-xyz123",
        },
        [],
        false,
        "en",
      ).error,
    ).toContain("Authentication failed for model deepseek/deepseek-flash");
    expect(
      classifyUpstreamError(
        "aborted",
        { provider: "openai", model: "gpt-4o-mini", apiKey: "k" },
        [],
        true,
        "en",
      ).error,
    ).toContain("timed out");
    expect(
      classifyUpstreamError(
        "aborted",
        { provider: "openai", model: "gpt-4o-mini", apiKey: "k" },
        [],
        true,
      ).code,
    ).toBe("TIMEOUT");
    expect(redactErrorText("Bearer tok_abc123456789")).not.toContain(
      "tok_abc123456789",
    );
    expect(parseTranslationArray('[{"id":0,"t":"ok"}]')).toEqual([
      { id: 0, t: "ok" },
    ]);
    expect(
      formatSegmentsUserMessage([{ id: 0, t: "</segments_json>" }]),
    ).toContain("\\u003c/segments_json");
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

  test("incremental parser handles chunked JSONL, JSON arrays, escaped braces/quotes, and code fences", () => {
    const streamedJsonl: Array<{ id: number; t: string }> = [];
    const p1 = createIncrementalTranslationParser((item) =>
      streamedJsonl.push(item),
    );
    p1.push('{"id":0,"t":"你好 {世界} ');
    expect(streamedJsonl).toEqual([]);
    p1.push('\\"引用\\" \\\\ 路径"}\n{"id":1,');
    expect(streamedJsonl).toEqual([{ id: 0, t: '你好 {世界} "引用" \\ 路径' }]);
    p1.push('"t":"第二行"}\n');
    expect(streamedJsonl).toEqual([
      { id: 0, t: '你好 {世界} "引用" \\ 路径' },
      { id: 1, t: "第二行" },
    ]);

    const streamedArr: Array<{ id: number; t: string }> = [];
    const p2 = createIncrementalTranslationParser((item) =>
      streamedArr.push(item),
    );
    p2.push('```json\n[{"id":0,"t":"甲"}');
    expect(streamedArr).toEqual([{ id: 0, t: "甲" }]);
    p2.push(',{"id":1,"t":"乙"}]\n```');
    expect(streamedArr).toEqual([
      { id: 0, t: "甲" },
      { id: 1, t: "乙" },
    ]);

    expect(parseTranslationArray('{"id":0,"t":"A"}\n{"id":1,"t":"B"}')).toEqual(
      [
        { id: 0, t: "A" },
        { id: 1, t: "B" },
      ],
    );
  });

  test("pi-ai client streams items before SSE completion and sends explicit disable-thinking payload for custom endpoints", async () => {
    const seenBodies: any[] = [];
    const streamEventsAtEmit: number[] = [];

    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        const body = await req.json();
        seenBodies.push(body);
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const sendChunk = (content: string) => {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    id: "chatcmpl-stream",
                    object: "chat.completion.chunk",
                    created: 1,
                    model: body.model,
                    choices: [
                      { index: 0, delta: { content }, finish_reason: null },
                    ],
                  })}\n\n`,
                ),
              );
            };
            sendChunk('{"id":0,"t":"流式第一条"}\n');
            await Bun.sleep(60);
            sendChunk('{"id":1,"t":"流式第二条"}\n');
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  id: "chatcmpl-stream",
                  object: "chat.completion.chunk",
                  created: 1,
                  model: body.model,
                  choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
                })}\n\n`,
              ),
            );
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        });
      },
    });
    servers.push(server);

    const translator = createPiAiTranslator();
    const t0 = Date.now();
    const streamed = await translator.translateItems({
      aiConfig: {
        provider: CUSTOM_PROVIDERS.OPENAI,
        model: "custom-reasoning-model",
        apiKey: "sk-local",
        baseUrl: `http://127.0.0.1:${server.port}/v1`,
        customThinkingMode: CUSTOM_THINKING_MODES.DISABLED_DEEPSEEK,
      },
      targetLang: "Simplified Chinese",
      items: [
        { id: 0, t: "First" },
        { id: 1, t: "Second" },
      ],
      onItem: () => {
        streamEventsAtEmit.push(Date.now() - t0);
      },
    });
    expect(streamed.ok).toBe(true);
    expect(streamed.items).toEqual([
      { id: 0, t: "流式第一条" },
      { id: 1, t: "流式第二条" },
    ]);
    expect(streamEventsAtEmit.length).toBe(2);
    expect(
      streamEventsAtEmit[1] - streamEventsAtEmit[0],
    ).toBeGreaterThanOrEqual(40);
    expect(seenBodies[0].thinking).toEqual({ type: "disabled" });

    // Verify Qwen, ZAI, OpenAI, OpenRouter disable-thinking wire payloads.
    const modeChecks: Array<[string, (b: any) => boolean]> = [
      [
        CUSTOM_THINKING_MODES.DISABLED_ZAI,
        (b) => b.thinking?.type === "disabled",
      ],
      [CUSTOM_THINKING_MODES.DISABLED_QWEN, (b) => b.enable_thinking === false],
      [
        CUSTOM_THINKING_MODES.DISABLED_QWEN_CHAT_TEMPLATE,
        (b) => b.chat_template_kwargs?.enable_thinking === false,
      ],
      [
        CUSTOM_THINKING_MODES.DISABLED_OPENAI,
        (b) => b.reasoning_effort === "none",
      ],
      [
        CUSTOM_THINKING_MODES.DISABLED_OPENROUTER,
        (b) => b.reasoning?.effort === "none",
      ],
    ];
    for (const [mode, assertFn] of modeChecks) {
      seenBodies.length = 0;
      const res = await translator.translateItems({
        aiConfig: {
          provider: CUSTOM_PROVIDERS.OPENAI,
          model: "custom-model",
          apiKey: "sk-local",
          baseUrl: `http://127.0.0.1:${server.port}/v1`,
          customThinkingMode: mode,
        },
        targetLang: "Simplified Chinese",
        items: [{ id: 0, t: "Ping" }],
      });
      expect(res.ok).toBe(true);
      expect(assertFn(seenBodies[0])).toBe(true);
    }
  });

  test("translator service deduplicates concurrent in-flight texts across batches and persists across L1 restarts via L2 store", async () => {
    const backingStore = new Map<string, string>();
    const fakePersistentCache = {
      available: true,
      capacity: 5000,
      async getMany(keys: string[]) {
        const out = new Map<string, string>();
        for (const k of keys) {
          if (backingStore.has(k)) out.set(k, backingStore.get(k)!);
        }
        return out;
      },
      async setMany(entries: Array<{ key: string; value: string }>) {
        for (const { key, value } of entries) {
          backingStore.set(key, value);
        }
      },
      async count() {
        return backingStore.size;
      },
      async clear() {
        backingStore.clear();
      },
    };

    let upstreamCalls = 0;
    const translator = {
      async translateItems({ items }: any) {
        upstreamCalls += 1;
        await Bun.sleep(40);
        return {
          ok: true,
          thinkingLevel: "off",
          api: "openai-completions",
          items: items.map((item: any) => ({ id: item.id, t: `ZH:${item.t}` })),
        };
      },
    };

    const aiConfig = {
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-key",
      baseUrl: "",
      customThinkingMode: "auto",
    };

    const serviceA = createTranslatorService({
      translator,
      persistentCache: fakePersistentCache,
    });
    const [r1, r2] = await Promise.all([
      serviceA.translateBatch({
        aiConfig,
        targetLang: "Simplified Chinese",
        texts: ["Shared text"],
      }),
      serviceA.translateBatch({
        aiConfig,
        targetLang: "Simplified Chinese",
        texts: ["Shared text"],
      }),
    ]);
    expect(r1.ok && r2.ok).toBe(true);
    expect(r1.translations).toEqual(["ZH:Shared text"]);
    expect(r2.translations).toEqual(["ZH:Shared text"]);
    expect(upstreamCalls).toBe(1);
    expect(r1.meta.dedupedInFlight + r2.meta.dedupedInFlight).toBe(1);

    // Simulate MV3 Service Worker restart: brand-new L1 cache sharing only L2 persistent store.
    await Bun.sleep(10);
    const serviceB = createTranslatorService({
      translator,
      persistentCache: fakePersistentCache,
    });
    const lookup = await serviceB.lookupCache({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Shared text", "Never seen"],
    });
    expect(lookup.ok).toBe(true);
    expect(lookup.hits).toEqual(["ZH:Shared text", null]);
    expect(lookup.cacheHits).toBe(1);

    const statsBefore = await serviceB.getCacheStats();
    expect(statsBefore.persistentCount).toBe(1);

    const hitBatch = await serviceB.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Shared text"],
    });
    expect(hitBatch.ok).toBe(true);
    expect(hitBatch.meta.cacheHits).toBe(1);
    expect(upstreamCalls).toBe(1);

    await serviceB.clearCache();
    const statsAfter = await serviceB.getCacheStats();
    expect(statsAfter.persistentCount).toBe(0);
    expect(statsAfter.memoryCount).toBe(0);
  });

  test("regressions: parseTranslationArray wrapper fallback, ABORTED vs TIMEOUT, shared inFlight cancellation, waiterErr surfacing, and persistent-cache clear/onclose safety", async () => {
    // 1. Wrapper object fallback & JSONL with brackets inside strings.
    expect(
      parseTranslationArray(
        '{"translations":[{"id":0,"t":"你好"},{"id":1,"t":"世界"}]}',
      ),
    ).toEqual([
      { id: 0, t: "你好" },
      { id: 1, t: "世界" },
    ]);
    expect(
      parseTranslationArray('{"id":0,"t":"[方括号]"}\n{"id":1,"t":"[结尾]"}'),
    ).toEqual([
      { id: 0, t: "[方括号]" },
      { id: 1, t: "[结尾]" },
    ]);
    expect(() => parseTranslationArray('{"bad":"[1,2,3]"}')).toThrow();

    // 2. External AbortController returns ABORTED (not TIMEOUT).
    const aiConfig = {
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-key",
      baseUrl: "",
      customThinkingMode: "auto",
    };
    const abortController = new AbortController();
    abortController.abort();
    const piTranslator = createPiAiTranslator();
    const abortedDirect = await piTranslator.translateItems({
      aiConfig,
      targetLang: "Simplified Chinese",
      items: [{ id: 0, t: "Hello" }],
      signal: abortController.signal,
    });
    expect(abortedDirect.ok).toBe(false);
    expect(abortedDirect.code).toBe("ABORTED");

    // 3. Shared inFlight cancellation: Tab A aborts while Tab B awaits -> upstream continues for Tab B.
    let upstreamSignalAborted = false;
    let releaseUpstream: (() => void) | null = null;
    const sharedService = createTranslatorService({
      translator: {
        async translateItems({ items, signal }: any) {
          signal?.addEventListener("abort", () => {
            upstreamSignalAborted = true;
          });
          await new Promise<void>((resolve) => {
            releaseUpstream = resolve;
          });
          if (signal?.aborted) {
            return { ok: false, code: "ABORTED", error: "cancelled" };
          }
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            items: items.map((item: any) => ({
              id: item.id,
              t: `ZH:${item.t}`,
            })),
          };
        },
      },
    });
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    const pA = sharedService.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Shared across tabs"],
      signal: ctrlA.signal,
    });
    const pB = sharedService.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Shared across tabs"],
      signal: ctrlB.signal,
    });
    await Bun.sleep(10);
    ctrlA.abort();
    await Bun.sleep(10);
    expect(upstreamSignalAborted).toBe(false);
    releaseUpstream!();
    const [resA, resB] = await Promise.all([pA, pB]);
    expect(resA.ok).toBe(false);
    expect(resA.code).toBe("ABORTED");
    expect(resB.ok).toBe(true);
    expect(resB.translations).toEqual(["ZH:Shared across tabs"]);

    // 4. Sole caller abort DOES abort upstream immediately.
    let soloAborted = false;
    const soloService = createTranslatorService({
      translator: {
        async translateItems({ signal }: any) {
          await new Promise<void>((resolve) => {
            signal?.addEventListener("abort", () => {
              soloAborted = true;
              resolve();
            });
          });
          return { ok: false, code: "ABORTED", error: "cancelled" };
        },
      },
    });
    const soloCtrl = new AbortController();
    const soloPromise = soloService.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Solo text"],
      signal: soloCtrl.signal,
    });
    await Bun.sleep(10);
    soloCtrl.abort();
    const soloRes = await soloPromise;
    expect(soloAborted).toBe(true);
    expect(soloRes.ok).toBe(false);
    expect(soloRes.code).toBe("ABORTED");

    // 5. waiterErr surfaces even when Batch B also has a cache hit.
    const errService = createTranslatorService({
      translator: {
        async translateItems() {
          await Bun.sleep(30);
          return { ok: false, code: "AUTH_ERROR", error: "bad key" };
        },
      },
    });
    errService.cache.set(
      buildCacheKey(aiConfig, "Simplified Chinese", "Cached line"),
      "已缓存",
    );
    const [failOwner, failWaiter] = await Promise.all([
      errService.translateBatch({
        aiConfig,
        targetLang: "Simplified Chinese",
        texts: ["Failing in-flight line"],
      }),
      errService.translateBatch({
        aiConfig,
        targetLang: "Simplified Chinese",
        texts: ["Cached line", "Failing in-flight line"],
      }),
    ]);
    expect(failOwner.ok).toBe(false);
    expect(failOwner.code).toBe("AUTH_ERROR");
    expect(failWaiter.ok).toBe(false);
    expect(failWaiter.code).toBe("AUTH_ERROR");

    // clearCache returns full capacity metadata.
    const clearedMeta = await errService.clearCache();
    expect(clearedMeta).toMatchObject({
      ok: true,
      memoryCount: 0,
      memoryCapacity: 2000,
      persistentCount: 0,
      persistentCapacity: 0,
      persistentAvailable: false,
    });

    // 6. persistent-cache: clear() prevents touchFlush resurrection & db.onclose triggers clean reopen.
    const rows = new Map<string, { k: string; v: string; ts: number }>();
    let openCalls = 0;
    let lastDb: any = null;
    const mockIndexedDB = {
      open() {
        openCalls += 1;
        const req: any = {};
        let closed = false;
        const db: any = {
          objectStoreNames: { contains: () => true },
          onversionchange: null,
          onclose: null,
          close() {
            closed = true;
          },
          transaction() {
            if (closed) {
              const err = new Error("Database connection is closing");
              err.name = "InvalidStateError";
              throw err;
            }
            const tx: any = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore() {
                return {
                  get(key: string) {
                    const r: any = {};
                    queueMicrotask(() => {
                      r.result = rows.get(key);
                      r.onsuccess?.();
                    });
                    return r;
                  },
                  put(val: { k: string; v: string; ts: number }) {
                    rows.set(val.k, val);
                  },
                  count() {
                    const r: any = {};
                    queueMicrotask(() => {
                      r.result = rows.size;
                      r.onsuccess?.();
                    });
                    return r;
                  },
                  clear() {
                    rows.clear();
                  },
                };
              },
            };
            queueMicrotask(() => tx.oncomplete?.());
            return tx;
          },
        };
        lastDb = db;
        queueMicrotask(() => {
          req.result = db;
          req.onsuccess?.();
        });
        return req;
      },
    };

    const pCache = createPersistentCache({ indexedDB: mockIndexedDB });
    await pCache.setMany([{ key: "k1", value: "v1" }]);
    const hit = await pCache.getMany(["k1"]);
    expect(hit.get("k1")).toBe("v1");
    // Immediately clear while touchQueue/timer was just armed; wait past 150ms touch flush.
    await pCache.clear();
    await Bun.sleep(200);
    expect(rows.size).toBe(0);

    // Simulate unexpected browser-side DB close -> next operation reopens cleanly.
    lastDb.close();
    lastDb.onclose?.();
    await pCache.setMany([{ key: "k2", value: "v2" }]);
    expect(openCalls).toBe(2);
    expect(await pCache.count()).toBe(1);
  });

  test("regression: provider resolution handles cloudflare-workers-ai, fireworks /v1, and google-vertex unlisted models", async () => {
    const models = createBrowserModels();

    const fwSpec = buildModelsRequestSpec({
      provider: "fireworks",
      baseUrl: "",
      apiKey: "sk-fw",
    });
    expect(fwSpec?.url).toBe("https://api.fireworks.ai/inference/v1/models");
    expect(fwSpec?.fallbackUrl).toBeNull();

    const fwModel = resolveModelForConfig(models, {
      provider: "fireworks",
      model: "accounts/fireworks/models/unlisted-chat",
      apiKey: "sk-fw",
      baseUrl: "",
    });
    expect(fwModel?.baseUrl).toBe("https://api.fireworks.ai/inference/v1");

    const vertexModel = resolveModelForConfig(models, {
      provider: "google-vertex",
      model: "gemini-unlisted-vertex",
      apiKey: "vertex-key",
      baseUrl: "",
    });
    expect(vertexModel?.id).toBe("gemini-unlisted-vertex");
    expect(vertexModel?.api).toBe("google-vertex");

    let capturedEnv: Record<string, string> | undefined;
    const cfModels = createBrowserModels();
    const realCf = cfModels.getProvider("cloudflare-workers-ai")!;
    cfModels.setProvider({
      id: "cloudflare-workers-ai",
      name: "CF Test",
      baseUrl: realCf.baseUrl,
      auth: realCf.auth,
      getModels: () => realCf.getModels(),
      streamSimple(_model: any, _context: any, options: any) {
        capturedEnv = options?.env;
        const msg = fauxAssistantMessage([fauxText('{"id":0,"t":"你好"}')]);
        return {
          async *[Symbol.asyncIterator]() {
            yield { type: "text_delta", delta: '{"id":0,"t":"你好"}' };
          },
          result: async () => msg,
        };
      },
    } as any);
    const cfTranslator = createPiAiTranslator({ models: cfModels });
    const cfRes = await cfTranslator.translateItems({
      aiConfig: {
        provider: "cloudflare-workers-ai",
        model: "@cf/meta/llama-3.1-8b-instruct",
        apiKey: "cf-token",
        baseUrl:
          "https://api.cloudflare.com/client/v4/accounts/acct-xyz-99/ai/v1",
      },
      targetLang: "Simplified Chinese",
      items: [{ id: 0, t: "hello" }],
    });
    expect(cfRes.ok).toBe(true);
    expect(capturedEnv?.CLOUDFLARE_ACCOUNT_ID).toBe("acct-xyz-99");
  });

  test("regression: classifyUpstreamError redacts before matching, avoids false 403/404 circuit breaks, and maps Provider is not configured to AUTH_ERROR", async () => {
    const aiConfig = {
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "sk-live-secret-123",
      baseUrl: "",
    };

    // Echoed source text containing 403/404/unauthorized must not trigger circuit breaker.
    const echoed = classifyUpstreamError(
      "Upstream failed while processing: Error 403 unauthorized 404 not found",
      aiConfig,
      ["Error 403 unauthorized 404 not found"],
    );
    expect(echoed.code).toBe("UPSTREAM_ERROR");

    // Missing provider auth surfaces explicitly as AUTH_ERROR.
    const unconf = classifyUpstreamError(
      "Provider is not configured for requests",
      aiConfig,
    );
    expect(unconf.code).toBe("AUTH_ERROR");

    // stopReason="aborted" with timedOut=false must NOT misclassify as TIMEOUT;
    // when externalSignal is aborted it returns ABORTED.
    const abortModels = createBrowserModels();
    const realAuth = abortModels.getProvider("deepseek")!.auth;
    abortModels.setProvider({
      id: "faux-abort",
      name: "Faux Abort",
      auth: realAuth,
      getModels: () => [
        {
          id: "m1",
          name: "m1",
          api: "openai-completions",
          provider: "faux-abort",
          baseUrl: "http://127.0.0.1",
          reasoning: false,
          input: ["text"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 16000,
          maxTokens: 1024,
        },
      ],
      streamSimple() {
        return {
          async *[Symbol.asyncIterator]() {},
          result: async () => ({
            role: "assistant",
            stopReason: "aborted",
            errorMessage: "Request aborted by caller",
            content: [],
          }),
        };
      },
    } as any);
    const abortTranslator = createPiAiTranslator({ models: abortModels });
    const abortRes = await abortTranslator.translateItems({
      aiConfig: {
        provider: "faux-abort",
        model: "m1",
        apiKey: "k",
        baseUrl: "",
      },
      targetLang: "Simplified Chinese",
      items: [{ id: 0, t: "hello" }],
    });
    expect(abortRes.ok).toBe(false);
    expect(abortRes.code).toBe("UPSTREAM_ERROR");

    const ac = new AbortController();
    ac.abort();
    const callerAbortRes = await abortTranslator.translateItems({
      aiConfig: {
        provider: "faux-abort",
        model: "m1",
        apiKey: "k",
        baseUrl: "",
      },
      targetLang: "Simplified Chinese",
      items: [{ id: 0, t: "hello" }],
      signal: ac.signal,
    });
    expect(callerAbortRes.ok).toBe(false);
    expect(callerAbortRes.code).toBe("ABORTED");
  });

  test("regression: extractFirstJsonObject preamble recovery, incremental parser resync, and abortable Semaphore", async () => {
    const recovered = extractFirstJsonObject(
      'Note: {term} is figurative. {"term":"alpha","translation":"阿尔法"}',
      (obj: any) => typeof obj.translation === "string",
    );
    expect(recovered).toBe('{"term":"alpha","translation":"阿尔法"}');

    const seen: Array<{ id: number; t: string }> = [];
    const parser = createIncrementalTranslationParser((row: any) =>
      seen.push(row),
    );
    parser.push('{"id":0,"t":"bad json\n{"id":1,"t":"第二句"}\n');
    parser.push('{"id":2,"t":"第三句"}');
    expect(seen).toEqual([
      { id: 1, t: "第二句" },
      { id: 2, t: "第三句" },
    ]);

    const sem = new Semaphore(1);
    expect(await sem.acquire()).toBe(true);
    const ac = new AbortController();
    const waiter = sem.acquire(ac.signal);
    ac.abort();
    expect(await waiter).toBe(false);
    sem.release();
    expect(await sem.acquire()).toBe(true);
    sem.release();
  });

  test("regression: cross-origin L2 cache isolation and anti-poisoning guard with normal stream+final overlap", async () => {
    const l2Rows = new Map<string, string>();
    const setManyCalls: Array<Array<{ key: string; value: string }>> = [];
    const persistentCache = {
      available: true,
      capacity: 100,
      async getMany(keys: string[]) {
        const out = new Map<string, string>();
        for (const k of keys) {
          const v = l2Rows.get(k);
          if (v !== undefined) out.set(k, v);
        }
        return out;
      },
      async setMany(entries: Array<{ key: string; value: string }>) {
        setManyCalls.push(entries);
        for (const e of entries) l2Rows.set(e.key, e.value);
      },
      async count() {
        return l2Rows.size;
      },
      async clear() {
        l2Rows.clear();
      },
    };

    const aiConfig = {
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-test",
      baseUrl: "",
    };
    let mode: "normal-overlap" | "unknown-id" | "blowup" | "dup-stream" =
      "normal-overlap";
    const svc = createTranslatorService({
      persistentCache,
      translator: {
        async translateItems({ items, onItem }: any) {
          if (mode === "normal-overlap") {
            const row = { id: items[0].id, t: "正常译文" };
            onItem?.(row);
            return { ok: true, items: [row], thinkingLevel: "off" };
          }
          if (mode === "unknown-id") {
            onItem?.({ id: 999, t: "injected" });
            return {
              ok: true,
              items: [{ id: items[0].id, t: "ok" }],
              thinkingLevel: "off",
            };
          }
          if (mode === "dup-stream") {
            onItem?.({ id: items[0].id, t: "first" });
            onItem?.({ id: items[0].id, t: "second" });
            return { ok: true, items: [], thinkingLevel: "off" };
          }
          return {
            ok: true,
            items: [{ id: items[0].id, t: "x".repeat(400) }],
            thinkingLevel: "off",
          };
        },
      },
    });

    // Normal stream onItem + result.items overlap persists to L2 and stays origin-isolated.
    const rA = await svc.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Hello world"],
      origin: "https://a.example",
    });
    expect(rA.ok).toBe(true);
    expect(setManyCalls.length).toBe(1);
    const keyA = buildCacheKey(
      aiConfig,
      "Simplified Chinese",
      "Hello world",
      "https://a.example",
    );
    const keyB = buildCacheKey(
      aiConfig,
      "Simplified Chinese",
      "Hello world",
      "https://b.example",
    );
    expect(keyA).not.toBe(keyB);
    expect(
      (
        await svc.lookupCache({
          aiConfig,
          targetLang: "Simplified Chinese",
          texts: ["Hello world"],
          origin: "https://b.example",
        })
      ).cacheHits,
    ).toBe(0);

    // Suspicious batches must NOT persist to L2.
    for (const [m, text] of [
      ["unknown-id", "Suspicious unknown"],
      ["dup-stream", "Suspicious dup"],
      ["blowup", "Hi"],
    ] as const) {
      mode = m;
      await svc.translateBatch({
        aiConfig,
        targetLang: "Simplified Chinese",
        texts: [text],
        origin: "https://c.example",
      });
    }
    expect(setManyCalls.length).toBe(1);
  });

  test("regression: redactErrorText masks URL-encoded secrets, credentials, query keys, and provider prefixes", () => {
    const rawSecret = "custom+secret/token=99";
    const redacted = redactErrorText(
      `GET https://admin:topsecret@api.example.com/v1?key=AIzaSyAbc1234567890&t=${encodeURIComponent(rawSecret)} failed: gsk_abcdefgh12345678 hf_abcdefgh12345678 ghp_abcdefgh12345678 nvapi-abcdefgh12345678 xai-abcdefgh12345678`,
      [rawSecret],
    );
    expect(redacted).not.toContain("topsecret");
    expect(redacted).not.toContain("AIzaSyAbc1234567890");
    expect(redacted).not.toContain(encodeURIComponent(rawSecret));
    expect(redacted).not.toContain("gsk_abcdefgh12345678");
    expect(redacted).not.toContain("hf_abcdefgh12345678");
    expect(redacted).not.toContain("ghp_abcdefgh12345678");
    expect(redacted).not.toContain("nvapi-abcdefgh12345678");
    expect(redacted).not.toContain("xai-abcdefgh12345678");
  });

  test("regression: fetchProviderModels cancels 404 body before fallback, sorts before capping at 500, and enforces streaming byte limit", async () => {
    let firstBodyCancelled = false;
    const manyModels = Array.from({ length: 520 }, (_, i) => ({
      id: `model-${String(519 - i).padStart(3, "0")}`,
    }));
    const okRes = await fetchProviderModels({
      aiConfig: {
        provider: "custom-openai",
        baseUrl: "https://models.example.test",
        apiKey: "sk-m",
      },
      fetchImpl: (async (url: string) => {
        if (url === "https://models.example.test/models") {
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode("not found"));
              },
              cancel() {
                firstBodyCancelled = true;
              },
            }),
            { status: 404 },
          );
        }
        return Response.json({ data: manyModels });
      }) as any,
    });
    expect(firstBodyCancelled).toBe(true);
    expect(okRes.ok).toBe(true);
    expect(okRes.models.length).toBe(500);
    expect(okRes.models[0].id).toBe("model-000");

    const hugeRes = await fetchProviderModels({
      aiConfig: {
        provider: "custom-openai",
        baseUrl: "https://models.example.test/v1",
        apiKey: "sk-m",
      },
      fetchImpl: (async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 64));
              controller.close();
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        )) as any,
    });
    expect(hugeRes.ok).toBe(false);
  });
});
