import {
  addEl,
  makeEl,
  qs,
  removeEl,
  setAttr,
} from "./selection-overlay-utils.js";

const SECTION_KEYS = new Set([
  "senses",
  "structure",
  "expressions",
  "parts",
  "nuance",
  "collocations",
  "example",
  "related",
]);
const SECTION_COMPARE_RE = /[\s;；,，、·]/g;

export const normalizeSectionText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(SECTION_COMPARE_RE, "");

export const buildSectionRow = (doc, section, bodyKey = "") => {
  const key =
    typeof section.key === "string" && SECTION_KEYS.has(section.key)
      ? section.key
      : "";
  const row = makeEl(doc, "div", key ? `pi-s-sec is-${key}` : "pi-s-sec");
  if (key) setAttr(row, "data-key", key);
  const value = makeEl(doc, "div", "pi-s-v");
  const raw = String(section.text ?? "");
  if (key === "example") {
    const wrap = makeEl(doc, "div", "pi-s-examples");
    for (const block of raw.split(/\n{2,}/)) {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (!lines.length) continue;
      addEl(
        wrap,
        addEl(
          makeEl(doc, "div", "pi-s-example"),
          makeEl(doc, "div", "pi-s-example-s", lines[0]),
          lines.length > 1
            ? makeEl(doc, "div", "pi-s-example-t", lines.slice(1).join("\n"))
            : null,
        ),
      );
    }
    addEl(value, wrap);
  } else if (key === "senses") {
    const list = makeEl(doc, "ul", "pi-s-list");
    for (const line of raw.split("\n")) {
      const text = line.trim();
      if (text && (!bodyKey || normalizeSectionText(text) !== bodyKey)) {
        addEl(list, makeEl(doc, "li", "pi-s-li", text));
      }
    }
    addEl(value, list);
  } else if (key === "collocations" || key === "related") {
    const chips = makeEl(doc, "div", "pi-s-chips");
    for (const part of raw.split(/\s*·\s*|\n/)) {
      const text = part.trim();
      if (text) addEl(chips, makeEl(doc, "span", "pi-s-chip", text));
    }
    addEl(value, chips);
  } else {
    value.textContent = raw;
  }
  return addEl(row, makeEl(doc, "span", "pi-s-k", section.label), value);
};

const formatCount = (template, count) =>
  String(template ?? "").replace("{n}", String(count));

function appendInlineText(doc, parent, text) {
  for (const part of String(text ?? "").split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)) {
    if (!part) continue;
    addEl(
      parent,
      part.length > 4 && part.startsWith("**") && part.endsWith("**")
        ? makeEl(doc, "strong", null, part.slice(2, -2))
        : part.length > 2 && part.startsWith("`") && part.endsWith("`")
          ? makeEl(doc, "code", "pi-s-md-code", part.slice(1, -1))
          : doc.createTextNode
            ? doc.createTextNode(part)
            : makeEl(doc, "span", null, part),
    );
  }
}

export function renderRichAnswer(doc, container, raw) {
  const lines = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const listMatch = (line) => /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(line);
  const isQuote = (line) => /^\s*>\s?/.test(line);
  const isFence = (line) => /^\s*```/.test(line);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (isFence(line)) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !isFence(lines[i])) codeLines.push(lines[i++]);
      if (i < lines.length) i += 1;
      addEl(
        container,
        addEl(
          makeEl(doc, "pre", "pi-s-md-pre"),
          makeEl(doc, "code", null, codeLines.join("\n")),
        ),
      );
      continue;
    }
    if (isQuote(line)) {
      const quote = makeEl(doc, "blockquote", "pi-s-md-quote");
      for (let first = true; i < lines.length && isQuote(lines[i]); i += 1) {
        if (!first) addEl(quote, doc.createElement("br"));
        appendInlineText(doc, quote, lines[i].replace(/^\s*>\s?/, ""));
        first = false;
      }
      addEl(container, quote);
      continue;
    }
    const listStart = listMatch(line);
    if (listStart) {
      const ordered = /^\d/.test(listStart[1]);
      const list = makeEl(doc, ordered ? "ol" : "ul", "pi-s-md-list");
      while (i < lines.length) {
        const item = listMatch(lines[i]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        const li = makeEl(doc, "li");
        appendInlineText(doc, li, item[2]);
        addEl(list, li);
        i += 1;
      }
      addEl(container, list);
      continue;
    }
    const p = makeEl(doc, "p");
    let first = true;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isFence(lines[i]) &&
      !isQuote(lines[i]) &&
      !listMatch(lines[i])
    ) {
      if (!first) addEl(p, doc.createElement("br"));
      appendInlineText(doc, p, lines[i]);
      first = false;
      i += 1;
    }
    if (!first) addEl(container, p);
    else i += 1;
  }
}

export function buildSearchTrace(doc, webSearch, copy) {
  const searches = Array.isArray(webSearch?.searches)
    ? webSearch.searches.filter(
        (row) => row && typeof row.query === "string" && row.query.trim(),
      )
    : [];
  if (!searches.length) return null;
  const details = makeEl(doc, "details", "pi-s-search");
  setAttr(details, "open", "");
  const steps = makeEl(doc, "div", "pi-s-search-steps");
  for (const search of searches) {
    const count = Number.isFinite(search.resultCount)
      ? search.resultCount
      : Array.isArray(search.results)
        ? search.results.length
        : 0;
    addEl(
      steps,
      addEl(
        makeEl(doc, "div", "pi-s-search-step"),
        makeEl(doc, "span", "pi-s-search-q", search.query.trim()),
        makeEl(
          doc,
          "span",
          "pi-s-search-n",
          formatCount(copy.selFollowUpResultCount, count),
        ),
      ),
    );
  }
  return addEl(
    details,
    addEl(
      makeEl(doc, "summary", "pi-s-search-head"),
      makeEl(
        doc,
        "span",
        "pi-s-search-title",
        formatCount(copy.selFollowUpSearched, searches.length),
      ),
    ),
    steps,
  );
}

export function buildSourceCards(doc, webSearch, copy) {
  const rows = Array.isArray(webSearch?.sources) ? webSearch.sources : [];
  const cards = [];
  const seen = new Set();
  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
    if (!rawUrl || seen.has(rawUrl)) continue;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    seen.add(rawUrl);
    const card = makeEl(doc, "a", "pi-s-source");
    setAttr(card, "href", rawUrl);
    setAttr(card, "target", "_blank");
    setAttr(card, "rel", "noopener noreferrer");
    const snippet = String(item.snippet ?? "").trim();
    addEl(
      card,
      addEl(
        makeEl(doc, "div", "pi-s-source-top"),
        makeEl(
          doc,
          "span",
          "pi-s-source-title",
          String(item.title ?? "").trim() || parsed.hostname,
        ),
        makeEl(
          doc,
          "span",
          "pi-s-source-host",
          parsed.hostname.replace(/^www\./, ""),
        ),
      ),
      snippet ? makeEl(doc, "span", "pi-s-source-snippet", snippet) : null,
    );
    cards.push(card);
  }
  if (!cards.length) return null;
  const list = addEl(makeEl(doc, "div", "pi-s-search-steps"), ...cards);
  return addEl(
    makeEl(doc, "details", "pi-s-search pi-s-sources"),
    addEl(
      makeEl(doc, "summary", "pi-s-search-head"),
      makeEl(
        doc,
        "span",
        "pi-s-search-title",
        `${copy.selFollowUpSources} (${cards.length})`,
      ),
    ),
    list,
  );
}

export function updateFollowLoading(doc, el, copy, pending, swap) {
  const p = pending?.progress;
  const phase =
    p?.phase === "searching" || p?.phase === "answering" ? p.phase : "thinking";
  const label =
    phase === "searching"
      ? copy.selFollowUpSearching
      : phase === "answering"
        ? copy.selFollowUpAnswering
        : copy.selFollowUpLoading;
  const query =
    phase === "searching" && typeof p?.query === "string" ? p.query.trim() : "";
  setAttr(el, "data-phase", phase);
  const hd = qs(el, ".pi-th");
  if (!hd) return;
  const prevT = qs(hd, ".pi-tt");
  const prevQ = qs(hd, ".pi-s-followup-query");
  if (!prevT || prevT.textContent !== label) {
    removeEl(prevT);
    const txt = makeEl(doc, "span", swap ? "pi-tt is-swap" : "pi-tt", label);
    if (prevQ && hd.insertBefore) hd.insertBefore(txt, prevQ);
    else {
      removeEl(prevQ);
      addEl(
        hd,
        txt,
        query ? makeEl(doc, "span", "pi-s-followup-query", query) : null,
      );
      return;
    }
  }
  if (query) {
    if (!prevQ || prevQ.textContent !== query) {
      removeEl(prevQ);
      addEl(hd, makeEl(doc, "span", "pi-s-followup-query", query));
    }
  } else removeEl(prevQ);
}

export function buildFollowLoading(doc, copy, pending) {
  const bars = addEl(
    makeEl(doc, "div", "pi-tb"),
    makeEl(doc, "i"),
    makeEl(doc, "i"),
  );
  setAttr(bars, "aria-hidden", "true");
  const el = addEl(
    makeEl(doc, "div", "pi-s-followup-loading"),
    makeEl(doc, "span", "pi-th"),
    bars,
  );
  updateFollowLoading(doc, el, copy, pending, false);
  return el;
}

export function scrollChatBottom(doc, el, smooth) {
  const top = el?.scrollHeight || 0;
  if (
    smooth &&
    el?.scrollTo &&
    !doc?.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  ) {
    try {
      el.scrollTo({ top, behavior: "smooth" });
      return;
    } catch {}
  }
  el.scrollTop = top;
}
