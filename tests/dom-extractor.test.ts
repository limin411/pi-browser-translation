import { describe, expect, test } from "bun:test";
import {
  collectTranslatableElements,
  computeTextSignature,
  extractCleanText,
  MAX_SEGMENT_CHARS,
  MIN_HEADING_CHARS,
  MIN_PROSE_CHARS,
  MIN_SEGMENT_CHARS,
  MIN_SPA_LEAF_CHARS,
  shouldTranslateElement,
  splitLongSegment,
} from "../extension/core/dom-extractor.js";
import { TRANS_NODE_CLASS } from "../extension/core/renderer.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import { makeTextElement } from "./fixtures/mock-adapter.ts";

describe("dom-extractor offline tests", () => {
  test("extractCleanText clones and strips existing .pi-trans-node nodes without mutating the element", () => {
    const doc = createDomStub();
    const paragraph = doc.createElement("p");
    paragraph.textContent = "  Clean   original\ttext  ";
    const trans = doc.createElement("span");
    trans.className = TRANS_NODE_CLASS;
    trans.textContent = "已有译文";
    paragraph.appendChild(trans);
    doc.body.appendChild(paragraph);

    expect(extractCleanText(paragraph)).toBe("Clean original text");
    expect(paragraph.querySelector(`.${TRANS_NODE_CLASS}`)).not.toBeNull();
    expect(extractCleanText(null as any)).toBe("");
  });

  test("shouldTranslateElement enforces skip ancestors, leaf blocks, hidden states, length, symbols, and Chinese prefilter", () => {
    const doc = createDomStub();
    const longEn = "This is a sufficiently long English paragraph.";
    expect(MIN_HEADING_CHARS).toBe(2);
    expect(MIN_PROSE_CHARS).toBe(4);
    expect(MIN_SEGMENT_CHARS).toBe(4);
    expect(MIN_SPA_LEAF_CHARS).toBe(12);

    const pre = doc.createElement("pre");
    doc.body.appendChild(pre);
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "p", pre))).toBe(
      false,
    );
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "code"))).toBe(
      false,
    );

    const notranslate = doc.createElement("div");
    notranslate.className = "notranslate";
    doc.body.appendChild(notranslate);
    expect(
      shouldTranslateElement(makeTextElement(doc, longEn, "p", notranslate)),
    ).toBe(false);

    const quote = doc.createElement("blockquote");
    doc.body.appendChild(quote);
    const innerP = makeTextElement(doc, longEn, "p", quote);
    expect(shouldTranslateElement(quote)).toBe(false);
    expect(shouldTranslateElement(innerP)).toBe(true);

    const hiddenEl = makeTextElement(doc, longEn);
    hiddenEl.setAttribute("aria-hidden", "true");
    expect(shouldTranslateElement(hiddenEl)).toBe(false);

    expect(shouldTranslateElement(makeTextElement(doc, "Short"))).toBe(true);
    expect(shouldTranslateElement(makeTextElement(doc, "No"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "Setup", "h2"))).toBe(
      true,
    );
    expect(shouldTranslateElement(makeTextElement(doc, "12", "h2"))).toBe(
      false,
    );
    expect(shouldTranslateElement(makeTextElement(doc, "v2.4.1", "h3"))).toBe(
      false,
    );
    expect(shouldTranslateElement(makeTextElement(doc, "FAQ", "summary"))).toBe(
      true,
    );
    expect(shouldTranslateElement(makeTextElement(doc, "Notes", "dt"))).toBe(
      true,
    );
    expect(shouldTranslateElement(makeTextElement(doc, "12345678"))).toBe(
      false,
    );

    const pureChinese = makeTextElement(
      doc,
      "这是一个完全由中文组成的段落内容用于测试跳过规则",
    );
    expect(
      shouldTranslateElement(pureChinese, { targetLang: "Simplified Chinese" }),
    ).toBe(false);
    expect(shouldTranslateElement(pureChinese, { targetLang: "French" })).toBe(
      true,
    );

    // Visually hidden (sr-only / clip / clip-path / 1px overflow hidden)
    const srOnly = makeTextElement(doc, "Repository navigation heading", "h2");
    srOnly.className = "sr-only";
    expect(shouldTranslateElement(srOnly)).toBe(false);

    const clipped = makeTextElement(
      doc,
      "Hidden visually clipped heading",
      "h2",
    );
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          clip: "rect(0px, 0px, 0px, 0px)",
        }),
      }),
    ).toBe(false);
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          clipPath: "inset(50%)",
        }),
      }),
    ).toBe(false);
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          overflow: "hidden",
          width: "1px",
          height: "1px",
        }),
      }),
    ).toBe(false);

    // Navigation / breadcrumb / button-only list items
    const roleNav = doc.createElement("div");
    roleNav.setAttribute("role", "navigation");
    doc.body.appendChild(roleNav);
    expect(
      shouldTranslateElement(makeTextElement(doc, longEn, "p", roleNav)),
    ).toBe(false);

    const breadcrumb = doc.createElement("ol");
    breadcrumb.setAttribute("aria-label", "Breadcrumb");
    doc.body.appendChild(breadcrumb);
    expect(
      shouldTranslateElement(
        makeTextElement(doc, "JavaScript Guide", "li", breadcrumb),
      ),
    ).toBe(false);

    const prevLi = doc.createElement("li");
    const prevLink = doc.createElement("a");
    prevLink.setAttribute("rel", "prev");
    prevLink.textContent = "Previous Article";
    prevLi.appendChild(prevLink);
    doc.body.appendChild(prevLi);
    expect(shouldTranslateElement(prevLi)).toBe(false);

    const controlLi = doc.createElement("li");
    const btn = doc.createElement("button");
    btn.textContent = "Notifications";
    controlLi.appendChild(btn);
    doc.body.appendChild(controlLi);
    expect(shouldTranslateElement(controlLi)).toBe(false);

    const proseLi = doc.createElement("li");
    proseLi.textContent =
      "Useful guide explaining browser extension permissions ";
    const inlineBtn = doc.createElement("button");
    inlineBtn.textContent = "Copy";
    proseLi.appendChild(inlineBtn);
    doc.body.appendChild(proseLi);
    expect(shouldTranslateElement(proseLi)).toBe(true);

    // GitHub-style <a type="button" data-component="Button"> action li + tooltip, breadcrumbs-bar, skip-to link
    const ghActionLi = doc.createElement("li");
    const ghBtnLink = doc.createElement("a");
    ghBtnLink.setAttribute("type", "button");
    ghBtnLink.setAttribute("data-component", "Button");
    ghBtnLink.textContent = "Star 15k";
    const tooltip = doc.createElement("span");
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("aria-hidden", "true");
    tooltip.textContent = "You must be signed in to star a repository";
    ghActionLi.appendChild(ghBtnLink);
    ghActionLi.appendChild(tooltip);
    doc.body.appendChild(ghActionLi);
    expect(shouldTranslateElement(ghActionLi)).toBe(false);

    const breadcrumbsBar = doc.createElement("div");
    breadcrumbsBar.className = "breadcrumbs-bar";
    const crumbList = doc.createElement("ol");
    breadcrumbsBar.appendChild(crumbList);
    doc.body.appendChild(breadcrumbsBar);
    expect(
      shouldTranslateElement(
        makeTextElement(doc, "Introduction", "li", crumbList),
      ),
    ).toBe(false);

    const skipLi = doc.createElement("li");
    const skipLink = doc.createElement("a");
    skipLink.setAttribute("href", "#content");
    skipLink.textContent = "Skip to main content";
    skipLi.appendChild(skipLink);
    doc.body.appendChild(skipLi);
    expect(shouldTranslateElement(skipLi)).toBe(false);

    // extractCleanText strips aria-hidden / tooltip / sr-only noise
    const headingWithHidden = doc.createElement("h2");
    const labelSpan = doc.createElement("span");
    labelSpan.textContent = "Releases";
    const counterSpan = doc.createElement("span");
    counterSpan.setAttribute("aria-hidden", "true");
    counterSpan.textContent = "170";
    const srCounter = doc.createElement("span");
    srCounter.className = "sr-only";
    srCounter.textContent = "(170)";
    headingWithHidden.appendChild(labelSpan);
    headingWithHidden.appendChild(counterSpan);
    headingWithHidden.appendChild(srCounter);
    expect(extractCleanText(headingWithHidden)).toBe("Releases");

    // Table cells: ordinary tables qualify (even outside main/article); short headers >=2 chars qualify;
    // numeric/filename/relative-time/grid/file-tree cells stay skipped.
    const outsideTable = doc.createElement("table");
    const outsideRow = doc.createElement("tr");
    const outsideTd = makeTextElement(
      doc,
      "Concise table value",
      "td",
      outsideRow,
    );
    const numericTh = makeTextElement(doc, "2026", "th", outsideRow);
    outsideTable.appendChild(outsideRow);
    doc.body.appendChild(outsideTable);
    expect(shouldTranslateElement(outsideTd)).toBe(true);
    expect(shouldTranslateElement(numericTh)).toBe(false);

    const article = doc.createElement("article");
    const proseTable = doc.createElement("table");
    const proseRow = doc.createElement("tr");
    const proseTh = makeTextElement(doc, "JavaScript", "th", proseRow);
    const proseTd = makeTextElement(
      doc,
      "Object-oriented with dynamic properties added at runtime.",
      "td",
      proseRow,
    );
    const fileTd = makeTextElement(doc, "tsconfig.build.json", "td", proseRow);
    proseTable.appendChild(proseRow);
    article.appendChild(proseTable);

    const gridTable = doc.createElement("table");
    gridTable.setAttribute("role", "grid");
    const gridRow = doc.createElement("tr");
    const gridTd = makeTextElement(
      doc,
      "Clarify when requests are retried in the docs.",
      "td",
      gridRow,
    );
    gridTable.appendChild(gridRow);
    article.appendChild(gridTable);

    const dirTable = doc.createElement("table");
    const dirRow = doc.createElement("tr");
    const dirTd = makeTextElement(
      doc,
      "Clarify when requests are retried in the docs.",
      "td",
      dirRow,
    );
    const relTime = doc.createElement("relative-time");
    relTime.textContent = "2 weeks ago";
    dirRow.appendChild(relTime);
    dirTable.appendChild(dirRow);
    article.appendChild(dirTable);

    doc.body.appendChild(article);
    expect(shouldTranslateElement(proseTh)).toBe(true);
    expect(shouldTranslateElement(proseTd)).toBe(true);
    expect(shouldTranslateElement(fileTd)).toBe(false);
    expect(shouldTranslateElement(gridTd)).toBe(false);
    expect(shouldTranslateElement(dirTd)).toBe(false);

    // HN titleline outside <main> still qualifies.
    const titleLine = makeTextElement(
      doc,
      "Frontier AI arrives in laptop-sized open models",
      "span",
    );
    titleLine.className = "titleline";
    expect(shouldTranslateElement(titleLine)).toBe(true);

    // SPA leaf div/span candidates and nested wrapper deduplication
    const spaDoc = createDomStub();
    const wrapper = spaDoc.createElement("div");
    const leafDiv = makeTextElement(
      spaDoc,
      "Modern single-page apps render text in plain div elements.",
      "div",
      wrapper,
    );
    const inlineSpan = makeTextElement(
      spaDoc,
      "Nested span inside already-selected leaf div.",
      "span",
      leafDiv,
    );
    const shortDiv = makeTextElement(spaDoc, "Too short", "div", wrapper);
    const identDiv = makeTextElement(
      spaDoc,
      "my_package.sub_module.handler",
      "div",
      wrapper,
    );
    const header = spaDoc.createElement("header");
    const navBarDiv = spaDoc.createElement("div");
    const navLink = makeTextElement(spaDoc, "Documentation", "a", navBarDiv);
    navLink.setAttribute("href", "/docs");
    header.appendChild(navBarDiv);
    const toolbar = spaDoc.createElement("div");
    toolbar.setAttribute("role", "toolbar");
    const toolbarDiv = makeTextElement(
      spaDoc,
      "Formatting toolbar button label",
      "div",
      toolbar,
    );
    spaDoc.body.appendChild(wrapper);
    spaDoc.body.appendChild(header);
    spaDoc.body.appendChild(toolbar);

    const collected = collectTranslatableElements(spaDoc);
    expect(collected).toContain(leafDiv);
    expect(collected).not.toContain(wrapper);
    expect(collected).not.toContain(inlineSpan);
    expect(collected).not.toContain(shortDiv);
    expect(collected).not.toContain(identDiv);
    expect(collected).not.toContain(navBarDiv);
    expect(collected).not.toContain(toolbarDiv);

    // computeTextSignature detects changes deterministically.
    expect(computeTextSignature("Hello world")).toBe(
      computeTextSignature("  Hello world  "),
    );
    expect(computeTextSignature("Hello world")).not.toBe(
      computeTextSignature("Hello planet"),
    );
  });

  test("splitLongSegment splits >3000-char paragraphs losslessly at sentence boundaries", () => {
    expect(MAX_SEGMENT_CHARS).toBe(3000);
    const sentences = Array.from(
      { length: 150 },
      (_, index) =>
        `Sentence number ${index + 1} contains enough words for lossless splitting. `,
    ).join("");
    expect(sentences.length).toBeGreaterThan(3000);
    const chunks = splitLongSegment(sentences, 3000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(sentences);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(chunk.length).toBeLessThanOrEqual(3000);
    }
  });
});
