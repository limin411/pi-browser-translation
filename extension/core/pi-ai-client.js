import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { googleGenerativeAIApi } from "@earendil-works/pi-ai/api/google-generative-ai.lazy";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import {
  clampThinkingLevel,
  createModels,
  createProvider,
} from "@earendil-works/pi-ai/models";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { combineAbortSignals } from "./http-utils.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  buildStudyFollowUpSystemPrompt,
  buildStudySystemPrompt,
  buildSystemPrompt,
  CUSTOM_PROVIDERS,
  CUSTOM_THINKING_MODES,
  classifyStudyKind,
  createIncrementalTranslationParser,
  DEFAULT_TIMEOUT_MS,
  formatSegmentsUserMessage,
  formatStudyFollowUpUserMessage,
  formatStudyUserMessage,
  MAX_STREAM_BUFFER_CHARS,
  MAX_STUDY_FOLLOWUP_QUESTION_CHARS,
  normalizeCustomThinkingMode,
  normalizeStudyContext,
  normalizeStudyFollowUpHistory,
  parseStudyFollowUpAnswer,
  parseStudyResult,
  parseTranslationArray,
  redactErrorText,
} from "./protocol.js";
import { isUnsupportedBrowserProvider } from "./provider-catalog-source.js";
import { getProviderMeta } from "./provider-lookup.js";
import {
  createWebSearchService,
  formatWebSearchToolResult,
  MAX_WEB_SEARCH_RESULTS,
  normalizeWebSearchQuery,
  WEB_SEARCH_TOOL,
  WEB_SEARCH_TOOL_NAME,
} from "./web-search.js";

const AUTH_ERROR_PATTERN =
  /no api key|invalid api key|incorrect api key|unauthorized|authentication|invalid x-api-key|permission denied|provider is not configured|(?:http|status|code|error)[\s:=]*40[13]\b|(?:^|[\s:(])40[13](?:\s+(?:unauthorized|forbidden)\b|\s|$)/i;
const MODEL_UNAVAILABLE_PATTERN =
  /model[\s\S]*not found|unknown model|unsupported model|model[\s\S]*unavailable|does not exist|not_found_error|(?:http|status|code|error)[\s:=]*404\b|(?:^|[\s:(])404(?:\s+(?:not found|model)\b|\s|$)/i;
const RATE_LIMIT_PATTERN =
  /rate.?limit|too many requests|quota exceeded|insufficient.?quota|(?:http|status|code|error)[\s:=]*429\b|(?:^|[\s:(])429(?:\s+(?:too many|rate)\b|\s|$)/i;
const TIMEOUT_PATTERN = /timeout|timed out/i;
const CLOUDFLARE_ACCOUNT_ID_RE = /\/accounts\/([^/?#]+)/i;

function makeCustomProvider(id, name, api) {
  return createProvider({
    id,
    name,
    auth: {
      apiKey: {
        name: `${name} API key`,
        resolve: async ({ credential, signal }) => {
          signal?.throwIfAborted?.();
          return {
            auth: { apiKey: credential?.key || "not-needed" },
            source: "config",
          };
        },
      },
    },
    models: [],
    api,
  });
}

function applyCustomThinkingMode(model, rawMode) {
  const mode = normalizeCustomThinkingMode(rawMode);
  if (mode === CUSTOM_THINKING_MODES.AUTO) {
    return model;
  }

  switch (mode) {
    case CUSTOM_THINKING_MODES.DISABLED_DEEPSEEK:
      return {
        ...model,
        reasoning: true,
        compat: { ...(model.compat || {}), thinkingFormat: "deepseek" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_ZAI:
      return {
        ...model,
        reasoning: true,
        compat: { ...(model.compat || {}), thinkingFormat: "zai" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_QWEN:
      return {
        ...model,
        reasoning: true,
        compat: { ...(model.compat || {}), thinkingFormat: "qwen" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_QWEN_CHAT_TEMPLATE:
      return {
        ...model,
        reasoning: true,
        compat: {
          ...(model.compat || {}),
          thinkingFormat: "qwen-chat-template",
        },
      };
    case CUSTOM_THINKING_MODES.DISABLED_OPENAI:
      return {
        ...model,
        reasoning: true,
        compat: {
          ...(model.compat || {}),
          thinkingFormat: "openai",
          supportsReasoningEffort: true,
        },
        thinkingLevelMap: { off: "none" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_OPENROUTER:
      return {
        ...model,
        reasoning: true,
        compat: { ...(model.compat || {}), thinkingFormat: "openrouter" },
        thinkingLevelMap: { off: "none" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_ANTHROPIC:
      return {
        ...model,
        reasoning: true,
        thinkingLevelMap: { off: "off" },
      };
    case CUSTOM_THINKING_MODES.DISABLED_GOOGLE:
      return {
        ...model,
        reasoning: true,
      };
    default:
      return model;
  }
}

export function createBrowserModels(extraProviders = []) {
  const models = createModels();
  const officialBuiltins = builtinProviders().filter(
    (provider) =>
      provider &&
      !isUnsupportedBrowserProvider(provider.id) &&
      Boolean(provider.auth?.apiKey) &&
      provider.getModels().length > 0,
  );
  const customBuiltins = [
    makeCustomProvider(
      CUSTOM_PROVIDERS.OPENAI,
      "Custom OpenAI-Compatible",
      openAICompletionsApi(),
    ),
    makeCustomProvider(
      CUSTOM_PROVIDERS.ANTHROPIC,
      "Custom Anthropic-Compatible",
      anthropicMessagesApi(),
    ),
    makeCustomProvider(
      CUSTOM_PROVIDERS.GOOGLE,
      "Custom Google-Compatible",
      googleGenerativeAIApi(),
    ),
  ];

  for (const provider of [...officialBuiltins, ...customBuiltins]) {
    models.setProvider(provider);
  }
  for (const extra of extraProviders) {
    if (extra) models.setProvider(extra);
  }
  return models;
}

export function resolveModelForConfig(models, aiConfig) {
  const providerId = aiConfig.provider;
  const modelId = aiConfig.model;
  const provider = models.getProvider(providerId);
  if (!provider) {
    return null;
  }

  const catalogEntry = getProviderMeta(providerId);
  const builtIn = models.getModel(providerId, modelId);
  if (builtIn) {
    if (aiConfig.baseUrl) {
      return {
        ...builtIn,
        baseUrl: aiConfig.baseUrl,
      };
    }
    return builtIn;
  }

  const fallbackApi =
    catalogEntry?.defaultApi ||
    provider.getModels?.()?.[0]?.api ||
    "openai-completions";
  const fallbackBaseUrl =
    aiConfig.baseUrl || catalogEntry?.defaultBaseUrl || provider.baseUrl || "";

  if (
    !fallbackBaseUrl &&
    fallbackApi !== "google-vertex" &&
    !providerId.startsWith("faux")
  ) {
    return null;
  }

  const baseModel = {
    id: modelId,
    name: modelId,
    api: fallbackApi,
    provider: providerId,
    baseUrl: fallbackBaseUrl,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 16_384,
  };

  return applyCustomThinkingMode(baseModel, aiConfig.customThinkingMode);
}

export function classifyUpstreamError(
  rawMessage,
  aiConfig,
  sourceTexts = [],
  timedOut = false,
  locale = DEFAULT_UI_LOCALE,
) {
  const raw = String(rawMessage ?? "");
  const secrets = aiConfig?.apiKey ? [aiConfig.apiKey] : [];
  // Match classification regexes AFTER redacting echoed sourceTexts so webpage
  // prose containing "403", "404", or "unauthorized" never trips the circuit breaker.
  const detail = redactErrorText(raw, secrets, sourceTexts);
  const label = `${aiConfig?.provider || "unknown"}/${aiConfig?.model || "unknown"}`;

  if (timedOut || TIMEOUT_PATTERN.test(detail)) {
    return {
      ok: false,
      code: "TIMEOUT",
      error: formatErrorMessage(locale, "timeout"),
    };
  }
  if (AUTH_ERROR_PATTERN.test(detail)) {
    return {
      ok: false,
      code: "AUTH_ERROR",
      error: formatErrorMessage(locale, "authError", { label, detail }),
    };
  }
  if (MODEL_UNAVAILABLE_PATTERN.test(detail)) {
    return {
      ok: false,
      code: "MODEL_UNAVAILABLE",
      error: formatErrorMessage(locale, "modelUnavailable", { label, detail }),
    };
  }
  if (RATE_LIMIT_PATTERN.test(detail)) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: formatErrorMessage(locale, "rateLimited", { label, detail }),
    };
  }
  return {
    ok: false,
    code: "UPSTREAM_ERROR",
    error:
      detail || formatErrorMessage(locale, "upstreamCallFailed", { label }),
  };
}

function normalizeResponseUsage(rawUsage) {
  if (!rawUsage || typeof rawUsage !== "object") return null;
  const toNum = (v) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  const input = toNum(rawUsage.input);
  const output = toNum(rawUsage.output);
  const cacheRead = toNum(rawUsage.cacheRead);
  const cacheWrite = toNum(rawUsage.cacheWrite);
  const totalTokens =
    toNum(rawUsage.totalTokens) || input + output + cacheRead + cacheWrite;
  if (
    input === 0 &&
    output === 0 &&
    cacheRead === 0 &&
    cacheWrite === 0 &&
    totalTokens === 0
  ) {
    return null;
  }
  return { input, output, cacheRead, cacheWrite, totalTokens };
}

function extractTextFromAssistantMessage(message) {
  if (!message || !Array.isArray(message.content)) return "";
  return message.content
    .filter(
      (block) =>
        block && block.type === "text" && typeof block.text === "string",
    )
    .map((block) => block.text)
    .join("\n");
}

function extractToolCalls(message) {
  if (!message || !Array.isArray(message.content)) return [];
  return message.content.filter(
    (block) =>
      block &&
      block.type === "toolCall" &&
      typeof block.name === "string" &&
      typeof block.id === "string",
  );
}

function mergeResponseUsage(total, rawUsage) {
  const normalized = normalizeResponseUsage(rawUsage);
  if (!normalized) return total;
  if (!total) return { ...normalized };
  return {
    input: total.input + normalized.input,
    output: total.output + normalized.output,
    cacheRead: total.cacheRead + normalized.cacheRead,
    cacheWrite: total.cacheWrite + normalized.cacheWrite,
    totalTokens: total.totalTokens + normalized.totalTokens,
  };
}

export function createPiAiTranslator(options = {}) {
  const models = options.models ?? createBrowserModels(options.extraProviders);
  const webSearch = options.webSearch ?? createWebSearchService();
  const defaultTimeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs >= 100
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  function prepareCall(aiConfig) {
    const model = resolveModelForConfig(models, aiConfig);
    if (!model) return null;
    const customMode = normalizeCustomThinkingMode(aiConfig.customThinkingMode);
    const isCustomDisabled =
      customMode !== CUSTOM_THINKING_MODES.AUTO &&
      !models.getModel(aiConfig.provider, aiConfig.model);
    let lowestThinking = "off";
    if (model.reasoning && !isCustomDisabled) {
      try {
        lowestThinking = clampThinkingLevel(model, "off");
      } catch {
        lowestThinking = "off";
      }
    }
    return { model, isCustomDisabled, lowestThinking };
  }

  async function executeCompletion({
    aiConfig,
    prepared,
    context,
    sourceTexts,
    timeoutMs,
    locale,
    externalSignal,
    onDelta,
  }) {
    const { model, isCustomDisabled, lowestThinking } = prepared;
    const { signal, timeoutSignal, cleanup } = combineAbortSignals(
      timeoutMs,
      externalSignal,
    );
    try {
      if (externalSignal?.aborted && !timeoutSignal.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }

      const requestOptions = {
        apiKey: aiConfig.apiKey || "not-needed",
        signal,
      };
      if (aiConfig.provider === "cloudflare-workers-ai") {
        const accountMatch = CLOUDFLARE_ACCOUNT_ID_RE.exec(
          String(aiConfig.baseUrl || ""),
        );
        requestOptions.env = {
          CLOUDFLARE_ACCOUNT_ID: accountMatch?.[1] || "custom",
        };
      }
      if (model.reasoning && !isCustomDisabled && lowestThinking !== "off") {
        requestOptions.reasoning = lowestThinking;
      }

      let response;
      let rawStreamText = "";
      try {
        if (typeof models.streamSimple === "function") {
          const eventStream = models.streamSimple(
            model,
            context,
            requestOptions,
          );
          for await (const event of eventStream) {
            if (!event) continue;
            if (
              event.type === "text_delta" &&
              typeof event.delta === "string"
            ) {
              rawStreamText += event.delta;
              if (rawStreamText.length > MAX_STREAM_BUFFER_CHARS) {
                return {
                  ok: false,
                  code: "UPSTREAM_ERROR",
                  error: formatErrorMessage(locale, "upstreamCallFailed", {
                    label: `${aiConfig.provider}/${aiConfig.model}`,
                  }),
                };
              }
              onDelta?.(event.delta);
            } else if (event.type === "done" && event.message) {
              response = event.message;
            } else if (event.type === "error" && event.error) {
              response = event.error;
            }
          }
          if (!response && typeof eventStream.result === "function") {
            response = await eventStream.result();
          }
        } else {
          response = await models.completeSimple(
            model,
            context,
            requestOptions,
          );
        }
      } catch (err) {
        if (externalSignal?.aborted && !timeoutSignal.aborted) {
          return {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        }
        return classifyUpstreamError(
          err instanceof Error ? err.message : String(err),
          aiConfig,
          sourceTexts,
          timeoutSignal.aborted,
          locale,
        );
      }

      if (timeoutSignal.aborted) {
        return classifyUpstreamError(
          "Request timed out",
          aiConfig,
          sourceTexts,
          true,
          locale,
        );
      }

      if (externalSignal?.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }

      if (!response) {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "emptyResponse"),
        };
      }

      if (
        response.stopReason === "error" ||
        response.stopReason === "aborted"
      ) {
        if (
          response.stopReason === "aborted" &&
          externalSignal?.aborted &&
          !timeoutSignal.aborted
        ) {
          return {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        }
        return classifyUpstreamError(
          response.errorMessage || `stopReason=${response.stopReason}`,
          aiConfig,
          sourceTexts,
          response.stopReason === "aborted" && timeoutSignal.aborted,
          locale,
        );
      }

      return { ok: true, response, rawStreamText };
    } finally {
      cleanup();
    }
  }

  async function translateItems({
    aiConfig,
    targetLang,
    items,
    timeoutMs = defaultTimeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal: externalSignal,
    onItem,
  }) {
    const prepared = prepareCall(aiConfig);
    if (!prepared) {
      return {
        ok: false,
        code: "MODEL_UNAVAILABLE",
        error: formatErrorMessage(locale, "modelUnresolved", {
          label: `${aiConfig.provider}/${aiConfig.model}`,
        }),
      };
    }
    const { model, lowestThinking } = prepared;

    const context = {
      systemPrompt: buildSystemPrompt(targetLang),
      messages: [
        {
          role: "user",
          content: formatSegmentsUserMessage(items),
          timestamp: Date.now(),
        },
      ],
    };

    const sourceTexts = items.map((item) => item.t);
    const emittedIds = new Set();
    const emittedItems = [];
    const emit = (row) => {
      if (!row || emittedIds.has(row.id)) return;
      emittedIds.add(row.id);
      emittedItems.push(row);
      if (typeof onItem === "function") {
        onItem(row);
      }
    };
    const parser = createIncrementalTranslationParser(emit);

    const exec = await executeCompletion({
      aiConfig,
      prepared,
      context,
      sourceTexts,
      timeoutMs,
      locale,
      externalSignal,
      onDelta: (delta) => parser.push(delta),
    });
    if (!exec.ok) return exec;
    const { response, rawStreamText } = exec;

    let parsed = emittedItems;
    if (parsed.length === 0) {
      const rawText =
        rawStreamText || extractTextFromAssistantMessage(response);
      try {
        parsed = parseTranslationArray(rawText);
      } catch {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "invalidJsonOutput"),
        };
      }
      for (const row of parsed) {
        if (typeof onItem === "function" && !emittedIds.has(row.id)) {
          emittedIds.add(row.id);
          onItem(row);
        }
      }
    } else {
      // Catch any tail objects if the provider emitted text in final message without text_delta.
      const finalText = extractTextFromAssistantMessage(response);
      if (finalText && finalText.length > rawStreamText.length) {
        try {
          for (const row of parseTranslationArray(finalText)) {
            emit(row);
          }
        } catch {
          // Keep already-parsed streamed items.
        }
      }
    }

    return {
      ok: true,
      items: parsed,
      thinkingLevel: lowestThinking,
      api: model.api,
      usage: normalizeResponseUsage(response.usage),
    };
  }

  async function translateStudy({
    aiConfig,
    targetLang,
    text,
    context: studyContext,
    kind,
    timeoutMs = defaultTimeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal: externalSignal,
  }) {
    const prepared = prepareCall(aiConfig);
    if (!prepared) {
      return {
        ok: false,
        code: "MODEL_UNAVAILABLE",
        error: formatErrorMessage(locale, "modelUnresolved", {
          label: `${aiConfig.provider}/${aiConfig.model}`,
        }),
      };
    }
    const { model, lowestThinking } = prepared;
    const studyKind =
      kind === "sentence" || kind === "word" ? kind : classifyStudyKind(text);
    const cleanContext = normalizeStudyContext(studyContext, text);
    const context = {
      systemPrompt: buildStudySystemPrompt(
        targetLang,
        studyKind,
        Boolean(cleanContext),
      ),
      messages: [
        {
          role: "user",
          content: formatStudyUserMessage(text, cleanContext),
          timestamp: Date.now(),
        },
      ],
    };

    const exec = await executeCompletion({
      aiConfig,
      prepared,
      context,
      sourceTexts: cleanContext ? [text, cleanContext] : [text],
      timeoutMs,
      locale,
      externalSignal,
    });
    if (!exec.ok) return exec;
    const { response, rawStreamText } = exec;

    const rawText = rawStreamText || extractTextFromAssistantMessage(response);
    let parsed;
    try {
      parsed = parseStudyResult(rawText);
    } catch {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "invalidStudyJsonOutput"),
      };
    }

    return {
      ok: true,
      study: parsed,
      thinkingLevel: lowestThinking,
      api: model.api,
      usage: normalizeResponseUsage(response.usage),
    };
  }

  async function translateStudyFollowUp({
    aiConfig,
    targetLang,
    text,
    context: studyContext,
    translation,
    study,
    history,
    question,
    timeoutMs = defaultTimeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal: externalSignal,
    onProgress,
  }) {
    const prepared = prepareCall(aiConfig);
    if (!prepared) {
      return {
        ok: false,
        code: "MODEL_UNAVAILABLE",
        error: formatErrorMessage(locale, "modelUnresolved", {
          label: `${aiConfig.provider}/${aiConfig.model}`,
        }),
      };
    }
    const cleanText = typeof text === "string" ? text.trim() : "";
    const cleanQuestion =
      typeof question === "string"
        ? question.trim().slice(0, MAX_STUDY_FOLLOWUP_QUESTION_CHARS)
        : "";
    if (!cleanText || !cleanQuestion) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "followUpQuestionRequired"),
      };
    }
    const { model, lowestThinking } = prepared;
    const cleanContext = normalizeStudyContext(studyContext, cleanText);
    const cleanHistory = normalizeStudyFollowUpHistory(history);
    const sourceTexts = cleanContext
      ? [cleanText, cleanContext, cleanQuestion]
      : [cleanText, cleanQuestion];
    const context = {
      systemPrompt: buildStudyFollowUpSystemPrompt(targetLang),
      tools: [WEB_SEARCH_TOOL],
      messages: [
        {
          role: "user",
          content: formatStudyFollowUpUserMessage({
            text: cleanText,
            context: cleanContext,
            translation,
            study,
            history: cleanHistory,
            question: cleanQuestion,
          }),
          timestamp: Date.now(),
        },
      ],
    };
    const deadline = Date.now() + timeoutMs;
    const maxRounds = 2;
    const maxSearches = 3;
    let searchCount = 0;
    let usage = null;
    let finalExec = null;
    const searches = [];
    const sources = [];
    const seenSourceUrls = new Set();
    const notifyProgress = (event) => {
      try {
        onProgress?.(event);
      } catch {
        // Progress UI failures must never break the follow-up request.
      }
    };
    for (let round = 0; round <= maxRounds; round += 1) {
      notifyProgress({ phase: round === 0 ? "thinking" : "answering" });
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return {
          ok: false,
          code: "TIMEOUT",
          error: formatErrorMessage(locale, "timeout"),
        };
      }
      const allowTools = round < maxRounds;
      const roundContext = allowTools
        ? context
        : { systemPrompt: context.systemPrompt, messages: context.messages };
      const exec = await executeCompletion({
        aiConfig,
        prepared,
        context: roundContext,
        sourceTexts,
        timeoutMs: remaining,
        locale,
        externalSignal,
      });
      if (!exec.ok) return exec;
      usage = mergeResponseUsage(usage, exec.response.usage);
      const toolCalls = allowTools ? extractToolCalls(exec.response) : [];
      if (toolCalls.length === 0) {
        finalExec = exec;
        break;
      }
      context.messages.push(exec.response);
      for (const call of toolCalls) {
        if (searchCount >= maxSearches) {
          context.messages.push({
            role: "toolResult",
            toolCallId: call.id,
            toolName: call.name,
            content: [{ type: "text", text: "Web search limit reached." }],
            isError: true,
            timestamp: Date.now(),
          });
          continue;
        }
        if (call.name !== WEB_SEARCH_TOOL_NAME) {
          context.messages.push({
            role: "toolResult",
            toolCallId: call.id,
            toolName: call.name,
            content: [{ type: "text", text: "Unknown tool." }],
            isError: true,
            timestamp: Date.now(),
          });
          continue;
        }
        const query = normalizeWebSearchQuery(
          call.arguments &&
            typeof call.arguments === "object" &&
            !Array.isArray(call.arguments)
            ? call.arguments.query
            : "",
        );
        if (!query) {
          context.messages.push({
            role: "toolResult",
            toolCallId: call.id,
            toolName: call.name,
            content: [{ type: "text", text: "Missing search query." }],
            isError: true,
            timestamp: Date.now(),
          });
          continue;
        }
        searchCount += 1;
        notifyProgress({ phase: "searching", query });
        const searchResult = await webSearch.search({
          query,
          locale,
          signal: externalSignal,
          timeoutMs: Math.max(100, deadline - Date.now()),
        });
        if (!searchResult?.ok) {
          if (searchResult?.code === "ABORTED" || externalSignal?.aborted) {
            return {
              ok: false,
              code: "ABORTED",
              error: formatErrorMessage(locale, "aborted"),
            };
          }
          return {
            ok: false,
            code: searchResult?.code || "WEB_SEARCH_FAILED",
            error:
              searchResult?.error ||
              formatErrorMessage(locale, "webSearchFailed"),
          };
        }
        const resultRows = Array.isArray(searchResult.results)
          ? searchResult.results.slice(0, MAX_WEB_SEARCH_RESULTS)
          : [];
        searches.push({
          query,
          resultCount: resultRows.length,
          results: resultRows,
        });
        for (const row of resultRows) {
          if (row?.url && !seenSourceUrls.has(row.url)) {
            seenSourceUrls.add(row.url);
            sources.push(row);
          }
        }
        context.messages.push({
          role: "toolResult",
          toolCallId: call.id,
          toolName: call.name,
          content: [
            {
              type: "text",
              text: formatWebSearchToolResult(resultRows),
            },
          ],
          isError: false,
          timestamp: Date.now(),
        });
      }
    }
    if (!finalExec) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "emptyResponse"),
      };
    }
    const rawText =
      finalExec.rawStreamText ||
      extractTextFromAssistantMessage(finalExec.response);
    const answer = parseStudyFollowUpAnswer(rawText);
    if (!answer) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "emptyResponse"),
      };
    }
    return {
      ok: true,
      answer,
      ...(searches.length ? { webSearch: { searches, sources } } : {}),
      thinkingLevel: lowestThinking,
      api: model.api,
      usage,
    };
  }

  return {
    models,
    translateItems,
    translateStudy,
    translateStudyFollowUp,
  };
}
