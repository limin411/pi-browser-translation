import { describe, expect, test } from "bun:test";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  DEFAULT_TTS_CONFIG,
  MESSAGE_TYPES,
  normalizeTtsConfig,
  validateTtsConfig,
} from "../extension/core/protocol.js";
import {
  buildTtsCacheKey,
  createTtsService,
  encodeBytesToBase64,
} from "../extension/core/tts-client.js";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";
import { createOptionsDomStub } from "./fixtures/options-dom-stub.ts";

const BASE_TTS = {
  ttsEnabled: true,
  ttsBaseUrl: "http://127.0.0.1:8880/v1",
  ttsApiKey: "",
  ttsModel: "kokoro",
  ttsVoice: "af_heart",
};

describe("TTS speed configuration and client", () => {
  test("normalizes only supported fixed presets and defaults to 1.0", () => {
    expect(DEFAULT_TTS_CONFIG.ttsSpeed).toBe(1);
    expect(normalizeTtsConfig({}).ttsSpeed).toBe(1);
    expect(normalizeTtsConfig({ ttsSpeed: 0.75 }).ttsSpeed).toBe(0.75);
    expect(normalizeTtsConfig({ ttsSpeed: 1 }).ttsSpeed).toBe(1);
    expect(normalizeTtsConfig({ ttsSpeed: 1.25 }).ttsSpeed).toBe(1.25);
    expect(normalizeTtsConfig({ ttsSpeed: 1.5 }).ttsSpeed).toBe(1.5);
    expect(normalizeTtsConfig({ ttsSpeed: "1.5" }).ttsSpeed).toBe(1.5);
    expect(normalizeTtsConfig({ ttsSpeed: 0.5 }).ttsSpeed).toBe(1);
    expect(normalizeTtsConfig({ ttsSpeed: 2 }).ttsSpeed).toBe(1);
    expect(normalizeTtsConfig({ ttsSpeed: Number.NaN }).ttsSpeed).toBe(1);

    const valid = validateTtsConfig(
      { ...BASE_TTS, ttsSpeed: 1.25 },
      { locale: "en" },
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.ttsConfig.ttsSpeed).toBe(1.25);
  });

  test("sends speed only when not 1.0, isolates cache keys by speed, and does not fall back on provider rejection", async () => {
    const calls: any[] = [];
    let rejectSpeed = false;
    const tts = createTtsService({
      fetch: async (_url: string, init: any) => {
        const body = JSON.parse(init.body);
        calls.push(body);
        if (rejectSpeed) {
          return new Response("speed parameter not supported", { status: 400 });
        }
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "audio/mpeg" },
        });
      },
    });

    // Default 1.0 omits the speed field entirely.
    const r1 = await tts.synthesize({
      ttsConfig: BASE_TTS,
      text: "Hello",
      locale: "en",
    });
    expect(r1.ok).toBe(true);
    expect(calls.length).toBe(1);
    expect("speed" in calls[0]).toBe(false);

    // 1.25 sends speed and uses a distinct cache key.
    const fastCfg = { ...BASE_TTS, ttsSpeed: 1.25 };
    const r2 = await tts.synthesize({
      ttsConfig: fastCfg,
      text: "Hello",
      locale: "en",
    });
    expect(r2.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[1].speed).toBe(1.25);
    expect(buildTtsCacheKey(BASE_TTS, "Hello")).not.toBe(
      buildTtsCacheKey(fastCfg, "Hello"),
    );

    // Same text/speed hits cache without another fetch.
    const r3 = await tts.synthesize({
      ttsConfig: fastCfg,
      text: "Hello",
      locale: "en",
    });
    expect(r3.ok).toBe(true);
    expect(r3.cacheHit).toBe(true);
    expect(calls.length).toBe(2);

    // Provider rejection surfaces explicitly without a 1.0 retry.
    rejectSpeed = true;
    const failed = await tts.synthesize({
      ttsConfig: { ...BASE_TTS, ttsSpeed: 1.5 },
      text: "Rejected speed",
      locale: "en",
    });
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain("speed parameter not supported");
    expect(calls.length).toBe(3);
    expect(calls[2].speed).toBe(1.5);
  });
});

describe("options-app TTS speed selector", () => {
  test("populates, saves, tests with selected speed, and syncs storage updates", async () => {
    const mock = createMockAdapter(
      {
        provider: "custom-openai",
        model: "gpt-4o-mini",
        apiKey: "sk-ai",
        baseUrl: "https://gateway.example/v1",
        targetLang: "Simplified Chinese",
        ttsEnabled: true,
        ttsBaseUrl: "https://gateway.example/v1",
        ttsApiKey: "",
        ttsModel: "tts-1",
        ttsVoice: "alloy",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TEST_TTS) {
            return {
              ok: true,
              audioBase64: encodeBytesToBase64(new Uint8Array([1, 2, 3])),
              mimeType: "audio/mpeg",
              latencyMs: 12,
            };
          }
          return { ok: true };
        },
      },
    );
    const doc = createOptionsDomStub() as any;
    doc.defaultView.AudioContext = class {
      state = "running";
      destination = {};
      resume() {
        return Promise.resolve();
      }
      decodeAudioData() {
        return Promise.resolve({ duration: 0.1 });
      }
      createBufferSource() {
        return {
          buffer: null,
          onended: null,
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
        };
      }
    };
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.switchSection("tts");

    const r100 = doc.getElementById("tts-speed-100") as any;
    const r125 = doc.getElementById("tts-speed-125") as any;
    const r150 = doc.getElementById("tts-speed-150") as any;
    expect(r100.checked).toBe(true);

    r125.checked = true;
    r125.dispatchEvent({ type: "change" });

    const testRes = await ctrl.testTts();
    expect(testRes.ok).toBe(true);
    const testMsg = mock.calls.backgroundMessages.find(
      (m) => m.type === MESSAGE_TYPES.TEST_TTS,
    );
    expect(testMsg?.ttsConfig?.ttsSpeed).toBe(1.25);

    const saveRes = await ctrl.saveTtsConfig();
    expect(saveRes.ok).toBe(true);
    expect(mock.store.ttsSpeed).toBe(1.25);

    // External storage sync updates the selected preset.
    await mock.adapter.storage.set({ ttsSpeed: 1.5 });
    await waitFor(() => r150.checked === true, 500, "tts speed stored sync");

    // Toggling TTS off preserves the stored speed preference.
    const toggle = doc.getElementById("tts-enabled-input") as any;
    toggle.checked = false;
    toggle.dispatchEvent({ type: "change" });
    const offRes = await ctrl.saveTtsConfig();
    expect(offRes.ok).toBe(true);
    expect(mock.store.ttsEnabled).toBe(false);
    expect(mock.store.ttsSpeed).toBe(1.5);
    ctrl.destroy();
  });
});
