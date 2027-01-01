import {
  clearChildren,
  createChevronIcon,
  createClearIcon,
  createSearchIcon,
} from "./options/custom-select-icons.js";
import {
  populateSelectList,
  renderFooterAction,
  renderTriggerContent,
  scrollOptionIntoView,
} from "./options/custom-select-view.js";

const openRegistry = new WeakMap();

function getRegistry(doc) {
  if (!doc || typeof doc !== "object") return null;
  let set = openRegistry.get(doc);
  if (!set) {
    set = new Set();
    openRegistry.set(doc, set);
  }
  return set;
}

function isInside(container, target) {
  if (!container || !target) return false;
  if (typeof container.contains === "function") {
    return container.contains(target);
  }
  let cur = target;
  while (cur) {
    if (cur === container) return true;
    cur = cur.parentNode;
  }
  return false;
}

export function createCustomSelect(doc, rootEl, config = {}) {
  const idPrefix = String(
    config.idPrefix || rootEl.getAttribute?.("id") || "cselect",
  );
  const searchable = config.searchable !== false;
  const mono = Boolean(config.mono);
  const onChange =
    typeof config.onChange === "function" ? config.onChange : null;
  const resolveCustomCreate =
    typeof config.resolveCustomCreate === "function"
      ? config.resolveCustomCreate
      : null;
  const onCustomCreate =
    typeof config.onCustomCreate === "function" ? config.onCustomCreate : null;

  let emptyText = String(config.emptyText || "未找到匹配项");
  let searchPlaceholder = String(config.searchPlaceholder || "搜索…");
  let ariaLabel = String(config.ariaLabel || "选择选项");
  let clearLabel = String(config.clearLabel || "清空搜索");
  let placeholder = String(config.placeholder || "请选择…");
  let options = [];
  let selectedValue = "";
  let customDisplay = null;
  let footerAction = null;
  let isOpen = false;
  let disabled = false;
  let isComposing = false;
  let query = "";
  let highlightedIndex = -1;
  let visibleEntries = [];
  let destroyed = false;

  clearChildren(rootEl);
  rootEl.classList?.add?.("cselect");
  if (mono) rootEl.classList?.add?.("is-mono");
  rootEl.setAttribute("data-open", "false");
  rootEl.setAttribute("data-placement", "bottom");
  rootEl.setAttribute("data-value", "");

  const listboxId = `${idPrefix}-listbox`;
  const triggerId = `${idPrefix}-trigger`;
  const valueId = `${idPrefix}-value`;
  const searchId = `${idPrefix}-search`;

  const trigger = doc.createElement("button");
  trigger.setAttribute("type", "button");
  trigger.setAttribute("id", triggerId);
  trigger.className = "cselect-trigger";
  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", listboxId);
  if (config.labelledBy) {
    trigger.setAttribute("aria-labelledby", `${config.labelledBy} ${valueId}`);
  } else {
    trigger.setAttribute("aria-label", ariaLabel);
  }

  const triggerMain = doc.createElement("span");
  triggerMain.className = "cselect-trigger-main";

  const valueText = doc.createElement("span");
  valueText.setAttribute("id", valueId);
  valueText.className = "cselect-value is-placeholder";
  valueText.textContent = placeholder;

  const triggerTags = doc.createElement("span");
  triggerTags.className = "cselect-trigger-tags";

  triggerMain.appendChild(valueText);
  triggerMain.appendChild(triggerTags);

  const chevronWrap = doc.createElement("span");
  chevronWrap.className = "cselect-chevron";
  chevronWrap.appendChild(createChevronIcon(doc));

  trigger.appendChild(triggerMain);
  trigger.appendChild(chevronWrap);
  rootEl.appendChild(trigger);

  const popover = doc.createElement("div");
  popover.className = "cselect-popover";
  popover.setAttribute("hidden", "");
  popover.hidden = true;

  let searchInput = null;
  let searchClearBtn = null;

  if (searchable) {
    const searchWrap = doc.createElement("div");
    searchWrap.className = "cselect-search-wrap";

    const iconWrap = doc.createElement("span");
    iconWrap.className = "cselect-search-icon";
    iconWrap.appendChild(createSearchIcon(doc));

    searchInput = doc.createElement("input");
    searchInput.setAttribute("type", "text");
    searchInput.setAttribute("id", searchId);
    searchInput.className = "cselect-search";
    searchInput.setAttribute("role", "combobox");
    searchInput.setAttribute("aria-expanded", "false");
    searchInput.setAttribute("placeholder", searchPlaceholder);
    searchInput.setAttribute("autocomplete", "off");
    searchInput.setAttribute("spellcheck", "false");
    searchInput.setAttribute("aria-label", searchPlaceholder);
    searchInput.setAttribute("aria-autocomplete", "list");
    searchInput.setAttribute("aria-controls", listboxId);

    searchClearBtn = doc.createElement("button");
    searchClearBtn.setAttribute("type", "button");
    searchClearBtn.className = "cselect-search-clear";
    searchClearBtn.setAttribute("aria-label", clearLabel);
    searchClearBtn.setAttribute("tabindex", "-1");
    searchClearBtn.setAttribute("hidden", "");
    searchClearBtn.hidden = true;
    searchClearBtn.appendChild(createClearIcon(doc));

    searchWrap.appendChild(iconWrap);
    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(searchClearBtn);
    popover.appendChild(searchWrap);
  }

  const listEl = doc.createElement("div");
  listEl.className = "cselect-list";
  listEl.setAttribute("id", listboxId);
  listEl.setAttribute("role", "listbox");
  listEl.setAttribute("aria-label", ariaLabel);
  popover.appendChild(listEl);

  const footerEl = doc.createElement("div");
  footerEl.className = "cselect-footer";
  footerEl.setAttribute("hidden", "");
  footerEl.hidden = true;
  popover.appendChild(footerEl);

  rootEl.appendChild(popover);

  const findOptionByValue = (val) =>
    options.find((opt) => opt.value === val) ?? null;

  const renderTrigger = () =>
    renderTriggerContent({
      doc,
      valueText,
      triggerTags,
      matched: findOptionByValue(selectedValue),
      customDisplay,
      placeholder,
    });

  const renderFooter = () =>
    renderFooterAction({
      doc,
      footerEl,
      footerAction,
      onTrigger(action) {
        close(true);
        action?.onTrigger?.();
      },
    });

  function updateSearchClearVisibility() {
    if (!searchClearBtn) return;
    if (query.length > 0) {
      searchClearBtn.removeAttribute?.("hidden");
      searchClearBtn.hidden = false;
    } else {
      searchClearBtn.setAttribute("hidden", "");
      searchClearBtn.hidden = true;
    }
  }

  function applyHighlight(
    nextIndex,
    shouldScroll = true,
    centerScroll = false,
  ) {
    if (visibleEntries.length === 0) {
      highlightedIndex = -1;
      trigger.removeAttribute?.("aria-activedescendant");
      searchInput?.removeAttribute?.("aria-activedescendant");
      return;
    }
    const clamped =
      ((nextIndex % visibleEntries.length) + visibleEntries.length) %
      visibleEntries.length;
    highlightedIndex = clamped;

    for (let i = 0; i < visibleEntries.length; i += 1) {
      visibleEntries[i].el.classList?.toggle?.("is-highlighted", i === clamped);
    }

    const activeEntry = visibleEntries[clamped];
    if (activeEntry?.id) {
      // Only attach `aria-activedescendant` to whichever control owns focus.
      if (searchInput) {
        trigger.removeAttribute?.("aria-activedescendant");
        searchInput.setAttribute("aria-activedescendant", activeEntry.id);
      } else {
        trigger.setAttribute("aria-activedescendant", activeEntry.id);
      }
    }
    if (shouldScroll && activeEntry?.el) {
      scrollOptionIntoView(listEl, activeEntry.el, centerScroll);
    }
  }

  function selectEntry(entry) {
    if (!entry) return;
    if (entry.kind === "custom-create") {
      const createValue = entry.createValue;
      close(true);
      onCustomCreate?.(createValue);
      return;
    }
    const nextValue = entry.option.value;
    const changed = nextValue !== selectedValue || customDisplay !== null;
    selectedValue = nextValue;
    customDisplay = null;
    rootEl.setAttribute("data-value", selectedValue);
    renderTrigger();
    close(true);
    if (changed) {
      onChange?.(selectedValue, entry.option);
    }
  }

  function renderList() {
    const rendered = populateSelectList({
      doc,
      listEl,
      idPrefix,
      options,
      query,
      selectedValue,
      customDisplay,
      emptyText,
      resolveCustomCreate,
    });
    visibleEntries = rendered.visibleEntries;

    const selectedIdx = visibleEntries.findIndex(
      (entry) =>
        entry.kind === "option" &&
        !customDisplay &&
        entry.option.value === selectedValue,
    );
    if (rendered.trimmedQuery) applyHighlight(0, false);
    else if (selectedIdx >= 0) applyHighlight(selectedIdx, true, true);
    else if (visibleEntries.length > 0) applyHighlight(0, false);
    else applyHighlight(-1, false);
  }

  function updatePlacement() {
    let placement = "bottom";
    let maxListHeight = 276;
    if (typeof trigger.getBoundingClientRect === "function") {
      try {
        const rect = trigger.getBoundingClientRect();
        const viewHeight =
          doc.defaultView?.innerHeight ??
          doc.documentElement?.clientHeight ??
          0;
        if (viewHeight > 0) {
          const spaceBelow = Math.max(0, viewHeight - rect.bottom - 12);
          const spaceAbove = Math.max(0, rect.top - 12);
          if (spaceBelow < 380 && spaceAbove > spaceBelow) {
            placement = "top";
          }
          const avail = placement === "top" ? spaceAbove : spaceBelow;
          const chromeHeight =
            (searchInput ? 44 : 0) + (footerAction ? 50 : 0) + 16;
          maxListHeight = Math.max(
            120,
            Math.min(276, Math.floor(avail - chromeHeight)),
          );
        }
      } catch {
        placement = "bottom";
        maxListHeight = 276;
      }
    }
    rootEl.setAttribute("data-placement", placement);
    listEl.style?.setProperty?.("max-height", `${maxListHeight}px`);
  }

  const onViewportChange = () => {
    if (isOpen) updatePlacement();
  };

  const onDocumentKeyDown = (event) => {
    if (!isOpen || event?.key !== "Escape") return;
    if (event?.isComposing || isComposing || event?.keyCode === 229) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    close(true);
  };

  const onPopoverMouseDown = (event) => {
    // Keep focus on `searchInput` / `trigger` when clicking list padding, scrollbars, or group labels.
    if (event?.target !== searchInput) {
      event?.preventDefault?.();
    }
  };

  const toggleOpenListeners = (on) => {
    const win = doc.defaultView;
    const method = on ? "addEventListener" : "removeEventListener";
    doc[method]?.("keydown", onDocumentKeyDown);
    win?.[method]?.("resize", onViewportChange);
    win?.[method]?.("scroll", onViewportChange, true);
  };

  function open() {
    if (destroyed || disabled || isOpen) return;
    const registry = getRegistry(doc);
    if (registry) {
      for (const peer of Array.from(registry)) {
        if (peer !== api) peer.close(false);
      }
      registry.add(api);
    }

    isOpen = true;
    query = "";
    if (searchInput) searchInput.value = "";
    updateSearchClearVisibility();
    updatePlacement();

    rootEl.setAttribute("data-open", "true");
    trigger.setAttribute("aria-expanded", "true");
    searchInput?.setAttribute("aria-expanded", "true");
    popover.removeAttribute?.("hidden");
    popover.hidden = false;

    renderList();
    renderFooter();
    toggleOpenListeners(true);

    if (searchInput && typeof searchInput.focus === "function") {
      try {
        searchInput.focus({ preventScroll: true });
      } catch {
        searchInput.focus();
      }
    }
  }

  function close(restoreFocus = false) {
    if (!isOpen) return;
    isOpen = false;
    query = "";
    isComposing = false;
    if (searchInput) searchInput.value = "";
    updateSearchClearVisibility();
    toggleOpenListeners(false);

    rootEl.setAttribute("data-open", "false");
    trigger.setAttribute("aria-expanded", "false");
    searchInput?.setAttribute("aria-expanded", "false");
    trigger.removeAttribute?.("aria-activedescendant");
    searchInput?.removeAttribute?.("aria-activedescendant");
    popover.setAttribute("hidden", "");
    popover.hidden = true;
    highlightedIndex = -1;

    getRegistry(doc)?.delete(api);

    if (restoreFocus && typeof trigger.focus === "function") {
      try {
        trigger.focus({ preventScroll: true });
      } catch {
        trigger.focus();
      }
    }
  }

  function handleKeyDown(event) {
    if (event?.isComposing || isComposing || event?.keyCode === 229) return;
    const key = event?.key;
    if (!key) return;

    if (!isOpen) {
      if (
        key === "ArrowDown" ||
        key === "ArrowUp" ||
        key === "Enter" ||
        key === " "
      ) {
        event.preventDefault?.();
        open();
      }
      return;
    }

    if (key === "Escape") {
      event.preventDefault?.();
      event.stopPropagation?.();
      close(true);
      return;
    }
    if (key === "ArrowDown") {
      event.preventDefault?.();
      applyHighlight(highlightedIndex + 1, true);
      return;
    }
    if (key === "ArrowUp") {
      event.preventDefault?.();
      applyHighlight(highlightedIndex - 1, true);
      return;
    }
    if (key === "Home") {
      event.preventDefault?.();
      applyHighlight(0, true);
      return;
    }
    if (key === "End") {
      event.preventDefault?.();
      if (visibleEntries.length > 0) {
        applyHighlight(visibleEntries.length - 1, true);
      }
      return;
    }
    if (key === "Enter" || (key === " " && !searchable)) {
      event.preventDefault?.();
      if (highlightedIndex >= 0 && visibleEntries[highlightedIndex]) {
        selectEntry(visibleEntries[highlightedIndex]);
      } else if (visibleEntries.length === 1) {
        selectEntry(visibleEntries[0]);
      }
      return;
    }
    if (key === "Tab") {
      if (
        !event?.shiftKey &&
        footerAction &&
        event?.target !== footerEl.firstChild &&
        typeof footerEl.firstChild?.focus === "function"
      ) {
        event.preventDefault?.();
        footerEl.firstChild.focus();
        return;
      }
      close(false);
    }
  }

  const onFooterKeyDown = (event) => {
    if (event?.key === "Escape") {
      event.preventDefault?.();
      event.stopPropagation?.();
      close(true);
    } else if (event?.key === "Tab" && !event?.shiftKey) {
      close(false);
    }
  };

  const findDelegatedEntry = (target) => {
    const btn =
      target?.closest?.("[data-entry-index]") ??
      (target?.getAttribute?.("data-entry-index") !== undefined &&
      target?.getAttribute?.("data-entry-index") !== null
        ? target
        : null);
    if (!btn) return -1;
    const raw = btn.getAttribute?.("data-entry-index");
    if (raw === null || raw === undefined || raw === "") return -1;
    const idx = Number(raw);
    return Number.isInteger(idx) && idx >= 0 && idx < visibleEntries.length
      ? idx
      : -1;
  };

  const onListClick = (event) => {
    const idx = findDelegatedEntry(event?.target);
    if (idx >= 0) selectEntry(visibleEntries[idx]);
  };

  const onListMouseOver = (event) => {
    const idx = findDelegatedEntry(event?.target);
    if (idx >= 0 && idx !== highlightedIndex) {
      applyHighlight(idx, false);
    }
  };

  const onTriggerClick = () => {
    if (isOpen) close(true);
    else open();
  };

  const onCompositionStart = () => {
    isComposing = true;
  };

  const onCompositionEnd = () => {
    isComposing = false;
    query = String(searchInput?.value ?? "");
    updateSearchClearVisibility();
    renderList();
  };

  const onSearchInput = () => {
    query = String(searchInput?.value ?? "");
    updateSearchClearVisibility();
    renderList();
  };

  const onClearClick = () => {
    query = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus?.();
    }
    updateSearchClearVisibility();
    renderList();
  };

  const onDocumentMouseDown = (event) => {
    if (!isOpen) return;
    if (!isInside(rootEl, event?.target)) close(false);
  };

  trigger.addEventListener("click", onTriggerClick);
  trigger.addEventListener("keydown", handleKeyDown);
  searchInput?.addEventListener("compositionstart", onCompositionStart);
  searchInput?.addEventListener("compositionend", onCompositionEnd);
  searchInput?.addEventListener("input", onSearchInput);
  searchInput?.addEventListener("keydown", handleKeyDown);
  searchClearBtn?.addEventListener("click", onClearClick);
  popover.addEventListener?.("mousedown", onPopoverMouseDown);
  listEl.addEventListener?.("click", onListClick);
  listEl.addEventListener?.("mouseover", onListMouseOver);
  footerEl.addEventListener?.("keydown", onFooterKeyDown);
  doc.addEventListener?.("mousedown", onDocumentMouseDown);

  const api = {
    root: rootEl,
    trigger,
    searchInput,
    listbox: listEl,
    setOptions(nextOptions) {
      options = Array.isArray(nextOptions) ? nextOptions : [];
      renderTrigger();
      if (isOpen) renderList();
      else clearChildren(listEl);
    },
    setValue(nextValue, opts = {}) {
      const value = String(nextValue ?? "");
      const changed = value !== selectedValue || customDisplay !== null;
      selectedValue = value;
      customDisplay = null;
      rootEl.setAttribute("data-value", selectedValue);
      renderTrigger();
      if (isOpen) renderList();
      if (changed && !opts.silent) {
        onChange?.(selectedValue, findOptionByValue(selectedValue));
      }
    },
    setCustomDisplay(spec) {
      customDisplay = spec
        ? { label: String(spec.label ?? ""), tags: spec.tags ?? [] }
        : null;
      if (customDisplay) {
        selectedValue = String(spec.value ?? "");
        rootEl.setAttribute("data-value", selectedValue);
      }
      renderTrigger();
      if (isOpen) renderList();
    },
    getValue: () => selectedValue,
    setPlaceholder(nextPlaceholder) {
      placeholder = String(nextPlaceholder ?? "");
      renderTrigger();
    },
    setLabels(labels = {}) {
      if (typeof labels.placeholder === "string") {
        placeholder = labels.placeholder;
      }
      if (typeof labels.emptyText === "string") {
        emptyText = labels.emptyText;
      }
      if (typeof labels.searchPlaceholder === "string") {
        searchPlaceholder = labels.searchPlaceholder;
        if (searchInput) {
          searchInput.setAttribute("placeholder", searchPlaceholder);
          searchInput.setAttribute("aria-label", searchPlaceholder);
        }
      }
      if (typeof labels.ariaLabel === "string") {
        ariaLabel = labels.ariaLabel;
        listEl.setAttribute("aria-label", ariaLabel);
        if (!config.labelledBy) {
          trigger.setAttribute("aria-label", ariaLabel);
        }
      }
      if (typeof labels.clearLabel === "string") {
        clearLabel = labels.clearLabel;
        if (searchClearBtn) {
          searchClearBtn.setAttribute("aria-label", clearLabel);
        }
      }
      renderTrigger();
      if (isOpen) renderList();
    },
    setFooterAction(action) {
      footerAction = action || null;
      renderFooter();
    },
    setDisabled(nextDisabled) {
      disabled = Boolean(nextDisabled);
      trigger.disabled = disabled;
      if (disabled) {
        close(false);
        rootEl.setAttribute("data-disabled", "true");
        trigger.setAttribute("disabled", "");
      } else {
        rootEl.removeAttribute?.("data-disabled");
        trigger.removeAttribute?.("disabled");
      }
    },
    open,
    close,
    isOpen: () => isOpen,
    destroy() {
      destroyed = true;
      close(false);
      toggleOpenListeners(false);
      trigger.removeEventListener?.("click", onTriggerClick);
      trigger.removeEventListener?.("keydown", handleKeyDown);
      searchInput?.removeEventListener?.(
        "compositionstart",
        onCompositionStart,
      );
      searchInput?.removeEventListener?.("compositionend", onCompositionEnd);
      searchInput?.removeEventListener?.("input", onSearchInput);
      searchInput?.removeEventListener?.("keydown", handleKeyDown);
      searchClearBtn?.removeEventListener?.("click", onClearClick);
      popover.removeEventListener?.("mousedown", onPopoverMouseDown);
      listEl.removeEventListener?.("click", onListClick);
      listEl.removeEventListener?.("mouseover", onListMouseOver);
      footerEl.removeEventListener?.("keydown", onFooterKeyDown);
      doc.removeEventListener?.("mousedown", onDocumentMouseDown);
    },
  };

  return api;
}
