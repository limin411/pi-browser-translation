import { getContentMessages, setContentMessages } from "../i18n-runtime.js";
import {
  MESSAGE_TYPES,
  PORT_NAMES,
  STREAM_EVENT_TYPES,
} from "../protocol-constants.js";
import {
  getSelectionPopoverStyles,
  setSelectionPopoverStyles,
} from "../selection-popover-styles.js";

const toArr = (v) => Array.from(v ?? []);
const safeCall = (fn) => {
  try {
    fn?.();
  } catch {}
};

export function createContentStreamClient({
  adapter,
  getLocale,
  onStylesUpdated,
}) {
  const sendBg = (m) => adapter.messaging.sendToBackground(m);
  const getCopy = () => getContentMessages(getLocale());

  let streamPort = null;
  let streamSeq = 0;
  const streams = new Map();
  let loadedCopyLocale = null;
  let copyPromise = null;
  let copyPromiseLocale = null;

  const failStreams = (pred, error) => {
    for (const [id, e] of toArr(streams.entries())) {
      if (pred(e)) {
        streams.delete(id);
        e.resolve({ ok: false, code: "UPSTREAM_ERROR", error });
      }
    }
  };

  function closePort() {
    const port = streamPort;
    streamPort = null;
    safeCall(() => port?.disconnect?.());
    failStreams(() => true, getCopy().streamDisconnected);
  }

  function getPort() {
    if (streamPort) return streamPort;
    const port = adapter.messaging.openPort?.(PORT_NAMES.TRANSLATE_STREAM);
    if (!port) return null;
    port.onMessage?.((m) => {
      const e = m && streams.get(m.requestId);
      if (!e || e.port !== port) return;
      if (m.type === STREAM_EVENT_TYPES.STATUS) {
        e.onStatus?.({ phase: m.phase, query: m.query });
      } else if (m.type === STREAM_EVENT_TYPES.ITEM) {
        if (
          Array.isArray(e.translations) &&
          typeof m.index === "number" &&
          typeof m.text === "string" &&
          m.index >= 0 &&
          m.index < e.translations.length
        ) {
          e.translations[m.index] = m.text;
          e.onItem?.({
            index: m.index,
            text: m.text,
            cacheHit: Boolean(m.cacheHit),
          });
        }
      } else if (m.type === STREAM_EVENT_TYPES.DONE) {
        streams.delete(m.requestId);
        e.resolve(
          e.followUp
            ? {
                ok: true,
                answer: m.answer,
                webSearch: m.webSearch ?? null,
              }
            : { ok: true, translations: e.translations, meta: m.meta },
        );
      } else if (m.type === STREAM_EVENT_TYPES.ERROR) {
        streams.delete(m.requestId);
        e.resolve({
          ok: false,
          code: m.code || "UPSTREAM_ERROR",
          error: m.error || getCopy().errorDefaultMessage,
        });
      }
    });
    port.onDisconnect?.(() => {
      if (streamPort === port) streamPort = null;
      failStreams((e) => e.port === port, getCopy().streamDisconnectedRetry);
    });
    streamPort = port;
    return port;
  }

  function streamPortReq(prefix, payload, meta, fallbackMsg) {
    for (let i = 0; i < 2; i += 1) {
      const port = getPort();
      if (!port) break;
      const requestId = `${prefix}-${++streamSeq}`;
      let resolve;
      const p = new Promise((r) => {
        resolve = r;
      });
      streams.set(requestId, { port, ...meta, resolve });
      try {
        port.postMessage({ ...payload, requestId });
        return p;
      } catch {
        streams.delete(requestId);
        if (streamPort === port) streamPort = null;
        safeCall(() => port.disconnect?.());
      }
    }
    return sendBg(fallbackMsg);
  }

  const streamBatch = (texts, { onItem } = {}) =>
    streamPortReq(
      "req",
      { texts },
      { translations: new Array(texts.length).fill(""), onItem },
      { type: MESSAGE_TYPES.TRANSLATE_BATCH, texts },
    );

  const streamFollowUp = (message, onProgress) =>
    streamPortReq(
      "fu",
      message,
      { followUp: true, onStatus: onProgress },
      message,
    );

  function invalidateCopy() {
    loadedCopyLocale = null;
  }

  function hasCopyForCurrentLocale() {
    return loadedCopyLocale === getLocale();
  }

  function ensureCopyLoaded(force = false) {
    const wanted = getLocale();
    if (!force && loadedCopyLocale === wanted) {
      return Promise.resolve();
    }
    if (!force && copyPromise && copyPromiseLocale === wanted) {
      return copyPromise;
    }
    const p = (async () => {
      try {
        const res = await sendBg({
          type: MESSAGE_TYPES.GET_CONTENT_COPY,
          locale: wanted,
        });
        if (res?.ok && res.messages && typeof res.messages === "object") {
          setContentMessages(wanted, res.messages);
          loadedCopyLocale = wanted;
        }
        if (res?.ok && typeof res.styles === "string" && res.styles) {
          const changed = res.styles !== getSelectionPopoverStyles();
          setSelectionPopoverStyles(res.styles);
          if (changed) onStylesUpdated?.();
        }
      } catch {
        // Fall back to previously loaded or bundled fallback copy.
      } finally {
        if (copyPromise === p) {
          copyPromise = null;
          copyPromiseLocale = null;
        }
      }
    })();
    copyPromise = p;
    copyPromiseLocale = wanted;
    return p;
  }

  return {
    sendBg,
    streamBatch,
    streamFollowUp,
    closePort,
    ensureCopyLoaded,
    hasCopyForCurrentLocale,
    invalidateCopy,
  };
}
