/**
 * Official @earendil-works/pi-ai built-in providers that cannot run cleanly in a
 * WebExtension using a single API key (+ optional Base URL).
 *
 * Kept dependency-free so background builds can prune unsupported provider
 * factories and drivers without pulling in `@earendil-works/pi-ai/providers/all`.
 */
export const UNSUPPORTED_BROWSER_PROVIDERS = Object.freeze({
  "amazon-bedrock":
    "Requires AWS SDK SigV4 / IAM credentials (non-browser auth flow)",
  "cloudflare-ai-gateway":
    "Requires cf-aig-authorization header and separate account/gateway IDs across mixed sub-paths",
  "google-ai-ultra":
    "Requires dedicated host Google OAuth client (google-interactions)",
  "openai-codex": "OAuth-only ChatGPT subscription (no API key auth)",
  typesafe: "Classifier-only provider (0 chat models)",
});

export function isUnsupportedBrowserProvider(providerId) {
  return Object.hasOwn(UNSUPPORTED_BROWSER_PROVIDERS, String(providerId ?? ""));
}
