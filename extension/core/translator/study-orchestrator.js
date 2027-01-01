import { createDeferred } from "../concurrency.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "../i18n-errors.js";
import { getStudySectionLabels } from "../i18n-study.js";
import {
  classifyStudyKind,
  MAX_STUDY_FOLLOWUP_QUESTION_CHARS,
  MAX_STUDY_SELECTION_CHARS,
  normalizeStudyContext,
  normalizeStudyFollowUpHistory,
  redactErrorText,
  validateAiConfig,
  validateTargetLang,
} from "../protocol.js";
import { buildStudyCacheKey } from "./cache-and-dict.js";

export function formatStudyPayload(
  parsed,
  locale = DEFAULT_UI_LOCALE,
  kind = "word",
  sourceText = "",
) {
  if (!parsed || typeof parsed !== "object") return null;
  const labels = getStudySectionLabels(locale);
  const sections = [];
  const senses = Array.isArray(parsed.senses)
    ? parsed.senses.filter(
        (item) => typeof item === "string" && item.trim().length > 0,
      )
    : [];
  if (senses.length > 0) {
    sections.push({
      key: "senses",
      label: labels.senses,
      text: senses.join("\n"),
    });
  }
  if (parsed.structure) {
    sections.push({
      key: "structure",
      label: labels.structure,
      text: parsed.structure,
    });
  }
  if (Array.isArray(parsed.expressions) && parsed.expressions.length > 0) {
    sections.push({
      key: "expressions",
      label: labels.expressions,
      text: parsed.expressions.join("\n"),
    });
  }
  if (parsed.parts) {
    sections.push({ key: "parts", label: labels.parts, text: parsed.parts });
  }
  if (parsed.nuance) {
    sections.push({
      key: "nuance",
      label: labels.nuance,
      text: parsed.nuance,
    });
  }
  if (Array.isArray(parsed.collocations) && parsed.collocations.length > 0) {
    sections.push({
      key: "collocations",
      label: labels.collocations,
      text: parsed.collocations.join(" · "),
    });
  }
  const examples = [];
  if (Array.isArray(parsed.examples)) {
    for (const item of parsed.examples) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const s = typeof item.s === "string" ? item.s.trim() : "";
      const t = typeof item.t === "string" ? item.t.trim() : "";
      if (!s) continue;
      examples.push({
        s,
        t: t && t.toLowerCase() !== s.toLowerCase() ? t : "",
      });
      if (examples.length >= 2) break;
    }
  }
  if (examples.length === 0 && typeof parsed.example === "string") {
    const s = parsed.example.trim();
    const t = typeof parsed.exampleT === "string" ? parsed.exampleT.trim() : "";
    if (s) {
      examples.push({
        s,
        t: t && t.toLowerCase() !== s.toLowerCase() ? t : "",
      });
    }
  }
  if (examples.length > 0) {
    sections.push({
      key: "example",
      label: labels.example,
      text: examples
        .map((item) => (item.t ? `${item.s}\n${item.t}` : item.s))
        .join("\n\n"),
    });
  }
  if (Array.isArray(parsed.related) && parsed.related.length > 0) {
    sections.push({
      key: "related",
      label: labels.related,
      text: parsed.related.join(" · "),
    });
  }
  const cleanSrc = typeof sourceText === "string" ? sourceText.trim() : "";
  const rawLemma = typeof parsed.lemma === "string" ? parsed.lemma.trim() : "";
  const lemma =
    rawLemma && (!cleanSrc || rawLemma.toLowerCase() !== cleanSrc.toLowerCase())
      ? rawLemma
      : "";
  const pos =
    parsed.pos && lemma
      ? `${parsed.pos} → ${lemma}`
      : parsed.pos || (lemma ? `→ ${lemma}` : "");
  if (!parsed.p && !pos && sections.length === 0) {
    return null;
  }
  return {
    ...(kind === "sentence" ? { hideTerm: true } : {}),
    ...(parsed.p ? { phonetic: parsed.p } : {}),
    ...(pos ? { pos } : {}),
    sections,
  };
}

function parseCachedStudyEntry(raw) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      typeof parsed.t === "string" &&
      parsed.t.trim()
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function createStudyOrchestrator({
  translator,
  cache,
  persistentCache,
  semaphore,
  onUsage,
}) {
  const studyInFlight = new Map();

  async function testConnection({
    aiConfig,
    targetLang,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;

    const acquired = await semaphore.acquire();
    if (!acquired) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    let result;
    try {
      result = await translator.translateItems({
        aiConfig: validatedAiConfig,
        targetLang: langCheck.targetLang,
        items: [{ id: 0, t: "Hello, world!" }],
        timeoutMs,
        locale,
      });
    } finally {
      semaphore.release();
    }

    if (!result?.ok) {
      return {
        ok: false,
        code: result?.code || "UPSTREAM_ERROR",
        error: result?.error || formatErrorMessage(locale, "testFailed"),
      };
    }

    const sample =
      result.items?.find((row) => row.id === 0)?.t ??
      result.items?.[0]?.t ??
      "";
    if (!sample.trim()) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "testEmptySample"),
      };
    }

    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      sample: sample.trim(),
      provider: validatedAiConfig.provider,
      model: validatedAiConfig.model,
      thinkingLevel: result.thinkingLevel || "off",
      api: result.api || "",
    };
  }

  async function translateStudy({
    aiConfig,
    targetLang,
    text,
    context,
    origin = "",
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;
    const validatedLang = langCheck.targetLang;

    const cleanText = typeof text === "string" ? text.trim() : "";
    if (!cleanText || cleanText.length > MAX_STUDY_SELECTION_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: `Study selection text must be between 1 and ${MAX_STUDY_SELECTION_CHARS} characters`,
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const cleanContext = normalizeStudyContext(context, cleanText);
    const kind = classifyStudyKind(cleanText);
    const key = buildStudyCacheKey(
      validatedAiConfig,
      validatedLang,
      cleanText,
      cleanContext,
      origin,
    );
    const makeSuccess = (parsed, { cacheHit, thinkingLevel = "off" }) => ({
      ok: true,
      translation: parsed.t,
      study: formatStudyPayload(parsed, locale, kind, cleanText),
      meta: {
        provider: validatedAiConfig.provider,
        model: validatedAiConfig.model,
        thinkingPolicy: "lowest-forced",
        thinkingLevel,
        cacheHit,
        durationMs: Date.now() - startedAt,
      },
    });

    const memHit = parseCachedStudyEntry(cache.get(key));
    if (memHit) {
      return makeSuccess(memHit, { cacheHit: true });
    }

    if (persistentCache) {
      try {
        const persisted = await persistentCache.getMany([key]);
        const rawPersisted = persisted?.get?.(key);
        const persistedHit = parseCachedStudyEntry(rawPersisted);
        if (persistedHit) {
          cache.set(key, rawPersisted);
          return makeSuccess(persistedHit, { cacheHit: true });
        }
      } catch {
        // Ignore persistent cache lookup failures.
      }
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    let entry = studyInFlight.get(key);
    if (!entry || entry.aborted || entry.settled) {
      const controller = new AbortController();
      entry = {
        key,
        controller,
        deferred: createDeferred(),
        waiters: 0,
        settled: false,
        aborted: false,
      };
      studyInFlight.set(key, entry);

      const secrets = validatedAiConfig.apiKey
        ? [validatedAiConfig.apiKey]
        : [];
      const currentEntry = entry;
      void (async () => {
        let settled;
        try {
          const acquired = await semaphore.acquire(controller.signal);
          if (!acquired) {
            settled = {
              ok: false,
              code: "ABORTED",
              error: formatErrorMessage(locale, "aborted"),
            };
          } else {
            try {
              if (controller.signal.aborted) {
                settled = {
                  ok: false,
                  code: "ABORTED",
                  error: formatErrorMessage(locale, "aborted"),
                };
              } else if (typeof translator.translateStudy === "function") {
                settled = await translator.translateStudy({
                  aiConfig: validatedAiConfig,
                  targetLang: validatedLang,
                  text: cleanText,
                  context: cleanContext,
                  kind,
                  timeoutMs,
                  locale,
                  signal: controller.signal,
                });
              } else {
                const fallback = await translator.translateItems({
                  aiConfig: validatedAiConfig,
                  targetLang: validatedLang,
                  items: [{ id: 0, t: cleanText }],
                  timeoutMs,
                  locale,
                  signal: controller.signal,
                });
                if (!fallback?.ok) {
                  settled = fallback;
                } else {
                  const translatedText =
                    fallback.items?.find((row) => row.id === 0)?.t ??
                    fallback.items?.[0]?.t ??
                    "";
                  if (!translatedText.trim()) {
                    settled = {
                      ok: false,
                      code: "UPSTREAM_ERROR",
                      error: formatErrorMessage(locale, "emptyResponse"),
                    };
                  } else {
                    settled = {
                      ok: true,
                      thinkingLevel: fallback.thinkingLevel || "off",
                      usage: fallback.usage ?? null,
                      study: {
                        t: translatedText.trim(),
                        p: "",
                        pos: "",
                        lemma: "",
                        structure: "",
                        expressions: [],
                        parts: "",
                        nuance: "",
                        collocations: [],
                        example: "",
                        exampleT: "",
                        related: [],
                      },
                    };
                  }
                }
              }
            } catch (err) {
              settled = {
                ok: false,
                code: "UPSTREAM_ERROR",
                error:
                  err instanceof Error
                    ? redactErrorText(err.message, secrets)
                    : formatErrorMessage(locale, "translateFailed"),
              };
            } finally {
              semaphore.release();
            }
          }

          if (settled?.ok && settled.study) {
            if (onUsage) {
              try {
                onUsage(settled.usage ?? null);
              } catch {
                // Ignore usage recording failures.
              }
            }
            const serialized = JSON.stringify(settled.study);
            cache.set(key, serialized);
            if (persistentCache) {
              void Promise.resolve(
                persistentCache.setMany([{ key, value: serialized }]),
              ).catch(() => {});
            }
          }
        } finally {
          currentEntry.settled = true;
          if (studyInFlight.get(key) === currentEntry) {
            studyInFlight.delete(key);
          }
          currentEntry.deferred.resolve(settled);
        }
      })();
    }

    const isOwner = entry.waiters === 0;
    entry.waiters += 1;
    let released = false;
    const releaseWaiter = () => {
      if (released) return;
      released = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0 && !entry.settled && !entry.aborted) {
        entry.aborted = true;
        if (studyInFlight.get(key) === entry) {
          studyInFlight.delete(key);
        }
        entry.controller.abort();
      }
    };

    const settled = await new Promise((resolve) => {
      let done = false;
      const onAbort = () => {
        if (done) return;
        done = true;
        releaseWaiter();
        resolve({
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        });
      };
      signal?.addEventListener?.("abort", onAbort, { once: true });
      entry.deferred.promise.then((res) => {
        if (done) return;
        done = true;
        signal?.removeEventListener?.("abort", onAbort);
        releaseWaiter();
        resolve(res);
      });
    });

    if (!settled?.ok || !settled.study) {
      return {
        ok: false,
        code: settled?.code || "UPSTREAM_ERROR",
        error: settled?.error || formatErrorMessage(locale, "translateFailed"),
      };
    }

    return makeSuccess(settled.study, {
      cacheHit: !isOwner,
      thinkingLevel: settled.thinkingLevel || "off",
    });
  }

  async function translateStudyFollowUp({
    aiConfig,
    targetLang,
    text,
    context,
    translation,
    study,
    history,
    question,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal,
    onProgress,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;
    const validatedLang = langCheck.targetLang;

    const cleanText = typeof text === "string" ? text.trim() : "";
    if (!cleanText || cleanText.length > MAX_STUDY_SELECTION_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: `Study selection text must be between 1 and ${MAX_STUDY_SELECTION_CHARS} characters`,
      };
    }
    const cleanQuestion =
      typeof question === "string"
        ? question.trim().slice(0, MAX_STUDY_FOLLOWUP_QUESTION_CHARS)
        : "";
    if (!cleanQuestion) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "followUpQuestionRequired"),
      };
    }
    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    if (typeof translator.translateStudyFollowUp !== "function") {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "translateFailed"),
      };
    }

    const cleanContext = normalizeStudyContext(context, cleanText);
    const cleanHistory = normalizeStudyFollowUpHistory(history);
    const cleanTranslation =
      typeof translation === "string" ? translation.trim().slice(0, 2000) : "";
    const cleanStudy =
      study && typeof study === "object" && !Array.isArray(study)
        ? study
        : null;
    const secrets = validatedAiConfig.apiKey ? [validatedAiConfig.apiKey] : [];
    const acquired = await semaphore.acquire(signal);
    if (!acquired) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    let settled;
    try {
      settled = await translator.translateStudyFollowUp({
        aiConfig: validatedAiConfig,
        targetLang: validatedLang,
        text: cleanText,
        context: cleanContext,
        translation: cleanTranslation,
        study: cleanStudy,
        history: cleanHistory,
        question: cleanQuestion,
        timeoutMs,
        locale,
        signal,
        onProgress,
      });
    } catch (err) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? redactErrorText(err.message, secrets, [cleanText, cleanQuestion])
            : formatErrorMessage(locale, "translateFailed"),
      };
    } finally {
      semaphore.release();
    }
    if (!settled?.ok) {
      return {
        ok: false,
        code: settled?.code || "UPSTREAM_ERROR",
        error: settled?.error || formatErrorMessage(locale, "translateFailed"),
      };
    }
    const answer =
      typeof settled.answer === "string" ? settled.answer.trim() : "";
    if (!answer) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "emptyResponse"),
      };
    }
    if (onUsage) {
      try {
        onUsage(settled.usage ?? null);
      } catch {}
    }
    return {
      ok: true,
      answer,
      ...(settled.webSearch && typeof settled.webSearch === "object"
        ? { webSearch: settled.webSearch }
        : {}),
      meta: {
        provider: validatedAiConfig.provider,
        model: validatedAiConfig.model,
        thinkingPolicy: "lowest-forced",
        thinkingLevel: settled.thinkingLevel || "off",
        cacheHit: false,
        durationMs: Date.now() - startedAt,
      },
    };
  }

  return {
    testConnection,
    translateStudy,
    translateStudyFollowUp,
  };
}
