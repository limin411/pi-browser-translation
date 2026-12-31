import {
  cancelResponseBody,
  combineAbortSignals,
  readResponseJsonWithLimit,
  readResponseTextWithLimit,
} from "./http-utils.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";

export const WEB_SEARCH_TOOL_NAME = "web_search";
export const MAX_WEB_SEARCH_QUERY_CHARS = 300;
export const MAX_WEB_SEARCH_RESULTS = 5;
export const MAX_WEB_SEARCH_RESPONSE_BYTES = 256 * 1024;
export const DEFAULT_WEB_SEARCH_TIMEOUT_MS = 15_000;
export const DEFAULT_WEB_SEARCH_PROVIDER_TIMEOUT_MS = 5_000;

export const WEB_SEARCH_TOOL = Object.freeze({
  name: WEB_SEARCH_TOOL_NAME,
  description:
    "Search the public web for current or externally verifiable information. Use only when the question needs facts beyond the study card and your general knowledge; do not use for basic definitions, grammar, examples, or rewrites.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "A concise web search query.",
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
});

export function normalizeWebSearchQuery(raw) {
  return typeof raw === "string"
    ? raw.trim().slice(0, MAX_WEB_SEARCH_QUERY_CHARS)
    : "";
}

const escapeResultText = (value) =>
  String(value ?? "")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\s+/g, " ")
    .trim();

export function formatWebSearchToolResult(results) {
  const rows = Array.isArray(results) ? results : [];
  const lines = ["<web_results>"];
  let used = 0;
  let count = 0;
  for (const row of rows.slice(0, MAX_WEB_SEARCH_RESULTS)) {
    const title = escapeResultText(row?.title) || "Untitled";
    const url = escapeResultText(row?.url);
    const snippet = escapeResultText(row?.snippet);
    if (!/^https?:\/\//i.test(url)) continue;
    const entry = `${count + 1}. ${title}\nURL: ${url}\nSnippet: ${snippet || "(no snippet)"}`;
    if (used + entry.length > 3600) break;
    lines.push(entry);
    used += entry.length;
    count += 1;
  }
  if (count === 0) lines.push("No results found.");
  lines.push("</web_results>");
  return lines.join("\n");
}

function normalizeResult(raw) {
  if (!raw || typeof raw !== "object") return null;
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const snippet =
    typeof raw.snippet === "string"
      ? raw.snippet.trim()
      : typeof raw.content === "string"
        ? raw.content.trim()
        : "";
  if (!title || !/^https?:\/\//i.test(url)) return null;
  return {
    title: title.slice(0, 300),
    url: url.slice(0, 600),
    snippet: snippet.replace(/\s+/g, " ").slice(0, 500),
  };
}

async function searchTavily({ fetchImpl, query, signal, limit }) {
  const response = await fetchImpl("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tavily-Access-Mode": "keyless",
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      chunks_per_source: 3,
      max_results: limit,
    }),
    signal,
  });
  if (!response.ok) {
    await cancelResponseBody(response);
    throw new Error(`Tavily HTTP ${response.status}`);
  }
  const data = await readResponseJsonWithLimit(
    response,
    MAX_WEB_SEARCH_RESPONSE_BYTES,
  );
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows.map(normalizeResult).filter(Boolean).slice(0, limit);
}

function extractMcpResultText(body) {
  const candidates = [body.trim()];
  for (const line of body.split(/\r\n|\r|\n/)) {
    if (line.startsWith("data:")) candidates.push(line.slice(5).trim());
  }
  for (const candidate of candidates) {
    if (!candidate.startsWith("{")) continue;
    let envelope;
    try {
      envelope = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (envelope?.error) {
      throw new Error(String(envelope.error.message || "MCP request failed"));
    }
    const result = envelope?.result;
    const texts = Array.isArray(result?.content)
      ? result.content
          .filter((item) => item && typeof item.text === "string")
          .map((item) => item.text)
      : [];
    if (result?.isError) {
      throw new Error(texts.join(" ") || "MCP tool failed");
    }
    const text = texts.find((item) => item.trim());
    if (text) return text;
  }
  throw new Error("Unrecognized MCP response");
}

async function searchTinyFish({ fetchImpl, query, signal }) {
  const response = await fetchImpl("https://agent.tinyfish.ai/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "X-TinyFish-Access-Mode": "keyless",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "search", arguments: { query } },
    }),
    signal,
  });
  if (!response.ok) {
    await cancelResponseBody(response);
    throw new Error(`TinyFish HTTP ${response.status}`);
  }
  const body = await readResponseTextWithLimit(
    response,
    MAX_WEB_SEARCH_RESPONSE_BYTES,
  );
  const text = extractMcpResultText(body);
  const data = JSON.parse(text);
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows
    .map((row) =>
      normalizeResult({
        title: row?.title,
        url: row?.url,
        snippet: row?.snippet || row?.content,
      }),
    )
    .filter(Boolean);
}

async function searchFirecrawl({ fetchImpl, query, signal, limit }) {
  const response = await fetchImpl("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit }),
    signal,
  });
  if (!response.ok) {
    await cancelResponseBody(response);
    throw new Error(`Firecrawl HTTP ${response.status}`);
  }
  const data = await readResponseJsonWithLimit(
    response,
    MAX_WEB_SEARCH_RESPONSE_BYTES,
  );
  const candidates = [
    data?.data,
    data?.data?.web,
    data?.data?.results,
    data?.web,
    data?.results,
  ];
  const rows =
    candidates.find((value) => Array.isArray(value) && value.length > 0) ?? [];
  return rows
    .map((row) =>
      normalizeResult({
        title: row?.title,
        url: row?.url,
        snippet: row?.description || row?.snippet || row?.content,
      }),
    )
    .filter(Boolean);
}

function decodeHtml(text) {
  return String(text ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(Number.parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(Number(dec));
      } catch {
        return "";
      }
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function cleanHtmlText(html) {
  return decodeHtml(String(html ?? "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function resolveDuckDuckGoUrl(href) {
  const raw = decodeHtml(String(href ?? "")).trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, "https://duckduckgo.com");
    if (
      /(?:^|\.)duckduckgo\.com$/i.test(url.hostname) &&
      url.pathname === "/l/"
    ) {
      const target = url.searchParams.get("uddg");
      if (target) return target;
    }
    return url.toString();
  } catch {
    return "";
  }
}

function parseDuckDuckGoHtml(html) {
  const source = String(html ?? "");
  const anchors = [];
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of source.matchAll(anchorRe)) {
    const attrs = match[1] || "";
    const classes = /(?:^|\s)class=["']([^"']*)["']/i.exec(attrs)?.[1] || "";
    if (!/\bresult__a\b/i.test(classes)) continue;
    const href = /(?:^|\s)href=["']([^"']*)["']/i.exec(attrs)?.[1] || "";
    anchors.push({
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
      title: cleanHtmlText(match[2]),
      url: resolveDuckDuckGoUrl(href),
    });
  }
  const snippetRe =
    /<(?:a|div|span)\b[^>]*class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i;
  return anchors
    .map((anchor, index) => {
      const nextStart = anchors[index + 1]?.start ?? source.length;
      const slice = source.slice(anchor.end, Math.max(anchor.end, nextStart));
      const snippet = snippetRe.exec(slice)?.[1] ?? "";
      return normalizeResult({
        title: anchor.title,
        url: anchor.url,
        snippet: cleanHtmlText(snippet),
      });
    })
    .filter(Boolean);
}

async function searchDuckDuckGo({ fetchImpl, query, signal }) {
  const response = await fetchImpl(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
      signal,
    },
  );
  if (!response.ok) {
    await cancelResponseBody(response);
    throw new Error(`DuckDuckGo HTTP ${response.status}`);
  }
  const html = await readResponseTextWithLimit(
    response,
    MAX_WEB_SEARCH_RESPONSE_BYTES,
  );
  if (/anomaly-modal|anomaly_modal/i.test(html)) {
    throw new Error("DuckDuckGo blocked the request");
  }
  return parseDuckDuckGoHtml(html);
}

const PROVIDERS = [
  { name: "tavily", search: searchTavily },
  { name: "tinyfish", search: searchTinyFish },
  { name: "firecrawl", search: searchFirecrawl },
  { name: "duckduckgo", search: searchDuckDuckGo },
];

export function createWebSearchService(options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs >= 100
      ? options.timeoutMs
      : DEFAULT_WEB_SEARCH_TIMEOUT_MS;
  const providerTimeoutMs =
    Number.isFinite(options.providerTimeoutMs) &&
    options.providerTimeoutMs >= 100
      ? options.providerTimeoutMs
      : DEFAULT_WEB_SEARCH_PROVIDER_TIMEOUT_MS;
  const providers = options.providers ?? PROVIDERS;

  async function search({
    query,
    signal: externalSignal,
    locale = DEFAULT_UI_LOCALE,
    limit = MAX_WEB_SEARCH_RESULTS,
    timeoutMs: overrideTimeoutMs,
  } = {}) {
    const cleanQuery = normalizeWebSearchQuery(query);
    if (!cleanQuery) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "webSearchFailed"),
      };
    }
    if (externalSignal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    if (typeof fetchImpl !== "function") {
      return {
        ok: false,
        code: "WEB_SEARCH_FAILED",
        error: formatErrorMessage(locale, "webSearchFailed"),
      };
    }
    const cleanLimit = Math.max(
      1,
      Math.min(MAX_WEB_SEARCH_RESULTS, Number(limit) || MAX_WEB_SEARCH_RESULTS),
    );
    const effectiveTimeout =
      Number.isFinite(overrideTimeoutMs) && overrideTimeoutMs >= 100
        ? Math.min(overrideTimeoutMs, timeoutMs)
        : timeoutMs;
    const deadline = Date.now() + effectiveTimeout;
    let emptyProvider = "";
    for (const provider of providers) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const requestTimeout = Math.min(providerTimeoutMs, remaining);
      const combined = combineAbortSignals(requestTimeout, externalSignal);
      try {
        const rows = await provider.search({
          fetchImpl,
          query: cleanQuery,
          signal: combined.signal,
          limit: cleanLimit,
        });
        if (Array.isArray(rows) && rows.length > 0) {
          return {
            ok: true,
            provider: provider.name,
            results: rows.slice(0, cleanLimit),
          };
        }
        if (Array.isArray(rows)) emptyProvider ||= provider.name;
      } catch {
        // Try the next keyless provider.
      } finally {
        combined.cleanup();
      }
      if (externalSignal?.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }
    }
    if (emptyProvider) {
      return { ok: true, provider: emptyProvider, results: [] };
    }
    return {
      ok: false,
      code: "WEB_SEARCH_FAILED",
      error: formatErrorMessage(locale, "webSearchFailed"),
    };
  }

  return { search };
}
