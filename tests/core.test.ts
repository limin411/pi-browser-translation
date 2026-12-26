import { describe, test } from "bun:test";

describe("extension core offline tests (W06-W07)", () => {
  test.todo("W06: dom-extractor skips code/hidden/Chinese segments and losslessly splits >3000-char paragraphs");
  test.todo("W07: batch-queue, renderer, background-app, and options-app enforce generation safety, CSS replacement, error circuit-breaker, and version drift alerts");
});
