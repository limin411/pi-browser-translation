import { describe, expect, test } from "bun:test";
import { initOptionsApp } from "../extension/core/options-app.js";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";
import { createOptionsDomStub } from "./fixtures/options-dom-stub.ts";

describe("options-app per-site auto-translate lists", () => {
  test("adds normalized domains immediately, validates duplicates/invalid input, removes entries, and syncs storage changes", async () => {
    const mock = createMockAdapter({
      targetLang: "Simplified Chinese",
      autoTranslateAllowlist: [],
      autoTranslateBlocklist: [],
    });
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.switchSection("preferences");

    const allowInput = doc.getElementById("site-allow-input") as any;
    const allowBtn = doc.getElementById("site-allow-add-btn") as any;
    const blockInput = doc.getElementById("site-block-input") as any;
    const blockBtn = doc.getElementById("site-block-add-btn") as any;
    const status = doc.getElementById("site-rules-status") as any;

    // Invalid input is rejected with localized feedback and no storage write.
    allowInput.value = "hello world";
    allowBtn.click();
    await waitFor(() => status.textContent.length > 0, 500, "invalid feedback");
    expect(status.textContent).toContain("请输入有效的网站域名");
    expect(mock.store.autoTranslateAllowlist).toEqual([]);

    // Valid input is normalized, persisted immediately, and rendered.
    allowInput.value = "https://WWW.Example.com/docs?x=1";
    allowBtn.click();
    await waitFor(
      () => (mock.store.autoTranslateAllowlist ?? []).includes("example.com"),
      500,
      "allow rule saved",
    );
    expect(mock.store.autoTranslateAllowlist).toEqual(["example.com"]);
    expect(allowInput.value).toBe("");
    expect(doc.getElementById("site-allow-list")!.textContent).toContain(
      "example.com",
    );
    expect(status.textContent).toContain("已加入始终自动翻译");

    // Duplicate in either list is rejected.
    blockInput.value = "https://example.com/";
    blockBtn.click();
    await waitFor(
      () => status.textContent.includes("已在名单中"),
      500,
      "duplicate feedback",
    );
    expect(mock.store.autoTranslateBlocklist).toEqual([]);

    // Add a blocklist entry independently.
    blockInput.value = "never.example.org";
    blockBtn.click();
    await waitFor(
      () =>
        (mock.store.autoTranslateBlocklist ?? []).includes("never.example.org"),
      500,
      "block rule saved",
    );
    expect(doc.getElementById("site-block-list")!.textContent).toContain(
      "never.example.org",
    );
    await waitFor(
      () => status.textContent.includes("已加入永不自动翻译"),
      500,
      "block rule feedback names the blocklist",
    );
    expect(status.textContent).toContain("never.example.org");
    expect(status.textContent).not.toContain("始终自动翻译");

    // Remove the allowlist entry via its remove button.
    const removeBtn = doc.querySelector(
      "#site-allow-list .site-rule-remove",
    ) as any;
    expect(removeBtn).not.toBeNull();
    removeBtn.click();
    await waitFor(
      () => (mock.store.autoTranslateAllowlist ?? []).length === 0,
      500,
      "allow rule removed",
    );
    expect(doc.getElementById("site-allow-list")!.textContent).not.toContain(
      "example.com",
    );

    // External storage changes update the live lists.
    await mock.adapter.storage.set({
      autoTranslateAllowlist: ["docs.githubusercontent.com"],
    });
    await waitFor(
      () =>
        doc
          .getElementById("site-allow-list")!
          .textContent.includes("docs.githubusercontent.com"),
      500,
      "live storage sync",
    );
    ctrl.destroy();
  });

  test("storage errors surface localized failure feedback", async () => {
    const mock = createMockAdapter({
      autoTranslateAllowlist: [],
      autoTranslateBlocklist: [],
    });
    const originalSet = mock.adapter.storage.set;
    mock.adapter.storage.set = async () => {
      throw new Error("quota exceeded");
    };
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    (doc.getElementById("site-allow-input") as any).value = "example.com";
    (doc.getElementById("site-allow-add-btn") as any).click();
    await waitFor(
      () =>
        (doc.getElementById("site-rules-status") as any).textContent.includes(
          "quota exceeded",
        ),
      500,
      "storage error feedback",
    );
    mock.adapter.storage.set = originalSet;
    ctrl.destroy();
  });
});
