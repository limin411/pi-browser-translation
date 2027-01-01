import { describe, expect, test } from "bun:test";
import {
  collectTranslatableElements,
  computeTextSignature,
  extractCleanText,
  extractTaggedBlock,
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
    ).toBe(true);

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
    ).toBe(true);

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

  test("translates breadcrumbs, TOC, outline, and sidebar navigation conservatively while skipping primary chrome and controls", () => {
    const doc = createDomStub();

    const breadcrumbNav = doc.createElement("nav");
    breadcrumbNav.setAttribute("aria-label", "Breadcrumb");
    const breadcrumbList = doc.createElement("ol");
    breadcrumbNav.appendChild(breadcrumbList);
    const homeCrumb = makeTextElement(doc, "Home", "li", breadcrumbList);
    const homeLink = doc.createElement("a");
    homeLink.setAttribute("href", "/");
    homeLink.textContent = "Home";
    homeCrumb.textContent = "";
    homeCrumb.appendChild(homeLink);
    const apiCrumb = makeTextElement(doc, "API", "li", breadcrumbList);
    const separatorCrumb = makeTextElement(doc, "/", "li", breadcrumbList);
    doc.body.appendChild(breadcrumbNav);
    expect(shouldTranslateElement(homeCrumb)).toBe(true);
    expect(shouldTranslateElement(apiCrumb)).toBe(true);
    expect(shouldTranslateElement(separatorCrumb)).toBe(false);

    const tocNav = doc.createElement("nav");
    tocNav.setAttribute("aria-label", "Table of contents");
    const tocItem = makeTextElement(doc, "Getting Started", "li", tocNav);
    doc.body.appendChild(tocNav);
    expect(shouldTranslateElement(tocItem)).toBe(true);

    const tocDiv = doc.createElement("div");
    tocDiv.className = "toc-container";
    const tocAnchor = doc.createElement("a");
    tocAnchor.setAttribute("href", "#intro");
    tocAnchor.textContent = "Overview";
    tocDiv.appendChild(tocAnchor);
    doc.body.appendChild(tocDiv);
    expect(shouldTranslateElement(tocAnchor)).toBe(true);

    const outlineDiv = doc.createElement("div");
    outlineDiv.className = "outline";
    const outlineItem = makeTextElement(doc, "Overview", "li", outlineDiv);
    doc.body.appendChild(outlineDiv);
    expect(shouldTranslateElement(outlineItem)).toBe(true);

    const sidebar = doc.createElement("aside");
    sidebar.className = "docs-sidebar";
    const sideNav = doc.createElement("div");
    sideNav.className = "sidebar-nav";
    const sideAnchor = doc.createElement("a");
    sideAnchor.setAttribute("href", "/guide");
    sideAnchor.textContent = "Guide";
    sideNav.appendChild(sideAnchor);
    sidebar.appendChild(sideNav);
    doc.body.appendChild(sidebar);
    expect(shouldTranslateElement(sideAnchor)).toBe(true);

    const docsNav = doc.createElement("nav");
    docsNav.className = "docs-nav";
    const docsLink = doc.createElement("a");
    docsLink.setAttribute("href", "/docs");
    docsLink.textContent = "Docs";
    docsNav.appendChild(docsLink);
    doc.body.appendChild(docsNav);
    expect(shouldTranslateElement(docsLink)).toBe(true);

    // Semantic sidebar/documentation navs (including underscore tokens and nested inner navs).
    const plainSidebarNav = doc.createElement("nav");
    plainSidebarNav.className = "sidebar";
    plainSidebarNav.setAttribute("aria-label", "Documentation");
    const areaList = doc.createElement("ul");
    const areaItem = doc.createElement("li");
    const areaLink = makeTextElement(doc, "Guides", "a", areaItem);
    areaLink.setAttribute("href", "guides/index.html");
    const areaCount = makeTextElement(doc, "39", "span", areaItem);
    areaCount.className = "count";
    areaList.appendChild(areaItem);
    plainSidebarNav.appendChild(areaList);
    doc.body.appendChild(plainSidebarNav);
    expect(shouldTranslateElement(areaItem)).toBe(true);

    // Lowercase SVG tagName (as returned by real browser SVG namespace elements) emits a <vN/> slot.
    const svgItem = doc.createElement("li");
    svgItem.nodeType = 1;
    const svgLink = doc.createElement("a");
    svgLink.nodeType = 1;
    svgLink.setAttribute("href", "https://example.com/community");
    const svgIcon = doc.createElement("svg");
    svgIcon.nodeType = 1;
    svgIcon.tagName = "svg";
    svgIcon.setAttribute("aria-hidden", "true");
    const communityText = { nodeType: 3, nodeValue: "Community" };
    Object.defineProperty(svgLink, "childNodes", {
      value: [svgIcon, communityText],
      configurable: true,
    });
    Object.defineProperty(svgLink, "textContent", {
      get: () => "Community",
      configurable: true,
    });
    Object.defineProperty(svgItem, "childNodes", {
      value: [svgLink],
      configurable: true,
    });
    Object.defineProperty(svgItem, "textContent", {
      get: () => "Community",
      configurable: true,
    });
    svgItem.appendChild(svgLink);
    const svgTagged = extractTaggedBlock(svgItem);
    expect(svgTagged.sendText).toBe("<i0><v1/>Community</i0>");
    expect(svgTagged.slots?.length).toBe(2);

    const underscoreNav = doc.createElement("div");
    underscoreNav.className = "docs_sidebar_list";
    const underscoreLink = makeTextElement(
      doc,
      "Changelog",
      "a",
      underscoreNav,
    );
    doc.body.appendChild(underscoreNav);
    expect(shouldTranslateElement(underscoreLink)).toBe(true);

    const nestedSidebar = doc.createElement("aside");
    nestedSidebar.className = "docs-sidebar";
    const innerNav = doc.createElement("nav");
    innerNav.setAttribute("aria-label", "Reference navigation");
    const innerLink = makeTextElement(doc, "Scene types", "a", innerNav);
    nestedSidebar.appendChild(innerNav);
    doc.body.appendChild(nestedSidebar);
    expect(shouldTranslateElement(innerLink)).toBe(true);

    const nonNavSidebarDiv = doc.createElement("div");
    nonNavSidebarDiv.className = "sidebar";
    const nonNavShort = makeTextElement(doc, "Ad", "div", nonNavSidebarDiv);
    doc.body.appendChild(nonNavSidebarDiv);
    expect(shouldTranslateElement(nonNavShort)).toBe(false);

    // Same-language navigation labels skip normally.
    const chineseCrumb = makeTextElement(
      doc,
      "这是中文导航标题内容",
      "li",
      breadcrumbList,
    );
    expect(
      shouldTranslateElement(chineseCrumb, {
        targetLang: "Simplified Chinese",
      }),
    ).toBe(false);

    // Header primary nav translates (excluding hidden ancestors, controls, and pagination).
    const header = doc.createElement("header");
    const headerNav = doc.createElement("nav");
    headerNav.setAttribute("aria-label", "Main navigation");
    const headerList = doc.createElement("ul");
    headerNav.appendChild(headerList);
    const headerItem = makeTextElement(doc, "Documentation", "li", headerList);
    const headerDropdown = doc.createElement("details");
    const headerSummary = makeTextElement(
      doc,
      "Product",
      "summary",
      headerDropdown,
    );
    headerNav.appendChild(headerDropdown);
    header.appendChild(headerNav);
    const hiddenHeaderMenu = doc.createElement("details");
    hiddenHeaderMenu.className = "menu";
    const hiddenHeaderNav = doc.createElement("nav");
    hiddenHeaderNav.setAttribute("aria-label", "Main (menu)");
    const hiddenHeaderItem = makeTextElement(
      doc,
      "Mobile Menu",
      "li",
      hiddenHeaderNav,
    );
    hiddenHeaderMenu.appendChild(hiddenHeaderNav);
    header.appendChild(hiddenHeaderMenu);
    const headerDocsNav = doc.createElement("nav");
    headerDocsNav.className = "docs-nav";
    const headerDocsLink = makeTextElement(doc, "Docs", "a", headerDocsNav);
    header.appendChild(headerDocsNav);
    doc.body.appendChild(header);
    expect(shouldTranslateElement(headerItem)).toBe(true);
    expect(shouldTranslateElement(headerSummary)).toBe(true);
    expect(shouldTranslateElement(headerDocsLink)).toBe(true);
    expect(
      shouldTranslateElement(hiddenHeaderItem, {
        getComputedStyle: (el) =>
          el === hiddenHeaderMenu ? { display: "none" } : { display: "block" },
      }),
    ).toBe(false);

    // Footer nav and standalone unrecognized nav remain skipped.
    const footer = doc.createElement("footer");
    const footerNav = doc.createElement("nav");
    footerNav.setAttribute("aria-label", "Table of contents");
    const footerItem = makeTextElement(doc, "Privacy Policy", "li", footerNav);
    footer.appendChild(footerNav);
    doc.body.appendChild(footer);
    expect(shouldTranslateElement(footerItem)).toBe(false);

    const genericNav = doc.createElement("nav");
    const genericItem = makeTextElement(
      doc,
      "Product Features",
      "li",
      genericNav,
    );
    doc.body.appendChild(genericNav);
    expect(shouldTranslateElement(genericItem)).toBe(false);

    // Pagination, menus, toolbars, tablists, and button controls stay skipped even in recognized nav containers.
    const pagination = doc.createElement("div");
    pagination.className = "pagination";
    expect(
      shouldTranslateElement(
        makeTextElement(doc, "Next Page", "li", pagination),
      ),
    ).toBe(false);
    const ariaPagination = doc.createElement("nav");
    ariaPagination.setAttribute("aria-label", "Pagination");
    expect(
      shouldTranslateElement(
        makeTextElement(doc, "Page Two", "li", ariaPagination),
      ),
    ).toBe(false);

    const navPagination = doc.createElement("nav");
    navPagination.setAttribute("aria-label", "Table of contents");
    const pagerList = doc.createElement("ol");
    pagerList.className = "pagination";
    navPagination.appendChild(pagerList);
    doc.body.appendChild(navPagination);
    expect(
      shouldTranslateElement(
        makeTextElement(doc, "Next Page", "li", pagerList),
      ),
    ).toBe(false);

    const menu = doc.createElement("div");
    menu.setAttribute("role", "menu");
    const menuLink = doc.createElement("a");
    menuLink.textContent = "Settings";
    menu.appendChild(menuLink);
    doc.body.appendChild(menu);
    expect(shouldTranslateElement(menuLink)).toBe(false);

    const toolbar = doc.createElement("div");
    toolbar.setAttribute("role", "toolbar");
    const toolbarItem = makeTextElement(doc, "Formatting", "li", toolbar);
    doc.body.appendChild(toolbar);
    expect(shouldTranslateElement(toolbarItem)).toBe(false);

    const tablist = doc.createElement("div");
    tablist.setAttribute("role", "tablist");
    const tabItem = makeTextElement(doc, "Details", "li", tablist);
    doc.body.appendChild(tablist);
    expect(shouldTranslateElement(tabItem)).toBe(false);

    const controlNav = doc.createElement("nav");
    controlNav.className = "sidebar-nav";
    const buttonLi = doc.createElement("li");
    const button = doc.createElement("button");
    button.textContent = "Collapse";
    buttonLi.appendChild(button);
    controlNav.appendChild(buttonLi);
    const roleButton = doc.createElement("a");
    roleButton.setAttribute("role", "button");
    roleButton.textContent = "Copy Link";
    controlNav.appendChild(roleButton);
    const componentButton = doc.createElement("a");
    componentButton.setAttribute("data-component", "Button");
    componentButton.textContent = "Star 15k";
    controlNav.appendChild(componentButton);
    const prevLink = doc.createElement("a");
    prevLink.setAttribute("rel", "prev");
    prevLink.textContent = "Previous Chapter";
    controlNav.appendChild(prevLink);
    const skipLink = doc.createElement("a");
    skipLink.setAttribute("href", "#main");
    skipLink.textContent = "Skip to main content";
    controlNav.appendChild(skipLink);
    doc.body.appendChild(controlNav);
    expect(shouldTranslateElement(buttonLi)).toBe(false);
    expect(shouldTranslateElement(button)).toBe(true);
    expect(shouldTranslateElement(roleButton)).toBe(true);
    expect(shouldTranslateElement(componentButton)).toBe(true);
    expect(shouldTranslateElement(prevLink)).toBe(false);
    expect(shouldTranslateElement(skipLink)).toBe(false);

    // Collection includes standalone nav anchors/labels but never double-selects li + inner anchor.
    const collectDoc = createDomStub();
    const nav = collectDoc.createElement("nav");
    nav.setAttribute("aria-label", "Breadcrumb");
    const ol = collectDoc.createElement("ol");
    const li = makeTextElement(collectDoc, "", "li", ol);
    const liLink = collectDoc.createElement("a");
    liLink.textContent = "Home";
    li.appendChild(liLink);
    nav.appendChild(ol);
    const toc = collectDoc.createElement("div");
    toc.className = "toc";
    const standalone = collectDoc.createElement("a");
    standalone.textContent = "Guide";
    toc.appendChild(standalone);
    collectDoc.body.appendChild(nav);
    collectDoc.body.appendChild(toc);
    const collected = collectTranslatableElements(collectDoc);
    expect(collected).toContain(li);
    expect(collected).not.toContain(liLink);
    expect(collected).toContain(standalone);
    expect(collected).not.toContain(toc);
  });

  test("translates table cells with nested wrapper containers and short or hyphenated span labels", () => {
    const doc = createDomStub();
    const textNode = (value: string) => ({ nodeType: 3, nodeValue: value });
    const withChildNodes = (el: any, nodes: any[]) => {
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        value: nodes,
        configurable: true,
      });
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes
            .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent))
            .join(""),
        configurable: true,
      });
      return el;
    };

    const table = doc.createElement("table");
    const row = doc.createElement("tr");
    table.appendChild(row);
    const td = makeTextElement(doc, "", "td", row);
    const wrapper = doc.createElement("div");
    wrapper.className = "flex flex-col gap-0.5";
    const span = doc.createElement("span");
    span.className = "text-sm";
    withChildNodes(span, [
      textNode(
        "pi model as provider/model or an Anthropic model ID; empty keeps the CLI default",
      ),
    ]);
    wrapper.appendChild(span);
    withChildNodes(wrapper, [span]);
    td.appendChild(wrapper);
    withChildNodes(td, [wrapper]);
    doc.body.appendChild(table);
    expect(shouldTranslateElement(td)).toBe(true);
    const tagged = extractTaggedBlock(td);
    expect(tagged.skip).toBe(false);
    expect(tagged.plainText).toContain("pi model as provider/model");
    expect(tagged.sendText).toBe(
      "<i0><c1>pi</c1> model as provider/model or an <c2>Anthropic</c2> model ID; empty keeps the CLI default</i0>",
    );
    expect(
      tagged.slots
        ?.filter((slot: any) => slot.kind === "c")
        .map((slot: any) => slot.text),
    ).toEqual(["pi", "Anthropic"]);

    const table2 = doc.createElement("table");
    const row2 = doc.createElement("tr");
    table2.appendChild(row2);
    const td2 = makeTextElement(doc, "", "td", row2);
    const wrapper2 = doc.createElement("div");
    wrapper2.className = "flex flex-col gap-0.5";
    const firstSpan = doc.createElement("span");
    firstSpan.className = "text-sm";
    withChildNodes(firstSpan, [
      textNode(
        "Thinking level (settings.json `defaultThinkingLevel`); empty keeps pi's default of medium",
      ),
    ]);
    const secondSpan = doc.createElement("span");
    secondSpan.className = "text-muted-foreground text-xs";
    withChildNodes(secondSpan, [
      textNode("Options: off, minimal, low, medium, high, xhigh, max"),
    ]);
    wrapper2.appendChild(firstSpan);
    wrapper2.appendChild(secondSpan);
    withChildNodes(wrapper2, [firstSpan, secondSpan]);
    td2.appendChild(wrapper2);
    withChildNodes(td2, [wrapper2]);
    doc.body.appendChild(table2);
    expect(shouldTranslateElement(td2)).toBe(true);
    const tagged2 = extractTaggedBlock(td2);
    expect(tagged2.skip).toBe(false);
    expect(tagged2.sendText).toContain("Thinking level");
    expect(tagged2.sendText).toContain("Options:");
    expect(tagged2.sendText).toContain("<c1>pi</c1>");
    expect(tagged2.slots?.length).toBe(3);

    const lastPushedWrap = doc.createElement("div");
    const lastPushed = makeTextElement(
      doc,
      "Last pushed",
      "span",
      lastPushedWrap,
    );
    const type = makeTextElement(doc, "Type", "span");
    const workload = makeTextElement(doc, "WORKLOAD", "span");
    const multiPlatform = makeTextElement(doc, "Multi-platform", "span");
    const shortDiv = makeTextElement(doc, "Too short", "div");
    const identSpan = makeTextElement(
      doc,
      "my_package.sub_module.handler",
      "span",
    );
    const digest = makeTextElement(
      doc,
      "sha256:80647ffa5b36b0b2a92e03441f965fd9f49e7631eb69926e6dfb00eee5a1463a",
      "p",
    );
    doc.body.appendChild(lastPushedWrap);
    expect(shouldTranslateElement(lastPushed)).toBe(true);
    expect(shouldTranslateElement(type)).toBe(true);
    expect(shouldTranslateElement(workload)).toBe(true);
    expect(shouldTranslateElement(multiPlatform)).toBe(true);
    expect(shouldTranslateElement(shortDiv)).toBe(false);
    expect(shouldTranslateElement(identSpan)).toBe(false);
    expect(shouldTranslateElement(digest)).toBe(false);
    const collected = collectTranslatableElements(doc);
    expect(collected).toContain(lastPushed);
    expect(collected).toContain(type);
    expect(collected).toContain(workload);
    expect(collected).toContain(multiPlatform);
    expect(collected).not.toContain(shortDiv);
    expect(collected).not.toContain(identSpan);
  });

  test("translates visible text buttons and button-like anchors while skipping empty and control-container buttons", () => {
    const doc = createDomStub();

    const search = makeTextElement(doc, "Search Docker Hub", "button");
    search.setAttribute("type", "button");
    const ok = makeTextElement(doc, "OK", "button");
    const iconOnly = doc.createElement("button");
    iconOnly.setAttribute("aria-label", "Copy to clipboard");
    const toolbar = doc.createElement("div");
    toolbar.setAttribute("role", "toolbar");
    const toolbarButton = makeTextElement(doc, "Bold", "button", toolbar);

    const actionItem = doc.createElement("li");
    const actionButton = makeTextElement(
      doc,
      "Show more details",
      "button",
      actionItem,
    );

    const roleButton = makeTextElement(doc, "Copy Link", "a");
    roleButton.setAttribute("role", "button");
    const componentButton = makeTextElement(doc, "Star 15k", "a");
    componentButton.setAttribute("data-component", "Button");

    const header = doc.createElement("header");
    const signIn = makeTextElement(doc, "Sign in", "a", header);
    signIn.setAttribute("href", "/login");
    const headerNav = doc.createElement("nav");
    const headerNavLink = makeTextElement(doc, "Docs", "a", headerNav);
    headerNavLink.setAttribute("href", "/docs");
    header.appendChild(headerNav);

    const footer = doc.createElement("footer");
    const cookies = makeTextElement(doc, "Cookies Settings", "button", footer);
    const footerNav = doc.createElement("nav");
    footerNav.setAttribute("aria-label", "Footer navigation");
    const footerNavButton = makeTextElement(doc, "Close", "button", footerNav);
    footer.appendChild(footerNav);

    const tablist = doc.createElement("div");
    tablist.setAttribute("role", "tablist");
    const tabButton = makeTextElement(doc, "Overview", "button", tablist);

    for (const el of [
      search,
      ok,
      iconOnly,
      toolbar,
      actionItem,
      roleButton,
      componentButton,
      header,
      footer,
      tablist,
    ]) {
      doc.body.appendChild(el);
    }

    expect(shouldTranslateElement(search)).toBe(true);
    expect(shouldTranslateElement(ok)).toBe(true);
    expect(shouldTranslateElement(iconOnly)).toBe(false);
    expect(shouldTranslateElement(toolbarButton)).toBe(false);
    expect(shouldTranslateElement(actionItem)).toBe(false);
    expect(shouldTranslateElement(actionButton)).toBe(true);
    expect(shouldTranslateElement(roleButton)).toBe(true);
    expect(shouldTranslateElement(componentButton)).toBe(true);
    expect(shouldTranslateElement(signIn)).toBe(true);
    expect(shouldTranslateElement(headerNavLink)).toBe(true);
    expect(shouldTranslateElement(cookies)).toBe(true);
    expect(shouldTranslateElement(footerNavButton)).toBe(false);
    expect(shouldTranslateElement(tabButton)).toBe(false);

    const collected = collectTranslatableElements(doc);
    const translatable = collected.filter((el) => shouldTranslateElement(el));
    expect(translatable).toContain(search);
    expect(translatable).toContain(ok);
    expect(translatable).toContain(actionButton);
    expect(translatable).toContain(roleButton);
    expect(translatable).toContain(componentButton);
    expect(translatable).toContain(signIn);
    expect(translatable).toContain(cookies);
    expect(translatable).not.toContain(iconOnly);
    expect(translatable).not.toContain(toolbarButton);
    expect(translatable).not.toContain(footerNavButton);
    expect(translatable).not.toContain(tabButton);
  });

  test("translates non-navigation footer directory content and buttons while skipping footer nav", () => {
    const doc = createDomStub();
    const footer = doc.createElement("footer");

    const whySection = doc.createElement("section");
    whySection.setAttribute("aria-labelledby", "footer-why-heading");
    const whyHeading = makeTextElement(doc, "Why", "h6", whySection);
    whyHeading.setAttribute("id", "footer-why-heading");
    const overview = makeTextElement(doc, "Overview", "a", whySection);
    overview.setAttribute("href", "https://www.docker.com/why-docker");
    const container = makeTextElement(
      doc,
      "What is a Container",
      "a",
      whySection,
    );
    container.setAttribute(
      "href",
      "https://www.docker.com/resources/what-container",
    );

    const productsSection = doc.createElement("section");
    const productsHeading = makeTextElement(
      doc,
      "Products",
      "h6",
      productsSection,
    );
    const desktop = makeTextElement(
      doc,
      "Docker Desktop",
      "a",
      productsSection,
    );
    desktop.setAttribute(
      "href",
      "https://www.docker.com/products/docker-desktop",
    );

    const copyright = makeTextElement(
      doc,
      "© 2026 Docker, Inc. All rights reserved.",
      "p",
      footer,
    );

    const footerNav = doc.createElement("nav");
    footerNav.setAttribute("aria-label", "Footer navigation");
    const navItem = makeTextElement(doc, "Privacy Policy", "li", footerNav);
    const footerButton = makeTextElement(doc, "Cookies Settings", "button");

    footer.appendChild(whySection);
    footer.appendChild(productsSection);
    footer.appendChild(footerNav);
    footer.appendChild(footerButton);
    doc.body.appendChild(footer);

    expect(shouldTranslateElement(whyHeading)).toBe(true);
    expect(shouldTranslateElement(overview)).toBe(true);
    expect(shouldTranslateElement(container)).toBe(true);
    expect(shouldTranslateElement(productsHeading)).toBe(true);
    expect(shouldTranslateElement(desktop)).toBe(false);
    expect(shouldTranslateElement(copyright)).toBe(true);
    expect(shouldTranslateElement(navItem)).toBe(false);
    expect(shouldTranslateElement(footerButton)).toBe(true);

    const collected = collectTranslatableElements(footer);
    expect(collected).toContain(overview);
    expect(collected).toContain(container);
    expect(collected).toContain(whyHeading);
    expect(collected).toContain(copyright);
    expect(collected.filter((el) => shouldTranslateElement(el))).not.toContain(
      desktop,
    );
    expect(collected.filter((el) => shouldTranslateElement(el))).not.toContain(
      navItem,
    );
    expect(collected).toContain(footerButton);
  });

  test("collects standalone content anchors and action buttons while skipping navigation and inline links", () => {
    const doc = createDomStub();
    const card = doc.createElement("div");
    makeTextElement(doc, "Try this kit heading", "h4", card);
    const cta = makeTextElement(doc, "Run this in a sandbox", "a", card);
    cta.setAttribute("href", "https://example.com/sandbox");

    const wrapper = doc.createElement("div");
    const more = makeTextElement(
      doc,
      "Learn more about docker sbx",
      "a",
      wrapper,
    );
    more.setAttribute("href", "https://example.com/docs");

    const soleWrap = doc.createElement("div");
    const sole = makeTextElement(
      doc,
      "Read the full configuration guide",
      "a",
      soleWrap,
    );
    sole.setAttribute("href", "/guide");

    const header = doc.createElement("header");
    const signIn = makeTextElement(doc, "Sign in", "a", header);
    signIn.setAttribute("href", "/login");
    const control = makeTextElement(doc, "Copy Link", "a");
    control.setAttribute("role", "button");

    const paragraph = doc.createElement("p");
    const inline = makeTextElement(doc, "official guide", "a", paragraph);
    inline.setAttribute("href", "/guide");

    doc.body.appendChild(card);
    doc.body.appendChild(wrapper);
    doc.body.appendChild(soleWrap);
    doc.body.appendChild(header);
    doc.body.appendChild(control);
    doc.body.appendChild(paragraph);

    expect(shouldTranslateElement(cta)).toBe(true);
    expect(shouldTranslateElement(more)).toBe(true);
    expect(shouldTranslateElement(sole)).toBe(true);
    expect(shouldTranslateElement(signIn)).toBe(true);
    expect(shouldTranslateElement(control)).toBe(true);

    const collected = collectTranslatableElements(doc);
    expect(collected).toContain(cta);
    expect(collected).toContain(more);
    expect(collected).toContain(sole);
    expect(collected).not.toContain(soleWrap);
    expect(collected).toContain(signIn);
    expect(collected).toContain(control);
    expect(collected).toContain(paragraph);
    expect(collected).not.toContain(inline);
  });

  test("skips standalone protected terms and preserves them inside mixed text via code slots", () => {
    const doc = createDomStub();
    const brandLink = makeTextElement(doc, "Docker Desktop", "a");
    brandLink.setAttribute(
      "href",
      "https://www.docker.com/products/docker-desktop",
    );
    const productHeading = makeTextElement(doc, "Kubernetes", "h6");
    const sentence = makeTextElement(
      doc,
      "Docker Desktop runs Kubernetes workloads.",
      "p",
    );
    doc.body.appendChild(brandLink);
    doc.body.appendChild(productHeading);
    doc.body.appendChild(sentence);

    expect(shouldTranslateElement(brandLink)).toBe(false);
    expect(shouldTranslateElement(productHeading)).toBe(false);
    expect(shouldTranslateElement(sentence)).toBe(true);
    const collected = collectTranslatableElements(doc).filter((el) =>
      shouldTranslateElement(el),
    );
    expect(collected).not.toContain(brandLink);
    expect(collected).not.toContain(productHeading);

    const textNode = (value: string) => ({ nodeType: 3, nodeValue: value });
    const withChildNodes = (el: any, nodes: any[]) => {
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        value: nodes,
        configurable: true,
      });
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes
            .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent))
            .join(""),
        configurable: true,
      });
      return el;
    };
    const mixed = withChildNodes(doc.createElement("p"), [
      textNode("Docker Desktop runs Kubernetes workloads."),
    ]);
    const res = extractTaggedBlock(mixed);
    expect(res.plainText).toBe("Docker Desktop runs Kubernetes workloads.");
    expect(res.sendText).toBe(
      "<c0>Docker Desktop</c0> runs <c1>Kubernetes</c1> workloads.",
    );
    expect(res.slots?.map((slot: any) => [slot.kind, slot.text])).toEqual([
      ["c", "Docker Desktop"],
      ["c", "Kubernetes"],
    ]);
    expect(res.skip).toBe(false);

    const onlyProtected = withChildNodes(doc.createElement("p"), [
      textNode("Docker Hub"),
    ]);
    expect(extractTaggedBlock(onlyProtected).skip).toBe(true);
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

  test("extractTaggedBlock serializes mixed inline nodes, skips plain spans, preserves single outer wrappers, skips pure code, and ignores literal placeholders", () => {
    const doc = createDomStub();
    const textNode = (v: string) => ({ nodeType: 3, nodeValue: v });
    const withChildNodes = (el: any, nodes: any[]) => {
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        value: nodes,
        configurable: true,
      });
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes
            .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent))
            .join(""),
        configurable: true,
      });
      return el;
    };

    // Mixed <p> with unstyled <span>, <strong>, <a>, <code>, <br>, <svg>
    const plainSpan = withChildNodes(doc.createElement("span"), [
      textNode("Read "),
    ]);
    const strong = withChildNodes(doc.createElement("strong"), [
      textNode("full"),
    ]);
    const link = withChildNodes(doc.createElement("a"), [textNode("docs")]);
    link.setAttribute("href", "https://example.com");
    const code = withChildNodes(doc.createElement("code"), [
      textNode("pebbles"),
    ]);
    const br = withChildNodes(doc.createElement("br"), []);
    const svg = withChildNodes(doc.createElement("svg"), []);
    svg.setAttribute("aria-hidden", "true");
    const p = withChildNodes(doc.createElement("p"), [
      plainSpan,
      strong,
      textNode(" "),
      link,
      textNode(" "),
      code,
      br,
      svg,
    ]);
    const mixed = extractTaggedBlock(p);
    expect(mixed.skip).toBe(false);
    expect(mixed.sendText).toBe(
      "Read <i0>full</i0> <i1>docs</i1> <c2>pebbles</c2><v3/><v4/>",
    );
    expect(mixed.slots?.map((s: any) => s.kind)).toEqual([
      "i",
      "i",
      "c",
      "v",
      "v",
    ]);

    // Single outer wrapper <td><a>Scattered Pebbles</a></td> leaves slots null
    const singleLink = withChildNodes(doc.createElement("a"), [
      textNode("Scattered Pebbles"),
    ]);
    singleLink.setAttribute("href", "/demo");
    const singleTd = withChildNodes(doc.createElement("td"), [singleLink]);
    expect(extractTaggedBlock(singleTd)).toEqual({
      plainText: "Scattered Pebbles",
      sendText: "Scattered Pebbles",
      slots: null,
      skip: false,
    });

    // Pure-code cell <td><code>GRP-rocks</code> → <code>GRP-pebble</code></td> skips translation
    const c1 = withChildNodes(doc.createElement("code"), [
      textNode("GRP-rocks"),
    ]);
    const c2 = withChildNodes(doc.createElement("code"), [
      textNode("GRP-pebble"),
    ]);
    const pureTd = withChildNodes(doc.createElement("td"), [
      c1,
      textNode(" → "),
      c2,
    ]);
    expect(extractTaggedBlock(pureTd).skip).toBe(true);

    // Literal <i0> in source text falls back safely to plain text
    const literalP = withChildNodes(doc.createElement("p"), [
      textNode("Use placeholder <i0> carefully "),
      withChildNodes(doc.createElement("strong"), [textNode("now")]),
    ]);
    const literalRes = extractTaggedBlock(literalP);
    expect(literalRes.slots).toBeNull();
    expect(literalRes.sendText).toBe(literalRes.plainText);
  });

  test("extractTaggedBlock keeps unsafe embeds and custom elements as non-cloned keep slots", () => {
    const doc = createDomStub();
    const textNode = (value: string) => ({ nodeType: 3, nodeValue: value });
    const withChildNodes = (el: any, nodes: any[]) => {
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        value: nodes,
        configurable: true,
      });
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes
            .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent))
            .join(""),
        configurable: true,
      });
      return el;
    };

    for (const unsafeTag of [
      "iframe",
      "input",
      "button",
      "select",
      "textarea",
      "video",
      "canvas",
      "progress",
      "meter",
      "slot",
      "my-widget",
    ]) {
      const strong = withChildNodes(doc.createElement("strong"), [
        textNode("Lead"),
      ]);
      const unsafe = withChildNodes(doc.createElement(unsafeTag), [
        textNode("embed"),
      ]);
      const p = withChildNodes(doc.createElement("p"), [
        strong,
        textNode(" before "),
        unsafe,
        textNode(" after text."),
      ]);
      const res = extractTaggedBlock(p);
      expect(res.skip).toBe(false);
      expect(res.plainText).toBe("Lead before after text.");
      expect(res.sendText).toBe("<i0>Lead</i0> before <v1/> after text.");
      expect(res.slots).toEqual([
        { kind: "i", node: strong, emitted: true },
        { kind: "v", node: unsafe, emitted: true, keep: true },
      ]);
    }

    // Container holding only a protected element is skipped via extractBlockText(el, true).
    const onlyBtn = withChildNodes(doc.createElement("button"), [
      textNode("Submit"),
    ]);
    const onlyBtnP = withChildNodes(doc.createElement("p"), [onlyBtn]);
    expect(shouldTranslateElement(onlyBtnP)).toBe(false);
    expect(shouldTranslateElement(onlyBtn)).toBe(true);

    // Role-based interactive controls are also kept intact and excluded from own text.
    const switchEl = withChildNodes(doc.createElement("span"), [
      textNode("On"),
    ]);
    switchEl.setAttribute("role", "switch");
    const switchP = withChildNodes(doc.createElement("p"), [
      textNode("Dark mode "),
      switchEl,
      textNode(" enabled"),
    ]);
    const switchRes = extractTaggedBlock(switchP);
    expect(switchRes.plainText).toBe("Dark mode enabled");
    expect(switchRes.sendText).toBe("Dark mode <v0/> enabled");
    expect(switchRes.slots).toEqual([
      { kind: "v", node: switchEl, emitted: true, keep: true },
    ]);

    // Button wrapped in a plain element keeps the wrapper untouched as a top-level keep slot.
    const innerBtn = withChildNodes(doc.createElement("button"), [
      textNode("Copy"),
    ]);
    const actionWrap = withChildNodes(doc.createElement("span"), [innerBtn]);
    const li = withChildNodes(doc.createElement("li"), [
      textNode("Useful guide "),
      actionWrap,
      textNode(" details"),
    ]);
    const liRes = extractTaggedBlock(li);
    expect(liRes.plainText).toBe("Useful guide details");
    expect(liRes.sendText).toBe("Useful guide <v0/> details");
    expect(liRes.slots).toEqual([
      { kind: "v", node: actionWrap, emitted: true, keep: true },
    ]);
  });

  test("shouldTranslateElement skips contenteditable empty and plaintext-only while allowing false", () => {
    const doc = createDomStub();
    const longEn = "Editable content check paragraph for translation rules.";

    for (const mode of ["", "plaintext-only"]) {
      const editor = doc.createElement("div");
      editor.setAttribute("contenteditable", mode);
      const p = doc.createElement("p");
      p.textContent = longEn;
      editor.appendChild(p);
      doc.body.appendChild(editor);
      expect(shouldTranslateElement(p)).toBe(false);
    }

    const readonlyBox = doc.createElement("div");
    readonlyBox.setAttribute("contenteditable", "false");
    const pAllowed = doc.createElement("p");
    pAllowed.textContent = longEn;
    readonlyBox.appendChild(pAllowed);
    doc.body.appendChild(readonlyBox);
    expect(shouldTranslateElement(pAllowed)).toBe(true);
  });

  test("splitLongSegment never splits UTF-16 surrogate pairs across chunk boundaries", () => {
    const max = 20;
    const prefix = "a".repeat(max - 1);
    const input = `${prefix}😀bcdefghij`;
    const chunks = splitLongSegment(input, max);
    expect(chunks.join("")).toBe(input);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(max);
      const lastCode = chunk.charCodeAt(chunk.length - 1);
      const firstCode = chunk.charCodeAt(0);
      expect(lastCode >= 0xd800 && lastCode <= 0xdbff).toBe(false);
      expect(firstCode >= 0xdc00 && firstCode <= 0xdfff).toBe(false);
    }
  });
});
