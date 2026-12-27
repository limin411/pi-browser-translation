/**
 * Shared timeout/abort signal combiner and bounded streaming response readers
 * used across background network clients (`pi-ai-client`, `tts-client`,
 * `model-discovery`).
 */

export function combineAbortSignals(timeoutMs, externalSignal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return { signal: timeoutSignal, timeoutSignal, cleanup: () => {} };
  }
  if (typeof AbortSignal.any === "function") {
    return {
      signal: AbortSignal.any([timeoutSignal, externalSignal]),
      timeoutSignal,
      cleanup: () => {},
    };
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (timeoutSignal.aborted || externalSignal.aborted) {
    controller.abort();
    return { signal: controller.signal, timeoutSignal, cleanup: () => {} };
  }
  timeoutSignal.addEventListener("abort", onAbort, { once: true });
  externalSignal.addEventListener("abort", onAbort, { once: true });
  const cleanup = () => {
    timeoutSignal.removeEventListener("abort", onAbort);
    externalSignal.removeEventListener("abort", onAbort);
  };
  return { signal: controller.signal, timeoutSignal, cleanup };
}

function createTooLargeError(maxBytes) {
  const err = new Error(`Response body exceeded ${maxBytes} bytes`);
  err.code = "RESPONSE_TOO_LARGE";
  return err;
}

export async function cancelResponseBody(response) {
  try {
    await response?.body?.cancel?.();
  } catch {
    // Ignore stream cancellation failures.
  }
}

export async function readResponseBytesWithLimit(response, maxBytes) {
  if (!response) return new Uint8Array(0);
  const limit =
    Number.isInteger(maxBytes) && maxBytes > 0
      ? maxBytes
      : Number.MAX_SAFE_INTEGER;

  const rawLen = response.headers?.get?.("content-length");
  if (typeof rawLen === "string" && /^\d+$/.test(rawLen.trim())) {
    const declared = Number(rawLen.trim());
    if (Number.isFinite(declared) && declared > limit) {
      await cancelResponseBody(response);
      throw createTooLargeError(limit);
    }
  }

  const reader =
    typeof response.body?.getReader === "function"
      ? response.body.getReader()
      : null;

  if (!reader) {
    const buf = await response.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length > limit) {
      throw createTooLargeError(limit);
    }
    return bytes;
  }

  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const chunk =
        value instanceof Uint8Array
          ? value
          : new Uint8Array(
              value.buffer ?? value,
              value.byteOffset ?? 0,
              value.byteLength ?? value.length ?? 0,
            );
      total += chunk.byteLength;
      if (total > limit) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel error.
        }
        throw createTooLargeError(limit);
      }
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock?.();
    } catch {
      // Ignore lock release failure.
    }
  }

  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0];
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function readResponseTextWithLimit(response, maxBytes) {
  const bytes = await readResponseBytesWithLimit(response, maxBytes);
  if (bytes.byteLength === 0) return "";
  return new TextDecoder().decode(bytes);
}

export async function readResponseJsonWithLimit(response, maxBytes) {
  const text = await readResponseTextWithLimit(response, maxBytes);
  return JSON.parse(text);
}
