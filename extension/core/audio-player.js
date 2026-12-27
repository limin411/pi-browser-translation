const ctxByWin = new WeakMap();

export function unlockAudioContext(win) {
  const C = win?.AudioContext || win?.webkitAudioContext;
  if (!C) return null;
  let c = ctxByWin.get(win);
  if (!c || c.state === "closed") {
    try {
      c = new C();
      ctxByWin.set(win, c);
    } catch {
      return null;
    }
  }
  try {
    c.resume?.()?.catch?.(() => {});
  } catch {}
  return c;
}

export function closeAudioContext(win) {
  if (!win) return;
  const c = ctxByWin.get(win);
  if (!c) return;
  ctxByWin.delete(win);
  try {
    c.close?.()?.catch?.(() => {});
  } catch {}
}

export function decodeBase64Bytes(b64) {
  const s = atob(String(b64 ?? ""));
  return Uint8Array.from(s, (ch) => ch.charCodeAt(0));
}

export async function playBase64Audio(win, audioBase64, opts = {}) {
  const c = opts.ctx ?? unlockAudioContext(win);
  if (!c?.decodeAudioData || !c?.createBufferSource) {
    throw new Error("AudioContext unavailable");
  }
  if (c.state === "suspended" && typeof c.resume === "function") {
    try {
      await c.resume();
    } catch {
      // Check resulting state below.
    }
    if (c.state !== "running") {
      throw new Error("Audio playback blocked by browser autoplay policy");
    }
  }
  const bytes = decodeBase64Bytes(audioBase64);
  const buf = await c.decodeAudioData(bytes.buffer);
  if (opts.isAborted?.()) {
    try {
      c.suspend?.()?.catch?.(() => {});
    } catch {}
    return () => {};
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(c.destination);
  let off = false;
  const end = (notify) => {
    if (off) return;
    off = true;
    try {
      src.onended = null;
      if (!notify) src.stop?.();
      src.disconnect?.();
    } catch {}
    try {
      c.suspend?.()?.catch?.(() => {});
    } catch {}
    if (notify) opts.onEnded?.();
  };
  src.onended = () => end(true);
  src.start(0);
  return () => end(false);
}
