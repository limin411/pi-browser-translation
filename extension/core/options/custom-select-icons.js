const SVG_NS = "http://www.w3.org/2000/svg";

export function clearChildren(node) {
  while (node?.children && node.children.length > 0) {
    node.removeChild(node.children[node.children.length - 1]);
  }
}

function createSvg(doc, viewBox, paths, className) {
  const createEl =
    typeof doc.createElementNS === "function"
      ? (tag) => doc.createElementNS(SVG_NS, tag)
      : (tag) => doc.createElement(tag);
  const svg = createEl("svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  for (const def of paths) {
    const node = createEl(def.tag || "path");
    for (const [k, v] of Object.entries(def.attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

export function createChevronIcon(doc) {
  return createSvg(
    doc,
    "0 0 20 20",
    [{ tag: "path", attrs: { d: "M6 8l4 4 4-4" } }],
    "cselect-chevron-svg",
  );
}

export function createSearchIcon(doc) {
  return createSvg(
    doc,
    "0 0 20 20",
    [
      { tag: "circle", attrs: { cx: "9", cy: "9", r: "5.5" } },
      { tag: "path", attrs: { d: "M13.2 13.2L16.5 16.5" } },
    ],
    "cselect-search-svg",
  );
}

export function createClearIcon(doc) {
  return createSvg(
    doc,
    "0 0 20 20",
    [{ tag: "path", attrs: { d: "M6 6l8 8M14 6l-8 8" } }],
    "cselect-clear-svg",
  );
}

export function createCheckIcon(doc) {
  return createSvg(
    doc,
    "0 0 20 20",
    [{ tag: "path", attrs: { d: "M4.5 10.5l3.5 3.5 7.5-8" } }],
    "cselect-check-svg",
  );
}

export function createPlusIcon(doc) {
  return createSvg(
    doc,
    "0 0 20 20",
    [{ tag: "path", attrs: { d: "M10 4.5v11M4.5 10h11" } }],
    "cselect-plus-svg",
  );
}
