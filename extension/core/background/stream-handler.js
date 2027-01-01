import { DEFAULT_UI_LOCALE, formatErrorMessage } from "../i18n-errors.js";
import {
  MESSAGE_TYPES,
  PORT_NAMES,
  redactErrorText,
  STREAM_EVENT_TYPES,
} from "../protocol.js";
import {
  collectSecrets,
  extractSenderOrigin,
  isNetworkException,
  isNetworkFailureCode,
} from "./sender-security.js";

export function attachStreamHandler({
  adapter,
  configAndMenus,
  getTranslatorService,
}) {
  if (typeof adapter.messaging.onConnect !== "function") return null;

  return adapter.messaging.onConnect((port) => {
    if (!port || port.name !== PORT_NAMES.TRANSLATE_STREAM) return;
    let disconnected = false;
    const activeControllers = new Map();
    const portOrigin = extractSenderOrigin(port.sender);
    let offPortMessage = null;
    let offPortDisconnect = null;

    const teardownPort = () => {
      if (disconnected) return;
      disconnected = true;
      for (const controller of activeControllers.values()) {
        try {
          controller.abort();
        } catch {
          // Ignore abort errors.
        }
      }
      activeControllers.clear();
      try {
        offPortMessage?.();
      } catch {
        // Ignore cleanup failures.
      }
      try {
        offPortDisconnect?.();
      } catch {
        // Ignore cleanup failures.
      }
    };

    const safePost = (payload) => {
      if (disconnected) return;
      try {
        port.postMessage(payload);
      } catch {
        teardownPort();
      }
    };

    offPortDisconnect = port.onDisconnect?.(teardownPort);

    offPortMessage = port.onMessage?.(async (message) => {
      if (disconnected || !message) return;
      const requestId = message.requestId;
      if (requestId === undefined || requestId === null) return;

      // Abort any superseded controller sharing the same requestId.
      const previous = activeControllers.get(requestId);
      if (previous) {
        try {
          previous.abort();
        } catch {
          // Ignore abort error.
        }
      }
      const controller = new AbortController();
      activeControllers.set(requestId, controller);

      let resolvedLocale = DEFAULT_UI_LOCALE;
      let knownSecrets = collectSecrets(
        configAndMenus.getCachedRawConfig(),
        message,
      );
      try {
        const ctx = await configAndMenus.resolveValidatedTranslateContext();
        if (disconnected || controller.signal.aborted) return;
        knownSecrets = collectSecrets(ctx.raw, message);
        resolvedLocale = ctx.locale;
        const validation = ctx.validation;
        if (!validation.ok) {
          safePost({
            requestId,
            type: STREAM_EVENT_TYPES.ERROR,
            code: validation.code,
            error: validation.error,
          });
          return;
        }

        const isFollowUp = message.type === MESSAGE_TYPES.FOLLOW_UP_STUDY;
        const result = isFollowUp
          ? await getTranslatorService().translateStudyFollowUp({
              aiConfig: validation.aiConfig,
              targetLang: validation.config.targetLang,
              text: message?.text,
              context: message?.context,
              translation: message?.translation,
              study: message?.study,
              history: message?.history,
              question: message?.question,
              origin: portOrigin,
              locale: resolvedLocale,
              signal: controller.signal,
              onProgress: (event) => {
                if (disconnected || controller.signal.aborted) return;
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.STATUS,
                  ...event,
                });
              },
            })
          : await getTranslatorService().translateBatch({
              aiConfig: validation.aiConfig,
              targetLang: validation.config.targetLang,
              texts: message.texts,
              origin: portOrigin,
              locale: resolvedLocale,
              dictionaryEnabled: validation.config.dictionaryEnabled,
              signal: controller.signal,
              onItem: ({ index, text, cacheHit }) => {
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.ITEM,
                  index,
                  text,
                  cacheHit,
                });
              },
            });

        if (disconnected || controller.signal.aborted) return;
        if (!result?.ok) {
          let code = result?.code || "UPSTREAM_ERROR";
          let error =
            result?.error ||
            formatErrorMessage(resolvedLocale, "translateFailed");
          if (
            isNetworkFailureCode(code) &&
            (await configAndMenus.hasMissingHostPermissions())
          ) {
            if (disconnected || controller.signal.aborted) return;
            code = "PERMISSION_REQUIRED";
            error = formatErrorMessage(resolvedLocale, "hostPermissionMissing");
          }
          safePost({
            requestId,
            type: STREAM_EVENT_TYPES.ERROR,
            code,
            error,
          });
          return;
        }

        safePost(
          isFollowUp
            ? {
                requestId,
                type: STREAM_EVENT_TYPES.DONE,
                answer: result.answer,
                webSearch: result.webSearch ?? null,
              }
            : {
                requestId,
                type: STREAM_EVENT_TYPES.DONE,
                meta: result.meta,
              },
        );
      } catch (err) {
        let code = "INTERNAL_ERROR";
        let error =
          err instanceof Error
            ? redactErrorText(err.message, knownSecrets)
            : formatErrorMessage(resolvedLocale, "backgroundFailure");
        if (
          isNetworkException(err) &&
          (await configAndMenus.hasMissingHostPermissions()) &&
          !disconnected &&
          !controller.signal.aborted
        ) {
          code = "PERMISSION_REQUIRED";
          error = formatErrorMessage(resolvedLocale, "hostPermissionMissing");
        }
        safePost({
          requestId,
          type: STREAM_EVENT_TYPES.ERROR,
          code,
          error,
        });
      } finally {
        if (activeControllers.get(requestId) === controller) {
          activeControllers.delete(requestId);
        }
      }
    });
  });
}
