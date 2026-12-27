import { describe, expect, test } from "bun:test";
import { createCustomSelect } from "../extension/core/custom-select.js";
import { createDomStub } from "./fixtures/dom-stub.ts";

function makeKeyEvent(
  key: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: "keydown",
    key,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.propagationStopped = true;
    },
    ...extra,
  };
}

function setupPicker(
  options: {
    searchable?: boolean;
    labelledBy?: string;
    onChange?: (value: string) => void;
    onFooter?: () => void;
    viewportHeight?: number;
    triggerTop?: number;
    triggerBottom?: number;
  } = {},
) {
  const doc = createDomStub();
  if (options.viewportHeight) {
    doc.defaultView.innerHeight = options.viewportHeight;
  }
  const winListeners = new Map<string, Set<(e?: any) => void>>();
  doc.defaultView.addEventListener = (type: string, fn: (e?: any) => void) => {
    let set = winListeners.get(type);
    if (!set) {
      set = new Set();
      winListeners.set(type, set);
    }
    set.add(fn);
  };
  doc.defaultView.removeEventListener = (
    type: string,
    fn: (e?: any) => void,
  ) => {
    winListeners.get(type)?.delete(fn);
  };
  const label = doc.createElement("label");
  label.setAttribute("id", "test-label");
  label.textContent = "Provider";
  doc.body.appendChild(label);

  const root = doc.createElement("div");
  doc.body.appendChild(root);

  const picker = createCustomSelect(doc, root, {
    idPrefix: "test-picker",
    searchable: options.searchable ?? true,
    labelledBy: options.labelledBy,
    ariaLabel: "Test picker",
    placeholder: "Pick one…",
    searchPlaceholder: "Search…",
    emptyText: "Empty",
    onChange: options.onChange,
  });

  if (options.triggerTop !== undefined || options.triggerBottom !== undefined) {
    (picker.trigger as any).getBoundingClientRect = () => ({
      top: options.triggerTop ?? 100,
      bottom: options.triggerBottom ?? 140,
      left: 0,
      right: 200,
      width: 200,
      height: 40,
    });
  }

  picker.setOptions([
    { value: "alpha", label: "Alpha" },
    { value: "beta", label: "Beta" },
    { value: "gamma", label: "Gamma" },
  ]);

  if (options.onFooter) {
    picker.setFooterAction({
      value: "__custom__",
      label: "Custom…",
      onTrigger: options.onFooter,
    });
  }

  return { doc, root, picker, winListeners };
}

describe("custom-select component hardening", () => {
  test("supports WAI-ARIA combobox semantics, labelledBy value reference, and single focus-owner activedescendant", () => {
    const { picker } = setupPicker({ labelledBy: "test-label" });
    expect(picker.trigger.getAttribute("aria-labelledby")).toBe(
      "test-label test-picker-value",
    );
    expect(picker.searchInput?.getAttribute("role")).toBe("combobox");
    expect(picker.searchInput?.getAttribute("aria-expanded")).toBe("false");

    picker.open();
    expect(picker.searchInput?.getAttribute("aria-expanded")).toBe("true");
    expect(picker.trigger.getAttribute("aria-activedescendant")).toBeNull();
    expect(
      picker.searchInput?.getAttribute("aria-activedescendant"),
    ).toBeTruthy();
    picker.destroy();
  });

  test("ignores Enter, Escape, and arrows during CJK IME composition", () => {
    const selected: string[] = [];
    const { picker } = setupPicker({
      onChange: (v) => selected.push(v),
    });
    picker.open();
    const search = picker.searchInput!;

    search.dispatchEvent(makeKeyEvent("Enter", { isComposing: true }));
    expect(picker.isOpen()).toBe(true);
    expect(selected).toEqual([]);

    search.dispatchEvent(makeKeyEvent("Escape", { keyCode: 229 }));
    expect(picker.isOpen()).toBe(true);

    search.dispatchEvent(makeKeyEvent("", { type: "compositionstart" }));
    search.dispatchEvent(makeKeyEvent("ArrowDown"));
    search.dispatchEvent(makeKeyEvent("Enter"));
    expect(picker.isOpen()).toBe(true);
    expect(selected).toEqual([]);

    search.dispatchEvent(makeKeyEvent("", { type: "compositionend" }));
    search.dispatchEvent(makeKeyEvent("Enter"));
    expect(picker.isOpen()).toBe(false);
    expect(selected).toEqual(["alpha"]);
    picker.destroy();
  });

  test("supports Arrow wrap, Home/End, Space selection on non-searchable pickers, and Tab to footer", () => {
    const selected: string[] = [];
    const { picker } = setupPicker({
      searchable: false,
      onChange: (v) => selected.push(v),
    });
    picker.open();
    picker.trigger.dispatchEvent(makeKeyEvent("End"));
    picker.trigger.dispatchEvent(makeKeyEvent(" "));
    expect(picker.isOpen()).toBe(false);
    expect(selected).toEqual(["gamma"]);

    picker.open();
    picker.trigger.dispatchEvent(makeKeyEvent("ArrowDown"));
    picker.trigger.dispatchEvent(makeKeyEvent("Home"));
    picker.trigger.dispatchEvent(makeKeyEvent("Enter"));
    expect(selected).toEqual(["gamma", "alpha"]);
    picker.destroy();

    let footerFocused = false;
    const withFooter = setupPicker({ onFooter: () => {} });
    withFooter.picker.open();
    const footerBtn = withFooter.root.querySelector(".cselect-footer-btn")!;
    (footerBtn as any).focus = () => {
      footerFocused = true;
    };
    withFooter.picker.searchInput!.dispatchEvent(makeKeyEvent("Tab"));
    expect(footerFocused).toBe(true);
    expect(withFooter.picker.isOpen()).toBe(true);
    withFooter.picker.destroy();
  });

  test("flips upward with clamped max-height when spaceBelow < 380 and cleans up open listeners", () => {
    const { doc, root, picker, winListeners } = setupPicker({
      viewportHeight: 600,
      triggerTop: 320,
      triggerBottom: 360,
    });
    picker.open();
    expect(root.getAttribute("data-placement")).toBe("top");
    expect(winListeners.get("resize")?.size).toBe(1);
    expect(winListeners.get("scroll")?.size).toBe(1);
    const maxH = parseInt(
      picker.listbox.style.getPropertyValue("max-height"),
      10,
    );
    expect(maxH).toBeGreaterThanOrEqual(120);
    expect(maxH).toBeLessThanOrEqual(276);

    // Document-level Escape closes the picker even if focus drifted onto popover padding.
    doc.dispatchEvent(makeKeyEvent("Escape"));
    expect(picker.isOpen()).toBe(false);
    expect(winListeners.get("resize")?.size).toBe(0);
    expect(winListeners.get("scroll")?.size).toBe(0);

    picker.setDisabled(true);
    picker.open();
    expect(picker.isOpen()).toBe(false);
    expect((picker.trigger as any).disabled).toBe(true);
    picker.destroy();
  });

  test("uses delegated click/mouseover on listbox and excludes sibling open pickers", () => {
    const selected: string[] = [];
    const { doc, picker } = setupPicker({ onChange: (v) => selected.push(v) });
    const otherRoot = doc.createElement("div");
    doc.body.appendChild(otherRoot);
    const peer = createCustomSelect(doc, otherRoot, {
      idPrefix: "peer",
      ariaLabel: "Peer",
    });
    peer.setOptions([{ value: "x", label: "X" }]);

    picker.open();
    peer.open();
    expect(picker.isOpen()).toBe(false);
    expect(peer.isOpen()).toBe(true);

    picker.open();
    const betaBtn = picker.listbox.querySelector("[data-option-value='beta']")!;
    picker.listbox.dispatchEvent({ type: "mouseover", target: betaBtn });
    expect(betaBtn.classList.contains("is-highlighted")).toBe(true);
    picker.listbox.dispatchEvent({ type: "click", target: betaBtn });
    expect(selected).toEqual(["beta"]);
    expect(picker.isOpen()).toBe(false);

    picker.destroy();
    peer.destroy();
  });
});
