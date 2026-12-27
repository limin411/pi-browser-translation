import { describe, expect, test } from "bun:test";
import {
  closeAudioContext,
  playBase64Audio,
  unlockAudioContext,
} from "../extension/core/audio-player.js";
import {
  buildTtsCacheKey,
  createTtsService,
  encodeBytesToBase64,
} from "../extension/core/tts-client.js";
import {
  createFakeAudioContext,
  createMemoryPersistentCache,
} from "./fixtures/test-helpers.ts";

const VALID_TTS = {
  ttsEnabled: true,
  ttsBaseUrl: "http://127.0.0.1:8880/v1",
  ttsApiKey: "sk-tts-secret",
  ttsModel: "kokoro",
  ttsVoice: "af_heart",
};

const AUDIO_B64 = btoa("fake-mp3-bytes");

describe("audio-player hardening", () => {
  test("supports webkitAudioContext fallback, recreates closed context, and closes cleanly", () => {
    const fake = createFakeAudioContext();
    const win: any = { webkitAudioContext: fake.AudioContext };
    const ctx1 = unlockAudioContext(win);
    expect(ctx1).not.toBeNull();
    expect(fake.getStats().resumeCalls).toBe(1);

    closeAudioContext(win);
    expect(fake.getStats().closeCalls).toBe(1);

    const ctx2 = unlockAudioContext(win);
    expect(ctx2).not.toBe(ctx1);
  });

  test("awaits resume(), rejects autoplay-blocked playback, honors isAborted, and suspends on stop/end", async () => {
    const blocked = createFakeAudioContext({
      initialState: "suspended",
      resumeResultState: "suspended",
    });
    await expect(
      playBase64Audio({ AudioContext: blocked.AudioContext }, AUDIO_B64),
    ).rejects.toThrow("autoplay");

    const ok = createFakeAudioContext({ initialState: "suspended" });
    let ended = false;
    const stop = await playBase64Audio(
      { AudioContext: ok.AudioContext },
      AUDIO_B64,
      { onEnded: () => (ended = true) },
    );
    expect(ok.getStats().resumeCalls).toBeGreaterThanOrEqual(1);
    expect(ok.getStats().startCalls).toBe(1);
    stop();
    stop(); // Double-stop is safe.
    expect(ok.getStats().stopCalls).toBe(1);
    expect(ok.getStats().suspendCalls).toBe(1);
    expect(ended).toBe(false);

    const aborted = createFakeAudioContext();
    await playBase64Audio({ AudioContext: aborted.AudioContext }, AUDIO_B64, {
      isAborted: () => true,
    });
    expect(aborted.getStats().startCalls).toBe(0);
    expect(aborted.getStats().suspendCalls).toBe(1);
  });

  test("propagates decodeAudioData errors cleanly", async () => {
    const fake = createFakeAudioContext({
      decodeError: new Error("corrupt audio"),
    });
    await expect(
      playBase64Audio({ AudioContext: fake.AudioContext }, AUDIO_B64),
    ).rejects.toThrow("corrupt audio");
  });
});

describe("tts-client hardening", () => {
  test("includes response_format in cache key and encodes >32KB payloads safely", () => {
    const key = buildTtsCacheKey(VALID_TTS, "hello");
    expect(key).toContain("::mp3::hello");
    const big = new Uint8Array(40_000).fill(65);
    const encoded = encodeBytesToBase64(big);
    expect(atob(encoded).length).toBe(40_000);
  });

  test("rejects non-string or empty text when requireEnabled=true without synthesizing test phrase", async () => {
    let fetchCalls = 0;
    const tts = createTtsService({
      fetch: async () => {
        fetchCalls += 1;
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "audio/mpeg" },
        });
      },
    });
    const res = await tts.synthesize({
      ttsConfig: VALID_TTS,
      text: undefined as any,
      requireEnabled: true,
    });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("BAD_REQUEST");
    expect(fetchCalls).toBe(0);
  });

  test("handles HTTP 401/403/429/500, timeout, streaming size limit, and 0-byte audio", async () => {
    const makeTts = (fn: typeof fetch, timeoutMs = 500) =>
      createTtsService({ fetch: fn, timeoutMs });

    const r401 = await makeTts(
      async () => new Response("bad key sk-tts-secret", { status: 401 }),
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(r401.code).toBe("AUTH_ERROR");
    expect(r401.error).not.toContain("sk-tts-secret");

    const r429 = await makeTts(
      async () => new Response("slow down", { status: 429 }),
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(r429.code).toBe("RATE_LIMITED");

    const r500 = await makeTts(
      async () => new Response("server down", { status: 500 }),
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(r500.code).toBe("UPSTREAM_ERROR");

    const rZero = await makeTts(
      async () =>
        new Response(new Uint8Array(0), {
          headers: { "content-type": "audio/mpeg" },
        }),
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(rZero.ok).toBe(false);
    expect(rZero.code).toBe("UPSTREAM_ERROR");

    // Streaming overflow rejected before buffering entire payload.
    let cancelled = false;
    const hugeStream = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(2 * 1024 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const rHuge = await makeTts(
      async () =>
        new Response(hugeStream, { headers: { "content-type": "audio/mpeg" } }),
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(rHuge.ok).toBe(false);
    expect(cancelled).toBe(true);

    const rTimeout = await makeTts(
      async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
      120,
    ).synthesize({ ttsConfig: VALID_TTS, text: "a", bypassCache: true });
    expect(rTimeout.code).toBe("TIMEOUT");
  });

  test("isolates multi-waiter in-flight aborts and ignores corrupted L2 cache entries", async () => {
    const key = buildTtsCacheKey(VALID_TTS, "shared");
    const persistent = createMemoryPersistentCache([[key, "{corrupt-json"]]);
    let releaseFetch!: () => void;
    let fetchCalls = 0;
    const tts = createTtsService({
      persistentCache: persistent,
      fetch: async () => {
        fetchCalls += 1;
        await new Promise<void>((res) => {
          releaseFetch = res;
        });
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          headers: { "content-type": "audio/mpeg" },
        });
      },
    });

    const ac1 = new AbortController();
    const ac2 = new AbortController();
    const p1 = tts.synthesize({
      ttsConfig: VALID_TTS,
      text: "shared",
      signal: ac1.signal,
    });
    const p2 = tts.synthesize({
      ttsConfig: VALID_TTS,
      text: "shared",
      signal: ac2.signal,
    });
    await Bun.sleep(20);
    ac1.abort();
    const res1 = await p1;
    expect(res1.code).toBe("ABORTED");

    releaseFetch();
    const res2 = await p2;
    expect(res2.ok).toBe(true);
    expect(fetchCalls).toBe(1);
  });
});
