const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const IPV6_HOST_RE = /^\[[0-9a-f:.]+\]$/i;

function isValidHostname(host) {
  if (!host || host.length > 253) return false;
  if (IPV6_HOST_RE.test(host)) return true;
  const labels = host.split(".");
  if (labels.length === 0) return false;
  if (labels.some((label) => !HOSTNAME_LABEL_RE.test(label))) return false;
  return true;
}

/**
 * Normalizes a user-entered or runtime site hostname/domain:
 * - trims, lowercases, strips a leading `*.`, scheme, path, query, fragment, port, trailing dot
 * - strips a leading `www.` when at least three labels remain
 * - accepts domains, localhost/single-label intranet hosts, IPv4 and bracketed IPv6
 *
 * Returns "" for empty or invalid input.
 */
export function normalizeSiteDomain(raw) {
  let value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!value) return "";
  value = value.replace(/^\*\./, "");
  if (!value) return "";
  let host = "";
  if (value.includes("://")) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return "";
      }
      host = parsed.hostname;
    } catch {
      return "";
    }
  } else {
    if (
      /^[a-z][a-z0-9+.-]*:/i.test(value) &&
      !/^[^:]+:\d+(?:[/?#]|$)/.test(value)
    ) {
      return "";
    }
    try {
      host = new URL(`https://${value}`).hostname;
    } catch {
      return "";
    }
  }
  host = host.trim().toLowerCase().replace(/\.+$/, "");
  if (!host) return "";
  if (!host.startsWith("[")) {
    const labels = host.split(".");
    if (labels.length >= 3 && labels[0] === "www") {
      host = labels.slice(1).join(".");
    }
  }
  if (!isValidHostname(host)) return "";
  return host;
}

export function normalizeSiteRuleList(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  const seen = new Set();
  for (const item of raw) {
    const domain = normalizeSiteDomain(item);
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    out.push(domain);
  }
  return out;
}

export function isHostnameInSiteList(hostname, list) {
  const host = normalizeSiteDomain(hostname);
  if (!host) return false;
  for (const rule of normalizeSiteRuleList(list)) {
    if (host === rule || host.endsWith(`.${rule}`)) return true;
  }
  return false;
}

export function resolveSiteAutoTranslate(hostname, options = {}) {
  const host = normalizeSiteDomain(hostname);
  if (!host) return false;
  if (isHostnameInSiteList(host, options?.block)) return false;
  return isHostnameInSiteList(host, options?.allow);
}
