/**
 * Shared build-time serializer and runtime deserializer for the slimmed
 * built-in provider catalog snapshot bundled into `options.js`.
 *
 * Preserves per-model `api` overrides whenever a model uses a different wire
 * protocol than its provider's `defaultApi`.
 */

export function packBuiltinCatalogSnapshot(snapshot) {
  const src = snapshot && typeof snapshot === "object" ? snapshot : {};
  const providers = Array.isArray(src.providers) ? src.providers : [];

  const cwFreq = new Map();
  const apiFreq = new Map();
  for (const p of providers) {
    const defaultApi = p?.defaultApi || "openai-completions";
    for (const m of p?.models ?? []) {
      const cw = m?.contextWindow || 0;
      cwFreq.set(cw, (cwFreq.get(cw) || 0) + 1);
      if (m?.api && m.api !== defaultApi) {
        apiFreq.set(m.api, (apiFreq.get(m.api) || 0) + 1);
      }
    }
  }

  const cws = [];
  const cwIndex = new Map();
  for (const [cw] of [...cwFreq.entries()].sort((a, b) => b[1] - a[1])) {
    cwIndex.set(cw, cws.length);
    cws.push(cw);
  }

  const apis = [];
  const apiIndex = new Map();
  for (const [api] of [...apiFreq.entries()].sort((a, b) => b[1] - a[1])) {
    apiIndex.set(api, apis.length);
    apis.push(api);
  }

  const packedProviders = providers.map((p) => {
    const defaultApi = p.defaultApi || "openai-completions";
    return [
      p.id,
      defaultApi,
      p.defaultBaseUrl || "",
      (p.models || []).map((m) => {
        const nm = m.name === m.id ? 0 : m.name;
        const ci = cwIndex.get(m.contextWindow || 0) ?? 0;
        const hasApiOverride = Boolean(m.api && m.api !== defaultApi);
        const ai = hasApiOverride ? (apiIndex.get(m.api) ?? -1) : -1;
        const hasReasoning = Boolean(m.reasoning);
        if (!hasReasoning && !hasApiOverride) {
          return nm === 0 ? [m.id, ci] : [m.id, ci, nm];
        }
        const lvl = hasReasoning
          ? m.lowestThinkingLevel && m.lowestThinkingLevel !== "off"
            ? m.lowestThinkingLevel
            : 1
          : 0;
        return hasApiOverride ? [m.id, ci, nm, lvl, ai] : [m.id, ci, nm, lvl];
      }),
    ];
  });

  return {
    generatedAt:
      typeof src.generatedAt === "number" && Number.isFinite(src.generatedAt)
        ? src.generatedAt
        : null,
    cws,
    apis,
    providers: packedProviders,
  };
}

export function unpackBuiltinCatalogSnapshot(packed) {
  const src = packed && typeof packed === "object" ? packed : {};
  const cws = Array.isArray(src.cws) ? src.cws : [];
  const apis = Array.isArray(src.apis) ? src.apis : [];
  const providers = Array.isArray(src.providers) ? src.providers : [];

  return {
    generatedAt:
      typeof src.generatedAt === "number" && Number.isFinite(src.generatedAt)
        ? src.generatedAt
        : null,
    providers: providers.map(([id, defaultApi, defaultBaseUrl, models]) => ({
      id,
      defaultApi,
      defaultBaseUrl,
      models: (models || []).map(([mid, ci, nm, r, ai]) => {
        const resolvedApi =
          typeof ai === "number" && ai >= 0 && typeof apis[ai] === "string"
            ? apis[ai]
            : defaultApi;
        return {
          id: mid,
          name: nm || mid,
          api: resolvedApi,
          contextWindow: cws[ci] || 0,
          reasoning: Boolean(r),
          lowestThinkingLevel: typeof r === "string" ? r : "off",
        };
      }),
    })),
  };
}
