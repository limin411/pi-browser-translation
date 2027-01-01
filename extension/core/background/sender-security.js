import { MESSAGE_TYPES } from "../protocol.js";

const NETWORK_ERROR_PATTERN =
  /\b(?:failed to fetch|fetch failed|networkerror|network error|load failed|network request failed)\b/i;

export const OPTIONS_ONLY_MESSAGE_TYPES = new Set([
  MESSAGE_TYPES.TEST_CONNECTION,
  MESSAGE_TYPES.LIST_MODELS,
  MESSAGE_TYPES.TEST_TTS,
  MESSAGE_TYPES.GET_CACHE_STATS,
  MESSAGE_TYPES.CLEAR_CACHE,
  MESSAGE_TYPES.GET_USAGE_STATS,
  MESSAGE_TYPES.CLEAR_USAGE_STATS,
]);

const EXTENSION_URL_PROTOCOLS = new Set([
  "chrome-extension:",
  "moz-extension:",
  "safari-web-extension:",
  "extension:",
  "ms-browser-extension:",
  "browser-extension:",
]);

export function isNetworkFailureCode(code) {
  return code === "NETWORK_ERROR" || code === "UPSTREAM_ERROR";
}

export function isNetworkException(err) {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  if (err?.name === "TypeError" || err?.name === "NetworkError") return true;
  const message = err instanceof Error ? err.message : String(err);
  return NETWORK_ERROR_PATTERN.test(message);
}

export function parseExtensionPageUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!EXTENSION_URL_PROTOCOLS.has(parsed.protocol) || !parsed.host) {
    return null;
  }
  return {
    protocol: parsed.protocol,
    host: parsed.host.toLowerCase(),
    pathname: parsed.pathname,
  };
}

function matchesExtensionPage(parsedUrl, expectedUrl) {
  return Boolean(
    parsedUrl &&
      expectedUrl &&
      parsedUrl.protocol === expectedUrl.protocol &&
      parsedUrl.host === expectedUrl.host &&
      parsedUrl.pathname === expectedUrl.pathname,
  );
}

export function isTrustedOptionsSender(sender, expectedIdentity) {
  if (
    expectedIdentity.extensionId &&
    sender?.id != null &&
    String(sender.id) !== expectedIdentity.extensionId
  ) {
    return false;
  }
  const hasSenderUrl = typeof sender?.url === "string" && sender.url.length > 0;
  if (!sender?.tab) {
    if (!hasSenderUrl) return true;
    const parsedSenderUrl = parseExtensionPageUrl(sender.url);
    if (!parsedSenderUrl) return false;
    if (!expectedIdentity.optionsUrl) return true;
    return matchesExtensionPage(parsedSenderUrl, expectedIdentity.optionsUrl);
  }
  if (!expectedIdentity.optionsUrl) return false;
  if (sender.frameId !== undefined && sender.frameId !== 0) return false;
  const rawCandidateUrl = hasSenderUrl
    ? sender.url
    : typeof sender.tab?.url === "string"
      ? sender.tab.url
      : "";
  const candidateUrl = parseExtensionPageUrl(rawCandidateUrl);
  return matchesExtensionPage(candidateUrl, expectedIdentity.optionsUrl);
}

export function extractSenderOrigin(sender) {
  const rawUrl =
    (typeof sender?.url === "string" && sender.url) ||
    (typeof sender?.tab?.url === "string" && sender.tab.url) ||
    "";
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed sender URLs.
  }
  return "";
}

export function collectSecrets(rawConfig, message) {
  const secrets = [];
  if (typeof rawConfig?.apiKey === "string" && rawConfig.apiKey) {
    secrets.push(rawConfig.apiKey);
  }
  if (typeof rawConfig?.ttsApiKey === "string" && rawConfig.ttsApiKey) {
    secrets.push(rawConfig.ttsApiKey);
  }
  if (
    typeof message?.aiConfig?.apiKey === "string" &&
    message.aiConfig.apiKey
  ) {
    secrets.push(message.aiConfig.apiKey);
  }
  if (
    typeof message?.ttsConfig?.ttsApiKey === "string" &&
    message.ttsConfig.ttsApiKey
  ) {
    secrets.push(message.ttsConfig.ttsApiKey);
  }
  return secrets;
}
