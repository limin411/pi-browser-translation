import { afterEach, describe, expect, test } from "bun:test";
import {
  buildModelsRequestSpec,
  fetchProviderModels,
  parseModelsPayload,
} from "../extension/core/model-discovery.js";
import { createBrowserModels } from "../extension/core/pi-ai-client.js";
import {
  buildFetchedModelsScopeKey,
  CUSTOM_PROVIDERS,
  MAX_FETCHED_MODEL_SCOPES,
  MAX_FETCHED_MODELS_PER_SCOPE,
  normalizeFetchedModelsCache,
  validateAiConfig,
  validateModelListRequest,
} from "../extension/core/protocol.js";
import {
  BUILTIN_CATALOG_DATE,
  BUILTIN_CATALOG_GENERATED_AT,
  BUILTIN_PROVIDER_IDS,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
  UNSUPPORTED_BROWSER_PROVIDERS,
} from "../extension/core/provider-catalog.js";
import {
  auditLocalCatalog,
  checkRemotePiAiVersion,
  compareSemver,
  KNOWN_UNINTEGRATED_PROVIDERS,
  parseCheckArgs,
  runCheckModels,
} from "../scripts/check-models.ts";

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

describe("catalog sync guard & check-models CLI (offline)", () => {
  test("built-in catalog and runtime pi-ai client dynamically pull all browser-compatible official providers with zero drift", () => {
    expect(typeof BUILTIN_CATALOG_GENERATED_AT).toBe("number");
    expect(BUILTIN_CATALOG_GENERATED_AT!).toBeGreaterThan(0);
    expect(BUILTIN_CATALOG_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(BUILTIN_PROVIDER_IDS.length).toBeGreaterThanOrEqual(39);
    expect(PROVIDER_CATALOG.length).toBe(BUILTIN_PROVIDER_IDS.length + 3);

    const runtimeModels = createBrowserModels();
    for (const id of [
      "ant-ling",
      "azure",
      "baseten",
      "cloudflare-workers-ai",
      "github-copilot",
      "google-vertex",
      "huggingface",
      "kimi-coding",
      "meta",
      "opencode",
      "opencode-go",
      "qwen-token-plan",
      "qwen-token-plan-individual",
      "qwen-token-plan-individual-cn",
      "radius",
      "vercel-ai-gateway",
      "xiaomi-token-plan-ams",
      "xiaomi-token-plan-cn",
      "xiaomi-token-plan-sgp",
    ]) {
      expect(getProviderCatalogEntry(id)).not.toBeNull();
      expect(runtimeModels.getProvider(id)).toBeDefined();
    }
    expect(getProviderCatalogEntry("azure")?.requiresBaseUrl).toBe(true);
    expect(
      getProviderCatalogEntry("cloudflare-workers-ai")?.requiresBaseUrl,
    ).toBe(true);
    expect(getProviderCatalogEntry("google-vertex")?.requiresBaseUrl).toBe(
      false,
    );

    // Non-browser / OAuth-only / classifier-only providers stay excluded.
    for (const excluded of Object.keys(UNSUPPORTED_BROWSER_PROVIDERS)) {
      expect(getProviderCatalogEntry(excluded)).toBeNull();
      expect(runtimeModels.getProvider(excluded)).toBeUndefined();
    }

    const audit = auditLocalCatalog();
    expect(audit.missingInClient).toEqual([]);
    expect(audit.missingInCatalog).toEqual([]);
    expect(audit.missingUpstreamProviders).toEqual([]);
    expect(audit.emptyProviders).toEqual([]);
    expect(audit.unclassifiedUpstreamProviders).toEqual([]);
    expect(audit.staleIgnoredProviders).toEqual([]);
    expect(audit.localHealthy).toBe(true);
    expect(audit.integratedBuiltinCount).toBe(BUILTIN_PROVIDER_IDS.length);
    expect(audit.integratedModelCount).toBeGreaterThan(1000);
    expect(
      audit.integratedBuiltinCount +
        Object.keys(KNOWN_UNINTEGRATED_PROVIDERS).length,
    ).toBe(audit.upstreamProviderCount);
  });

  test("compareSemver, parseCheckArgs, and runCheckModels handle offline, update-available, and registry error flows", async () => {
    expect(compareSemver("1.12.0", "1.12.0")).toBe(0);
    expect(compareSemver("1.12.1", "1.12.0")).toBeGreaterThan(0);
    expect(compareSemver("1.13.0", "1.12.9")).toBeGreaterThan(0);
    expect(compareSemver("2.0.0", "1.99.9")).toBeGreaterThan(0);
    expect(compareSemver("1.12.0", "1.12.0-rc.1")).toBeGreaterThan(0);
    expect(compareSemver("1.12.0-beta.2", "1.12.0-beta.10")).toBeLessThan(0);

    expect(parseCheckArgs(["--offline", "--json"])).toEqual({
      offline: true,
      json: true,
      failOnUpdate: false,
      strictRemote: false,
    });
    expect(() => parseCheckArgs(["--bad-flag"])).toThrow("Unknown argument");

    const offlineReport = await runCheckModels({ offline: true });
    expect(offlineReport.ok).toBe(true);
    expect(offlineReport.exitCode).toBe(0);
    expect(offlineReport.remote.checked).toBe(false);

    let mockVersion = "99.0.0";
    let mockStatus = 200;
    const registryServer = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        if (mockStatus !== 200) {
          return new Response("upstream error", { status: mockStatus });
        }
        return Response.json({ version: mockVersion });
      },
    });
    servers.push(registryServer);
    const registryUrl = `http://127.0.0.1:${registryServer.port}/latest`;

    const outdatedReport = await runCheckModels({
      registryUrl,
      failOnUpdate: true,
    });
    expect(outdatedReport.remote.ok).toBe(true);
    expect(outdatedReport.remote.latestVersion).toBe("99.0.0");
    expect(outdatedReport.remote.hasNewerPiAi).toBe(true);
    expect(outdatedReport.exitCode).toBe(2);
    expect(outdatedReport.ok).toBe(false);

    mockVersion = outdatedReport.local.installedVersion;
    const currentReport = await runCheckModels({
      registryUrl,
      failOnUpdate: true,
    });
    expect(currentReport.remote.hasNewerPiAi).toBe(false);
    expect(currentReport.exitCode).toBe(0);
    expect(currentReport.ok).toBe(true);

    mockStatus = 503;
    const failedRemote = await checkRemotePiAiVersion({
      registryUrl,
      installedVersion: currentReport.local.installedVersion,
    });
    expect(failedRemote.ok).toBe(false);
    expect(failedRemote.error).toContain("503");

    const strictFail = await runCheckModels({
      registryUrl,
      strictRemote: true,
    });
    expect(strictFail.exitCode).toBe(1);
    expect(strictFail.ok).toBe(false);
  });
});

describe("multi-protocol live model discovery & cache bounds (offline)", () => {
  test("buildModelsRequestSpec resolves provider-specific paths and auth headers cleanly", () => {
    expect(
      buildModelsRequestSpec({
        provider: "mistral",
        baseUrl: "",
        apiKey: "sk-m",
      }),
    ).toMatchObject({
      protocol: "openai",
      url: "https://api.mistral.ai/v1/models",
      fallbackUrl: null,
      headers: { authorization: "Bearer sk-m" },
    });

    expect(
      buildModelsRequestSpec({
        provider: "fireworks",
        baseUrl: "",
        apiKey: "sk-fw",
      }),
    ).toMatchObject({
      protocol: "openai",
      url: "https://api.fireworks.ai/inference/v1/models",
    });

    expect(
      buildModelsRequestSpec({
        provider: "anthropic",
        baseUrl: "",
        apiKey: "sk-ant",
      }),
    ).toMatchObject({
      protocol: "anthropic",
      url: "https://api.anthropic.com/v1/models?limit=100",
      headers: {
        "x-api-key": "sk-ant",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
    });

    expect(
      buildModelsRequestSpec({
        provider: "google",
        baseUrl: "",
        apiKey: "AIza-test",
      }),
    ).toMatchObject({
      protocol: "google",
      url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
      headers: { "x-goog-api-key": "AIza-test" },
    });

    // Versionless custom OpenAI base URL offers /v1/models fallback.
    expect(
      buildModelsRequestSpec({
        provider: CUSTOM_PROVIDERS.OPENAI,
        baseUrl: "http://127.0.0.1:11434",
        apiKey: "",
      }),
    ).toMatchObject({
      protocol: "openai",
      url: "http://127.0.0.1:11434/models",
      fallbackUrl: "http://127.0.0.1:11434/v1/models",
    });

    // Azure normalizes root host to /openai/v1/models and sends both Bearer + api-key headers.
    expect(
      buildModelsRequestSpec({
        provider: "azure",
        baseUrl: "https://demo-resource.openai.azure.com",
        apiKey: "az-secret",
      }),
    ).toMatchObject({
      protocol: "openai",
      url: "https://demo-resource.openai.azure.com/openai/v1/models",
      headers: {
        authorization: "Bearer az-secret",
        "api-key": "az-secret",
      },
    });

    // Azure & Cloudflare Workers AI require both Base URL and API Key.
    expect(
      validateAiConfig({
        provider: "azure",
        model: "gpt-4o-mini",
        apiKey: "az-key",
        baseUrl: "",
      }),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG" });
    expect(
      validateAiConfig({
        provider: "azure",
        model: "gpt-4o-mini",
        apiKey: "",
        baseUrl: "https://demo.openai.azure.com",
      }),
    ).toMatchObject({ ok: false, code: "AUTH_ERROR" });
    expect(
      validateAiConfig({
        provider: "azure",
        model: "gpt-4o-mini",
        apiKey: "az-key",
        baseUrl: "https://demo.openai.azure.com",
      }).ok,
    ).toBe(true);

    // Google Vertex Express works without Base URL (apiKey only).
    expect(
      validateAiConfig({
        provider: "google-vertex",
        model: "gemini-2.5-flash",
        apiKey: "AIza-vertex",
        baseUrl: "",
      }).ok,
    ).toBe(true);

    // OpenRouter allows public model listing without an API key; other built-ins require a key.
    expect(
      validateModelListRequest(
        { provider: "openrouter", apiKey: "", baseUrl: "" },
        { allowsPublicModelList: true },
      ).ok,
    ).toBe(true);
    expect(
      validateModelListRequest({
        provider: "deepseek",
        apiKey: "",
        baseUrl: "",
      }),
    ).toMatchObject({ ok: false, code: "AUTH_ERROR" });
  });

  test("fetchProviderModels handles OpenAI, versionless fallback, Together arrays, Anthropic, Google, and error redaction", async () => {
    const capturedHeaders: Record<string, Record<string, string>> = {};
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        const hdrs: Record<string, string> = {};
        req.headers.forEach((v, k) => {
          hdrs[k.toLowerCase()] = v;
        });
        capturedHeaders[url.pathname] = hdrs;

        if (url.pathname === "/openai/v1/models") {
          return Response.json({
            data: [
              { id: "deepseek-flash", name: "DeepSeek Flash" },
              {
                id: "deepseek-v4-preview",
                name: "DeepSeek V4 Preview",
                context_length: 256000,
                max_completion_tokens: 32000,
              },
              { id: "text-embedding-3-small", type: "embedding" },
              { id: "deepseek-v4-preview", name: "Duplicate" },
            ],
          });
        }

        if (url.pathname === "/ollama/models") {
          return new Response("Not Found", { status: 404 });
        }
        if (url.pathname === "/ollama/v1/models") {
          return Response.json({
            data: [
              { id: "qwen2.5:14b" },
              { id: "llama3.3:70b", context_window: 131072 },
            ],
          });
        }

        if (url.pathname === "/together/v1/models") {
          return Response.json([
            {
              id: "meta-llama/Llama-4-Scout",
              display_name: "Llama 4 Scout",
              context_length: 131072,
              type: "chat",
            },
            { id: "BAAI/bge-large", type: "embedding" },
          ]);
        }

        if (url.pathname === "/anthropic/v1/models") {
          return Response.json({
            data: [
              { id: "claude-sonnet-4-9", display_name: "Claude Sonnet 4.9" },
            ],
          });
        }

        if (url.pathname === "/google/v1beta/models") {
          return Response.json({
            models: [
              {
                name: "models/gemini-99-flash-preview",
                displayName: "Gemini 99 Flash Preview",
                inputTokenLimit: 1048576,
                outputTokenLimit: 65536,
                supportedGenerationMethods: ["generateContent", "countTokens"],
              },
              {
                name: "models/text-embedding-004",
                displayName: "Embedding",
                supportedGenerationMethods: ["embedContent"],
              },
            ],
          });
        }

        if (url.pathname === "/auth-fail/models") {
          return Response.json(
            { error: { message: "Invalid key sk-ultra-secret-987654" } },
            { status: 401 },
          );
        }

        if (url.pathname === "/unsupported/v1/models") {
          return new Response("Not Found", { status: 404 });
        }

        if (url.pathname === "/rate-limit/v1/models") {
          return Response.json({ error: "Slow down" }, { status: 429 });
        }

        if (url.pathname === "/empty/v1/models") {
          return Response.json({ data: [] });
        }

        return new Response("Not Found", { status: 404 });
      },
    });
    servers.push(server);
    const origin = `http://127.0.0.1:${server.port}`;

    // 1. Built-in OpenAI-compatible provider with new model detection
    const openaiRes = await fetchProviderModels({
      aiConfig: {
        provider: "deepseek",
        apiKey: "sk-ds-123",
        baseUrl: `${origin}/openai/v1`,
      },
    });
    expect(openaiRes.ok).toBe(true);
    expect(openaiRes.totalCount).toBe(2);
    expect(openaiRes.newCount).toBe(1);
    expect(openaiRes.models.map((m: any) => m.id)).toEqual([
      "deepseek-flash",
      "deepseek-v4-preview",
    ]);
    expect(
      openaiRes.models.find((m: any) => m.id === "deepseek-v4-preview"),
    ).toMatchObject({
      isNew: true,
      contextWindow: 256000,
      maxTokens: 32000,
    });
    expect(capturedHeaders["/openai/v1/models"].authorization).toBe(
      "Bearer sk-ds-123",
    );

    // 2. Versionless custom-openai root falls back from /models (404) -> /v1/models (200)
    const ollamaRes = await fetchProviderModels({
      aiConfig: {
        provider: CUSTOM_PROVIDERS.OPENAI,
        apiKey: "",
        baseUrl: `${origin}/ollama`,
      },
    });
    expect(ollamaRes.ok).toBe(true);
    expect(ollamaRes.endpoint).toBe(`${origin}/ollama/v1/models`);
    expect(ollamaRes.models.map((m: any) => m.id)).toEqual([
      "llama3.3:70b",
      "qwen2.5:14b",
    ]);

    // 3. Bare array payload (Together AI format) skips embeddings
    const togetherRes = await fetchProviderModels({
      aiConfig: {
        provider: "together",
        apiKey: "sk-tg",
        baseUrl: `${origin}/together/v1`,
      },
    });
    expect(togetherRes.ok).toBe(true);
    expect(togetherRes.models.map((m: any) => m.id)).toEqual([
      "meta-llama/Llama-4-Scout",
    ]);

    // 4. Anthropic protocol headers & parsing
    const antRes = await fetchProviderModels({
      aiConfig: {
        provider: "anthropic",
        apiKey: "sk-ant-key",
        baseUrl: `${origin}/anthropic`,
      },
    });
    expect(antRes.ok).toBe(true);
    expect(antRes.models[0]).toMatchObject({
      id: "claude-sonnet-4-9",
      name: "Claude Sonnet 4.9",
    });
    expect(capturedHeaders["/anthropic/v1/models"]["x-api-key"]).toBe(
      "sk-ant-key",
    );
    expect(
      capturedHeaders["/anthropic/v1/models"][
        "anthropic-dangerous-direct-browser-access"
      ],
    ).toBe("true");

    // 5. Google Gemini protocol header (no key in query string) & generateContent filter
    const googleRes = await fetchProviderModels({
      aiConfig: {
        provider: "google",
        apiKey: "AIza-secret",
        baseUrl: `${origin}/google/v1beta`,
      },
    });
    expect(googleRes.ok).toBe(true);
    expect(googleRes.endpoint).not.toContain("AIza-secret");
    expect(capturedHeaders["/google/v1beta/models"]["x-goog-api-key"]).toBe(
      "AIza-secret",
    );
    expect(googleRes.models).toEqual([
      {
        id: "gemini-99-flash-preview",
        name: "Gemini 99 Flash Preview",
        contextWindow: 1048576,
        maxTokens: 65536,
        isNew: true,
      },
    ]);

    // 6. Auth failure redacts API key and respects English locale
    const authFail = await fetchProviderModels({
      aiConfig: {
        provider: CUSTOM_PROVIDERS.OPENAI,
        apiKey: "sk-ultra-secret-987654",
        baseUrl: `${origin}/auth-fail`,
      },
      locale: "en",
    });
    expect(authFail.ok).toBe(false);
    expect(authFail.code).toBe("AUTH_ERROR");
    expect(authFail.error).not.toContain("sk-ultra-secret-987654");
    expect(authFail.error).toContain("[REDACTED]");
    expect(authFail.error).toContain("Authentication failed");

    // 7. Unsupported (404), rate-limited (429), and empty list errors
    const unsupported = await fetchProviderModels({
      aiConfig: {
        provider: "minimax-cn",
        apiKey: "sk-mm",
        baseUrl: `${origin}/unsupported`,
      },
      locale: "zh-CN",
    });
    expect(unsupported).toMatchObject({
      ok: false,
      code: "MODEL_LIST_UNSUPPORTED",
    });

    const rateLimited = await fetchProviderModels({
      aiConfig: {
        provider: CUSTOM_PROVIDERS.OPENAI,
        apiKey: "",
        baseUrl: `${origin}/rate-limit/v1`,
      },
    });
    expect(rateLimited).toMatchObject({ ok: false, code: "RATE_LIMITED" });

    const empty = await fetchProviderModels({
      aiConfig: {
        provider: CUSTOM_PROVIDERS.OPENAI,
        apiKey: "",
        baseUrl: `${origin}/empty/v1`,
      },
    });
    expect(empty).toMatchObject({ ok: false, code: "MODEL_LIST_EMPTY" });

    // 8. Pure parser sanity
    expect(
      parseModelsPayload("openai", {
        data: [{ id: "bad id" }, { id: "good-id" }],
      }),
    ).toEqual([
      { id: "good-id", name: "good-id", contextWindow: 0, maxTokens: 0 },
    ]);
  });

  test("normalizeFetchedModelsCache enforces scope and per-scope model bounds cleanly", () => {
    const oversized: Record<string, any> = {};
    for (let i = 0; i < MAX_FETCHED_MODEL_SCOPES + 5; i += 1) {
      oversized[buildFetchedModelsScopeKey(`prov-${i}`, "")] = {
        fetchedAt: 1000 + i,
        models: [{ id: `model-${i}` }],
      };
    }
    const normalized = normalizeFetchedModelsCache(oversized);
    expect(Object.keys(normalized).length).toBe(MAX_FETCHED_MODEL_SCOPES);
    expect(normalized["prov-0::"]).toBeUndefined();
    expect(normalized[`prov-${MAX_FETCHED_MODEL_SCOPES + 4}::`]).toBeDefined();

    const manyModels = Array.from(
      { length: MAX_FETCHED_MODELS_PER_SCOPE + 25 },
      (_, idx) => ({ id: `m-${idx}` }),
    );
    const capped = normalizeFetchedModelsCache({
      "deepseek::": { fetchedAt: 2000, models: manyModels },
    });
    expect(capped["deepseek::"].models.length).toBe(
      MAX_FETCHED_MODELS_PER_SCOPE,
    );
  });
});
