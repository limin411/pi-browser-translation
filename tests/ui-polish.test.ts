import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  SELECTION_POPOVER_STYLES,
  showSelectionPopover,
} from "../extension/core/selection-popover.js";
import { createDomStub } from "./fixtures/dom-stub.ts";

const optionsCss = readFileSync(
  path.join(import.meta.dir, "..", "extension/adapters/shared/options.css"),
  "utf8",
);

describe("UI polish motion", () => {
  test("selection popover adds restrained entrance, thinking phases, and reduced-motion coverage", () => {
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-s-in");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-s-in-x");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-s-spin");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-sh");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-hl");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-pl");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-er");
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-loading::before\{[^}]*animation:pi-s-spin/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-round:last-child\{animation:pi-s-in/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-form\{[^}]*transition:/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /&\[data-busy="true"\][^}]*animation:pi-sh/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /&\[data-phase="searching"\][^}]*--t:/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /&\[data-phase="answering"\][^}]*--t:/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(/\.pi-tt\{[^}]*animation:pi-sh/);
    expect(SELECTION_POPOVER_STYLES).toMatch(/\.pi-s-source\{[^}]*transition:/);
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-source:hover\{[^}]*(box-shadow|transform):/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /button:active:not\(:disabled\)\{transform:/,
    );
    // Reduced motion must apply to the shared base rule covering popover, speech, progress, and error banner.
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /^\.pi-trans-selection-popover,\.pi-trans-speech-bar,\.pi-trans-progress-bar,\.pi-trans-error-banner\{[^}]*@media \(prefers-reduced-motion:reduce\)/,
    );
  });

  test("chat thinking state reconciles phases in place without flickering user bubbles or history", async () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1400;
    doc.defaultView.innerHeight = 800;

    // Popover loading state exposes data-status="loading", shimmer text, and skeleton bars.
    const loadingPop = showSelectionPopover(
      doc,
      { status: "loading" },
      { locale: "zh-CN", pos: { left: 100, top: 100 } },
    )!;
    expect(loadingPop.getAttribute("data-status")).toBe("loading");
    expect(loadingPop.querySelector(".pi-s-body")?.textContent).toBe(
      "正在翻译…",
    );
    expect(loadingPop.querySelectorAll(".pi-sk i").length).toBe(2);

    const pendingQueue: Array<{
      resolve: (v: any) => void;
      onProgress?: (e: any) => void;
    }> = [];
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "产出",
        sourceText: "yield",
        study: { pos: "v.", sections: [] },
      },
      {
        locale: "zh-CN",
        pos: { left: 100, top: 100 },
        onFollowUp: ({ onProgress }: any) =>
          new Promise((resolve) => {
            pendingQueue.push({ resolve, onProgress });
          }),
      },
    )!;
    expect(pop.getAttribute("data-status")).toBe("ready");
    expect(pop.querySelector(".pi-sk")).toBeNull();

    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const form = pop.querySelector(".pi-s-followup-form") as any;
    const input = pop.querySelector(".pi-s-followup-input") as any;
    input.value = "它怎么工作？";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });

    const roundEl = pop.querySelector(".pi-s-followup-round") as any;
    const qEl = roundEl.querySelector(".pi-s-followup-q");
    const loadingEl = roundEl.querySelector(".pi-s-followup-loading") as any;
    expect(roundEl.classList.contains("is-pending")).toBe(true);
    expect(form.getAttribute("data-busy")).toBe("true");
    expect(loadingEl.getAttribute("data-phase")).toBe("thinking");
    expect(loadingEl.textContent).toBe("正在思考…");
    expect(loadingEl.querySelectorAll(".pi-tb i").length).toBe(2);

    // Transition thinking -> searching -> answering updates the SAME loading & round DOM nodes in place.
    pendingQueue[0].onProgress?.({ phase: "searching", query: "yield mdn" });
    expect(pop.querySelector(".pi-s-followup-round")).toBe(roundEl);
    expect(roundEl.querySelector(".pi-s-followup-q")).toBe(qEl);
    expect(roundEl.querySelector(".pi-s-followup-loading")).toBe(loadingEl);
    expect(loadingEl.getAttribute("data-phase")).toBe("searching");
    expect(loadingEl.querySelector(".pi-s-followup-query")?.textContent).toBe(
      "yield mdn",
    );

    pendingQueue[0].onProgress?.({ phase: "answering" });
    expect(roundEl.querySelector(".pi-s-followup-loading")).toBe(loadingEl);
    expect(loadingEl.getAttribute("data-phase")).toBe("answering");
    expect(loadingEl.querySelector(".pi-s-followup-query")).toBeNull();
    expect(loadingEl.textContent).toBe("正在整理回答…");

    // Resolving keeps the exact same round and user question node while replacing only the loading box.
    pendingQueue.shift()!.resolve({
      ok: true,
      answer: "**yield** 暂停生成器。",
      webSearch: {
        searches: [{ query: "yield mdn", resultCount: 1, results: [] }],
        sources: [
          {
            title: "MDN",
            url: "https://developer.mozilla.org/yield",
            snippet: "Pause generator",
          },
        ],
      },
    });
    await Bun.sleep(0);
    expect(pop.querySelector(".pi-s-followup-round")).toBe(roundEl);
    expect(roundEl.querySelector(".pi-s-followup-q")).toBe(qEl);
    expect(roundEl.classList.contains("is-pending")).toBe(false);
    expect(roundEl.querySelector(".pi-s-followup-loading")).toBeNull();
    expect(form.getAttribute("data-busy")).toBeNull();

    // User opens sources on round 1; round 2 streaming must NOT reset round 1's details state.
    const sourcesDetails = roundEl.querySelector(".pi-s-sources") as any;
    sourcesDetails.setAttribute("open", "");
    input.value = "第二个问题";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    expect(pop.querySelectorAll(".pi-s-followup-round")[0]).toBe(roundEl);
    expect(sourcesDetails.hasAttribute("open")).toBe(true);

    // Failure + retry keeps the failing question node intact without flickering.
    const round2 = pop.querySelectorAll(".pi-s-followup-round")[1] as any;
    const q2 = round2.querySelector(".pi-s-followup-q");
    pendingQueue.shift()!.resolve({ ok: false, error: "临时失败" });
    await Bun.sleep(0);
    expect(pop.querySelectorAll(".pi-s-followup-round")[1]).toBe(round2);
    expect(round2.querySelector(".pi-s-followup-q")).toBe(q2);
    expect(round2.classList.contains("is-error")).toBe(true);

    (round2.querySelector(".pi-s-followup-retry") as any).click();
    expect(pop.querySelectorAll(".pi-s-followup-round")[1]).toBe(round2);
    expect(round2.querySelector(".pi-s-followup-q")).toBe(q2);
    expect(round2.classList.contains("is-pending")).toBe(true);
    expect(round2.querySelector(".pi-s-followup-loading")).not.toBeNull();
    pendingQueue.shift()!.resolve({ ok: true, answer: "重试成功" });
    await Bun.sleep(0);
    expect(round2.querySelector(".pi-s-followup-a")?.textContent).toBe(
      "重试成功",
    );
  });

  test("options page adds consistent card, tab, loading, chart, and control motion", () => {
    expect(optionsCss).toContain("@keyframes pi-opt-in");
    expect(optionsCss).toContain("@keyframes pi-opt-sheen");
    expect(optionsCss).toContain("@keyframes pi-opt-halo");
    expect(optionsCss).toContain("@keyframes pi-opt-ring");
    expect(optionsCss).toContain("@keyframes pi-opt-bar");
    expect(optionsCss).toMatch(
      /\.view-section\s*\{[^}]*animation:\s*pi-opt-in/,
    );
    expect(optionsCss).toMatch(
      /\.feedback\[data-tone="loading"\]::before\s*\{[^}]*animation:\s*piSpin/,
    );
    expect(optionsCss).toMatch(
      /\.usage-bar-fill\s*\{[^}]*animation:\s*pi-opt-bar/,
    );
    expect(optionsCss).toMatch(
      /\.shortcut-input\.is-recording\s*\{[^}]*animation:\s*pi-opt-ring/,
    );
    expect(optionsCss).toMatch(/\.tts-panel\s*\{[^}]*animation:\s*pi-opt-in/);
    expect(optionsCss).toMatch(
      /\.btn:active:not\(:disabled\)\s*\{\s*transform:/,
    );
    expect(optionsCss).toMatch(/\.mode-card:hover\s*\{[^}]*transform:/);
    expect(optionsCss).toMatch(/\.site-rule-item\s*\{[^}]*animation:/);
    expect(optionsCss).toMatch(/\.dirty-pill::before\s*\{[^}]*animation:/);
    expect(optionsCss).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
