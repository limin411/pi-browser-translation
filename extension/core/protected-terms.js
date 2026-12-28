export const PROTECTED_TERMS = Object.freeze([
  "Docker Hardened Images",
  "Docker Model Runner",
  "Docker Build Cloud",
  "Docker MCP Toolkit",
  "Docker Desktop",
  "Docker Compose",
  "Docker Sandboxes",
  "Docker Suite",
  "Docker Offload",
  "Docker Engine",
  "Docker Scout",
  "Docker Hub",
  "Docker App",
  "Kubernetes",
  "GitHub",
  "GitLab",
  "OpenAI",
  "Anthropic",
  "Linux",
  "macOS",
  "Docker",
  "sbx",
  "pi",
]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const termAlternatives = [...PROTECTED_TERMS]
  .sort((a, b) => b.length - a.length)
  .map((term) => term.split(/\s+/).map(escapeRegex).join("\\s+"))
  .join("|");
const PROTECTED_TERM_RE = new RegExp(`\\b(?:${termAlternatives})\\b`, "gi");
const normalizedTerms = new Set(
  PROTECTED_TERMS.map((term) => term.replace(/\s+/g, " ").toLowerCase()),
);

export const PROTECTED_TERMS_PROMPT_LINE = `- Never translate or alter these protected brand/product terms when they appear; keep them exactly as written: ${PROTECTED_TERMS.join(", ")}.`;

export function isProtectedTermText(value) {
  const normalized = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return Boolean(normalized) && normalizedTerms.has(normalized);
}

export function splitProtectedTerms(value) {
  const src = String(value ?? "");
  if (!src) return [{ text: "", protected: false }];
  const out = [];
  let last = 0;
  PROTECTED_TERM_RE.lastIndex = 0;
  let match = PROTECTED_TERM_RE.exec(src);
  while (match) {
    const term = match[0];
    if (match.index > last) {
      out.push({ text: src.slice(last, match.index), protected: false });
    }
    out.push({ text: term, protected: true });
    last = match.index + term.length;
    match = PROTECTED_TERM_RE.exec(src);
  }
  if (!out.length) return [{ text: src, protected: false }];
  if (last < src.length) out.push({ text: src.slice(last), protected: false });
  return out;
}
