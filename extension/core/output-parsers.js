import { MAX_STUDY_FOLLOWUP_ANSWER_CHARS } from "./protocol-constants.js";

/**
 * Bounded, resilient JSON / NDJSON / Study Mode output parsers.
 */

export const MAX_STREAM_BUFFER_CHARS = 256 * 1024;
const MAX_STUDY_TRANSLATION_CHARS = 2_000;

const STUDY_PLACEHOLDER_PATTERN =
  /^(?:n\/a|none|null|nil|undefined|[-–—]+|无|無|なし|없음|aucun|нет)$/i;

function cleanStudyText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim();
  if (!cleaned || STUDY_PLACEHOLDER_PATTERN.test(cleaned)) return "";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

function cleanStudyList(
  raw,
  maxItems = 4,
  maxLen = 80,
  splitPattern = /[,;；、·\n]/,
) {
  let candidates = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === "string") {
    candidates = raw.split(splitPattern);
  }
  const seen = new Set();
  const result = [];
  for (const item of candidates) {
    const cleaned = cleanStudyText(item, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

function cleanStudyExamples(raw, legacySource, legacyTranslation) {
  const examples = [];
  const seen = new Set();
  const push = (sourceRaw, translationRaw) => {
    if (examples.length >= 2) return;
    const s = cleanStudyText(sourceRaw, 240);
    if (!s) return;
    let t = cleanStudyText(translationRaw, 240);
    if (t && t.toLowerCase() === s.toLowerCase()) t = "";
    const key = `${s.toLowerCase()}\u0000${t.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    examples.push({ s, t });
  };
  const consume = (item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return;
    push(
      item.s ?? item.source ?? item.en ?? item.example,
      item.t ?? item.translation ?? item.zh ?? item.exampleT,
    );
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      consume(item);
      if (examples.length >= 2) break;
    }
  } else if (raw && typeof raw === "object") {
    consume(raw);
  }
  if (examples.length === 0) push(legacySource, legacyTranslation);
  return examples;
}

function stripCodeFences(raw) {
  let text = String(raw ?? "").trim();
  if (text.startsWith("```")) {
    const firstNewline = text.indexOf("\n");
    if (firstNewline === -1) {
      text = text
        .replace(/^```[A-Za-z0-9_-]*\s*/, "")
        .replace(/\s*```$/, "")
        .trim();
    } else {
      text = text.slice(firstNewline + 1).trim();
      if (text.endsWith("```")) {
        text = text.slice(0, -3).trim();
      }
    }
  }
  return text;
}

/**
 * Iterates candidate balanced `{...}` substrings until one parses as a plain
 * object (optionally matching `predicate`). Recovers cleanly when model output
 * contains a preamble like `Note: {term} ... {"t":"..."}`.
 */
export function extractFirstJsonObject(text, predicate) {
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const openIdx = text.indexOf("{", searchFrom);
    if (openIdx === -1) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;
    let matchedEnd = -1;

    for (let i = openIdx; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === "{") {
        depth += 1;
        continue;
      }
      if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          matchedEnd = i;
          break;
        }
      }
    }

    if (matchedEnd === -1) {
      // Unclosed brace at openIdx; advance past `{` to check any subsequent object.
      searchFrom = openIdx + 1;
      continue;
    }

    const candidate = text.slice(openIdx, matchedEnd + 1);
    if (!predicate) return candidate;
    try {
      const parsed = JSON.parse(candidate);
      if (predicate(parsed)) return candidate;
    } catch {
      // Keep scanning for a valid JSON object after this brace block.
    }
    searchFrom = openIdx + 1;
  }
  return null;
}

export function parseStudyResult(rawOutput) {
  const text = stripCodeFences(rawOutput);
  const rawJson = extractFirstJsonObject(
    text,
    (parsed) =>
      Boolean(parsed) &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      typeof parsed.t === "string" &&
      parsed.t.trim().length > 0,
  );
  if (!rawJson) {
    throw new Error("Model study output is missing valid translation");
  }
  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Model study output is not valid JSON");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    typeof parsed.t !== "string" ||
    !parsed.t.trim()
  ) {
    throw new Error("Model study output is missing valid translation");
  }

  const trimmedT = parsed.t.trim();
  const cappedT =
    trimmedT.length > MAX_STUDY_TRANSLATION_CHARS
      ? `${trimmedT.slice(0, MAX_STUDY_TRANSLATION_CHARS - 1)}…`
      : trimmedT;
  return {
    t: cappedT,
    p: cleanStudyText(parsed.p, 80),
    pos: cleanStudyText(parsed.pos, 32),
    lemma: cleanStudyText(parsed.lemma, 64),
    senses: cleanStudyList(parsed.senses, 2, 160, /[;；\n]/),
    structure: cleanStudyText(parsed.structure, 360),
    expressions: cleanStudyList(parsed.expressions, 4, 120, /[;；\n]/),
    parts: cleanStudyText(parsed.parts, 240),
    nuance: cleanStudyText(parsed.nuance, 320),
    collocations: cleanStudyList(parsed.collocations),
    examples: cleanStudyExamples(
      parsed.examples,
      parsed.example,
      parsed.exampleT,
    ),
    related: cleanStudyList(parsed.related),
  };
}

export function parseStudyFollowUpAnswer(rawOutput) {
  const text = stripCodeFences(rawOutput).trim();
  if (!text) return "";
  return text.length > MAX_STUDY_FOLLOWUP_ANSWER_CHARS
    ? `${text.slice(0, MAX_STUDY_FOLLOWUP_ANSWER_CHARS - 1)}…`
    : text;
}

function normalizeParsedItem(row) {
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return null;
  }
  if (
    typeof row.id === "number" &&
    Number.isInteger(row.id) &&
    typeof row.t === "string"
  ) {
    return { id: row.id, t: row.t };
  }
  return null;
}

/**
 * Incrementally extracts completed {"id":number,"t":string} JSON objects from
 * streamed NDJSON/JSONL or JSON-array text (even inside Markdown code fences).
 * Includes bounded buffer protection and newline resync when a malformed line
 * contains a stray `{` or unescaped `"`.
 */
export function createIncrementalTranslationParser(onItem, options = {}) {
  const maxBufferChars =
    Number.isInteger(options.maxBufferChars) && options.maxBufferChars > 0
      ? options.maxBufferChars
      : MAX_STREAM_BUFFER_CHARS;
  const items = [];
  let buffer = "";
  let scanPos = 0;
  let objectStart = -1;
  let braceDepth = 0;
  let inString = false;
  let escaped = false;

  function emitObject(rawJson) {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return false;
    }
    const item = normalizeParsedItem(parsed);
    if (!item) return false;
    items.push(item);
    if (typeof onItem === "function") {
      onItem(item);
    }
    return true;
  }

  function resetObjectScan(nextBuffer = "") {
    buffer = nextBuffer;
    scanPos = 0;
    objectStart = -1;
    braceDepth = 0;
    inString = false;
    escaped = false;
  }

  function tryResyncFromNextLine(newlineIdx) {
    if (objectStart === -1) return false;
    // In valid JSONL, a literal newline cannot occur unescaped inside a JSON string.
    const rest = buffer.slice(newlineIdx + 1);
    if (/^\s*\{\s*"id"\s*:/.test(rest)) {
      resetObjectScan(rest);
      return true;
    }
    const laterIdx = rest.search(/\n\s*\{\s*"id"\s*:/);
    if (laterIdx !== -1) {
      resetObjectScan(rest.slice(laterIdx + 1));
      return true;
    }
    return false;
  }

  function scan() {
    while (scanPos < buffer.length) {
      const ch = buffer[scanPos];
      if (objectStart === -1) {
        if (ch === "{") {
          objectStart = scanPos;
          braceDepth = 1;
          inString = false;
          escaped = false;
        }
        scanPos += 1;
        continue;
      }

      // Raw newline inside a string literal signals a broken/unterminated line.
      if (ch === "\n" && inString && tryResyncFromNextLine(scanPos)) {
        continue;
      }

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        scanPos += 1;
        continue;
      }

      if (ch === '"') {
        inString = true;
        scanPos += 1;
        continue;
      }

      if (ch === "{") {
        // Recover if a stray unclosed `{` precedes a fresh `{"id":` JSONL line.
        if (
          braceDepth === 1 &&
          scanPos > objectStart &&
          buffer.slice(objectStart, scanPos).includes("\n") &&
          /^\{\s*"id"\s*:/.test(buffer.slice(scanPos))
        ) {
          resetObjectScan(buffer.slice(scanPos));
          continue;
        }
        braceDepth += 1;
        scanPos += 1;
        continue;
      }

      if (ch === "}") {
        braceDepth -= 1;
        if (braceDepth === 0) {
          const rawJson = buffer.slice(objectStart, scanPos + 1);
          const rest = buffer.slice(scanPos + 1);
          resetObjectScan(rest);
          emitObject(rawJson);
          continue;
        }
      }

      scanPos += 1;
    }

    if (objectStart === -1 && buffer.length > 0) {
      buffer = "";
      scanPos = 0;
    } else if (buffer.length > maxBufferChars) {
      const lastObjLine = buffer.lastIndexOf("\n");
      if (lastObjLine !== -1) {
        resetObjectScan(buffer.slice(lastObjLine + 1));
      } else {
        resetObjectScan("");
      }
    }
  }

  return {
    push(chunk) {
      if (typeof chunk !== "string" || chunk.length === 0) return;
      buffer += chunk;
      scan();
    },
    getItems() {
      return items;
    },
  };
}

export function parseTranslationArray(rawOutput) {
  const text = stripCodeFences(rawOutput);

  const firstObj = text.indexOf("{");
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");

  const parseBracketArray = () => {
    if (start === -1 || end === -1 || end <= start) return null;
    let parsed;
    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    } catch {
      return null;
    }
    if (!Array.isArray(parsed)) return null;
    const items = [];
    for (const row of parsed) {
      const item = normalizeParsedItem(row);
      if (item) items.push(item);
    }
    return items;
  };

  // If text begins with `[` before any `{`, parse directly as a JSON array.
  if (firstObj === -1 || (start !== -1 && start < firstObj)) {
    const arrItems = parseBracketArray();
    if (arrItems !== null) return arrItems;
  }

  // Otherwise try incremental NDJSON/JSONL object extraction first so JSONL lines
  // whose "t" values contain `[...]` are not mistaken for an outer JSON array.
  const parser = createIncrementalTranslationParser();
  parser.push(text);
  const extracted = parser.getItems();
  if (extracted.length > 0) {
    return extracted;
  }

  // Fallback for wrapper objects like {"translations":[{"id":0,"t":"..."}]}.
  const fallbackArr = parseBracketArray();
  if (fallbackArr !== null && fallbackArr.length > 0) {
    return fallbackArr;
  }

  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      "Model output does not contain a JSON array or JSONL objects",
    );
  }
  throw new Error("Model output is not valid JSON");
}
