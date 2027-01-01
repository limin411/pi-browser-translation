import {
  clearChildren,
  createCheckIcon,
  createPlusIcon,
} from "./custom-select-icons.js";

export function scoreOptionMatch(option, queryLower) {
  const val = String(option.value ?? "").toLowerCase();
  const label = String(option.label ?? "").toLowerCase();
  const sub = String(option.sublabel ?? "").toLowerCase();
  const extra = String(option.searchText ?? "").toLowerCase();
  const group = String(option.groupLabel ?? "").toLowerCase();

  if (val === queryLower || label === queryLower) return 0;
  if (val.startsWith(queryLower) || label.startsWith(queryLower)) return 1;
  if (val.includes(queryLower) || label.includes(queryLower)) return 2;
  if (sub.includes(queryLower) || extra.includes(queryLower)) return 3;
  if (group.includes(queryLower)) return 4;
  return -1;
}

export function buildTagPill(doc, tag) {
  const pill = doc.createElement("span");
  pill.className = tag.tone ? `cselect-tag is-${tag.tone}` : "cselect-tag";
  pill.textContent = String(tag.text ?? "");
  return pill;
}

export function renderTriggerContent({
  doc,
  valueText,
  triggerTags,
  matched,
  customDisplay,
  placeholder,
}) {
  clearChildren(triggerTags);
  if (matched) {
    valueText.textContent = matched.triggerLabel || matched.label;
    valueText.classList?.remove?.("is-placeholder");
    const tags = matched.triggerTags ?? matched.tags ?? [];
    for (const tag of tags) {
      triggerTags.appendChild(buildTagPill(doc, tag));
    }
    return;
  }
  if (customDisplay) {
    valueText.textContent = customDisplay.label;
    valueText.classList?.remove?.("is-placeholder");
    for (const tag of customDisplay.tags ?? []) {
      triggerTags.appendChild(buildTagPill(doc, tag));
    }
    return;
  }
  valueText.textContent = placeholder;
  valueText.classList?.add?.("is-placeholder");
}

export function renderFooterAction({ doc, footerEl, footerAction, onTrigger }) {
  clearChildren(footerEl);
  if (!footerAction) {
    footerEl.setAttribute("hidden", "");
    footerEl.hidden = true;
    return;
  }
  footerEl.removeAttribute?.("hidden");
  footerEl.hidden = false;

  const btn = doc.createElement("button");
  btn.setAttribute("type", "button");
  btn.className = footerAction.active
    ? "cselect-footer-btn is-active"
    : "cselect-footer-btn";
  btn.setAttribute("data-footer-action", "true");
  if (footerAction.value) {
    btn.setAttribute("data-option-value", footerAction.value);
  }

  const iconWrap = doc.createElement("span");
  iconWrap.className = "cselect-footer-icon";
  iconWrap.appendChild(createPlusIcon(doc));

  const labelSpan = doc.createElement("span");
  labelSpan.className = "cselect-footer-label";
  labelSpan.textContent = footerAction.label;

  btn.appendChild(iconWrap);
  btn.appendChild(labelSpan);

  if (footerAction.active) {
    const checkWrap = doc.createElement("span");
    checkWrap.className = "cselect-check";
    checkWrap.appendChild(createCheckIcon(doc));
    btn.appendChild(checkWrap);
  }

  btn.addEventListener("click", () => {
    onTrigger?.(footerAction);
  });

  footerEl.appendChild(btn);
}

export function scrollOptionIntoView(listEl, optionEl, center = false) {
  if (!optionEl || !listEl) return;
  if (
    typeof optionEl.offsetTop === "number" &&
    typeof optionEl.offsetHeight === "number" &&
    typeof listEl.clientHeight === "number" &&
    listEl.clientHeight > 0
  ) {
    const pad = 6;
    const top = optionEl.offsetTop;
    const height = optionEl.offsetHeight;
    const viewHeight = listEl.clientHeight;
    if (center) {
      const target = top - Math.max(0, (viewHeight - height) / 2);
      listEl.scrollTop = Math.max(0, target);
      return;
    }
    const viewTop = listEl.scrollTop;
    const viewBottom = viewTop + viewHeight;
    if (top - pad < viewTop) {
      listEl.scrollTop = Math.max(0, top - pad);
    } else if (top + height + pad > viewBottom) {
      listEl.scrollTop = Math.max(0, top + height + pad - viewHeight);
    }
    return;
  }
  if (typeof optionEl.scrollIntoView === "function") {
    try {
      optionEl.scrollIntoView({ block: "nearest" });
    } catch {
      // Ignore in environments where scrollIntoView options are unsupported.
    }
  }
}

export function populateSelectList({
  doc,
  listEl,
  idPrefix,
  options,
  query,
  selectedValue,
  customDisplay,
  emptyText,
  resolveCustomCreate,
}) {
  clearChildren(listEl);
  const visibleEntries = [];
  const trimmedQuery = query.trim();
  const queryLower = trimmedQuery.toLowerCase();

  let filtered;
  if (!queryLower) {
    filtered = options;
  } else {
    const scored = [];
    for (let i = 0; i < options.length; i += 1) {
      const opt = options[i];
      const score = scoreOptionMatch(opt, queryLower);
      if (score >= 0) scored.push({ opt, score, order: i });
    }
    const hasGroups = options.some((opt) => Boolean(opt.group));
    if (!hasGroups) {
      scored.sort((a, b) => a.score - b.score || a.order - b.order);
    }
    filtered = scored.map((item) => item.opt);
  }

  const useFragment = typeof doc.createDocumentFragment === "function";
  const container = useFragment ? doc.createDocumentFragment() : listEl;
  let lastGroup = null;
  let optionCounter = 0;

  for (const opt of filtered) {
    if (opt.group && opt.group !== lastGroup) {
      lastGroup = opt.group;
      if (opt.groupLabel) {
        const groupEl = doc.createElement("div");
        groupEl.className = "cselect-group-label";
        groupEl.setAttribute("role", "presentation");
        groupEl.textContent = opt.groupLabel;
        container.appendChild(groupEl);
      }
    }

    const itemIndex = optionCounter;
    optionCounter += 1;
    const optId = `${idPrefix}-opt-${itemIndex}`;
    const isSelected = !customDisplay && opt.value === selectedValue;

    const btn = doc.createElement("button");
    btn.setAttribute("type", "button");
    btn.setAttribute("id", optId);
    btn.setAttribute("role", "option");
    btn.setAttribute("tabindex", "-1");
    btn.setAttribute("data-option-value", opt.value);
    btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    btn.className = isSelected
      ? "cselect-option is-selected"
      : "cselect-option";

    const main = doc.createElement("span");
    main.className = "cselect-option-main";

    const labelEl = doc.createElement("span");
    labelEl.className = "cselect-option-label";
    labelEl.textContent = opt.label;
    main.appendChild(labelEl);

    if (opt.sublabel) {
      const subEl = doc.createElement("span");
      subEl.className = "cselect-option-sub";
      subEl.textContent = opt.sublabel;
      main.appendChild(subEl);
    }

    btn.appendChild(main);

    const aside = doc.createElement("span");
    aside.className = "cselect-option-aside";
    for (const tag of opt.tags ?? []) {
      aside.appendChild(buildTagPill(doc, tag));
    }
    const checkWrap = doc.createElement("span");
    checkWrap.className = "cselect-check";
    if (isSelected) {
      checkWrap.appendChild(createCheckIcon(doc));
    }
    aside.appendChild(checkWrap);
    btn.appendChild(aside);

    const entry = { kind: "option", id: optId, el: btn, option: opt };
    btn.setAttribute("data-entry-index", String(itemIndex));
    visibleEntries.push(entry);
    container.appendChild(btn);
  }

  if (trimmedQuery && resolveCustomCreate) {
    const exactExists = options.some(
      (opt) => opt.value.toLowerCase() === queryLower,
    );
    if (!exactExists) {
      const customSpec = resolveCustomCreate(trimmedQuery);
      if (customSpec?.createValue) {
        const itemIndex = optionCounter;
        optionCounter += 1;
        const optId = `${idPrefix}-opt-custom`;

        const btn = doc.createElement("button");
        btn.setAttribute("type", "button");
        btn.setAttribute("id", optId);
        btn.setAttribute("role", "option");
        btn.setAttribute("tabindex", "-1");
        btn.setAttribute("data-custom-create", "true");
        btn.setAttribute("data-option-value", customSpec.createValue);
        btn.setAttribute("aria-selected", "false");
        btn.className = "cselect-option cselect-option-create";

        const iconWrap = doc.createElement("span");
        iconWrap.className = "cselect-create-icon";
        iconWrap.appendChild(createPlusIcon(doc));

        const labelEl = doc.createElement("span");
        labelEl.className = "cselect-option-label";
        labelEl.textContent = customSpec.label;

        btn.appendChild(iconWrap);
        btn.appendChild(labelEl);

        const entry = {
          kind: "custom-create",
          id: optId,
          el: btn,
          createValue: customSpec.createValue,
        };
        btn.setAttribute("data-entry-index", String(itemIndex));
        visibleEntries.push(entry);
        container.appendChild(btn);
      }
    }
  }

  if (visibleEntries.length === 0) {
    const emptyEl = doc.createElement("div");
    emptyEl.className = "cselect-empty";
    emptyEl.textContent = emptyText;
    container.appendChild(emptyEl);
  }

  if (useFragment) {
    listEl.appendChild(container);
  }

  return { visibleEntries, trimmedQuery };
}
