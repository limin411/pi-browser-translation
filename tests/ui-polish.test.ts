import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SELECTION_POPOVER_STYLES } from "../extension/core/selection-popover.js";

const optionsCss = readFileSync(
  path.join(import.meta.dir, "..", "extension/adapters/shared/options.css"),
  "utf8",
);

describe("UI polish motion", () => {
  test("selection popover adds restrained entrance and interaction motion", () => {
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-s-in");
    expect(SELECTION_POPOVER_STYLES).toContain("@keyframes pi-s-spin");
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-loading::before\{[^}]*animation:pi-s-spin/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-round:last-child\{animation:pi-s-in/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-followup-form\{[^}]*transition:/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(/\.pi-s-source\{[^}]*transition:/);
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /\.pi-s-source:hover\{[^}]*(box-shadow|transform):/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /button:active:not\(:disabled\)\{transform:/,
    );
    expect(SELECTION_POPOVER_STYLES).toMatch(
      /prefers-reduced-motion:\s*reduce/,
    );
  });

  test("options page adds consistent card, tab, and control motion", () => {
    expect(optionsCss).toContain("@keyframes pi-opt-in");
    expect(optionsCss).toMatch(
      /\.view-section\s*\{[^}]*animation:\s*pi-opt-in/,
    );
    expect(optionsCss).toMatch(
      /\.btn:active:not\(:disabled\)\s*\{\s*transform:/,
    );
    expect(optionsCss).toMatch(/\.mode-card:hover\s*\{[^}]*transform:/);
    expect(optionsCss).toMatch(/\.site-rule-item\s*\{[^}]*animation:/);
    expect(optionsCss).toMatch(/\.dirty-pill::before\s*\{[^}]*animation:/);
    expect(optionsCss).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
