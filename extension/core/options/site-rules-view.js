import { normalizeConfig } from "../protocol.js";
import { normalizeSiteDomain } from "../site-rules.js";
import { setHidden, setTone } from "./dom-helpers.js";

export function createSiteRulesController({
  adapter,
  doc,
  dom,
  state,
  callbacks,
}) {
  function renderSiteRuleList(listEl, emptyEl, domains, kind) {
    if (!listEl) return;
    const dict = callbacks.t();
    listEl.textContent = "";
    const list = Array.isArray(domains) ? domains : [];
    if (emptyEl) setHidden(emptyEl, list.length > 0);
    for (const domain of list) {
      const item = doc.createElement("li");
      item.className = "site-rule-item";
      const label = doc.createElement("span");
      label.className = "site-rule-domain";
      label.textContent = domain;
      const removeBtn = doc.createElement("button");
      removeBtn.setAttribute("type", "button");
      removeBtn.className = "site-rule-remove";
      removeBtn.textContent = dict.siteRuleRemove;
      removeBtn.setAttribute("aria-label", dict.siteRuleRemoveAria(domain));
      removeBtn.addEventListener("click", () => {
        void removeSiteRule(kind, domain);
      });
      item.appendChild(label);
      item.appendChild(removeBtn);
      listEl.appendChild(item);
    }
  }

  function renderSiteRules() {
    const dict = callbacks.t();
    renderSiteRuleList(
      dom.siteAllowList,
      dom.siteAllowEmpty,
      state.config.autoTranslateAllowlist,
      "allow",
    );
    renderSiteRuleList(
      dom.siteBlockList,
      dom.siteBlockEmpty,
      state.config.autoTranslateBlocklist,
      "block",
    );
    if (!dom.siteRulesStatus) return;
    const st = state.lastSiteRulesStatus;
    if (!st) {
      dom.siteRulesStatus.textContent = "";
      setTone(dom.siteRulesStatus, "");
      return;
    }
    let text = "";
    let tone = "ok";
    if (st.kind === "invalid") {
      text = dict.siteRuleInvalid;
      tone = "error";
    } else if (st.kind === "exists") {
      text = dict.siteRuleExists;
      tone = "error";
    } else if (st.kind === "added") {
      const listLabel =
        st.listKind === "block" ? dict.siteBlockLabel : dict.siteAllowLabel;
      text = dict.siteRuleAdded(st.domain, listLabel);
    } else if (st.kind === "removed") {
      text = dict.siteRuleRemoved(st.domain);
    } else if (st.kind === "storageError") {
      text = dict.storageSaveError(st.error ?? "");
      tone = "error";
    }
    setTone(dom.siteRulesStatus, tone);
    dom.siteRulesStatus.textContent = text;
  }

  async function addSiteRule(kind) {
    if (state.destroyed) return;
    const input = kind === "allow" ? dom.siteAllowInput : dom.siteBlockInput;
    const domain = normalizeSiteDomain(input?.value ?? "");
    if (!domain) {
      state.lastSiteRulesStatus = { kind: "invalid" };
      renderSiteRules();
      return;
    }
    const allow = Array.isArray(state.config.autoTranslateAllowlist)
      ? state.config.autoTranslateAllowlist
      : [];
    const block = Array.isArray(state.config.autoTranslateBlocklist)
      ? state.config.autoTranslateBlocklist
      : [];
    if (allow.includes(domain) || block.includes(domain)) {
      state.lastSiteRulesStatus = { kind: "exists" };
      renderSiteRules();
      return;
    }
    const payload = {
      autoTranslateAllowlist:
        kind === "allow" ? [...allow, domain] : [...allow],
      autoTranslateBlocklist:
        kind === "block" ? [...block, domain] : [...block],
    };
    try {
      await adapter.storage.set(payload);
    } catch (err) {
      if (state.destroyed) return;
      state.lastSiteRulesStatus = {
        kind: "storageError",
        error: err instanceof Error ? err.message : String(err),
      };
      renderSiteRules();
      return;
    }
    if (state.destroyed) return;
    state.config = normalizeConfig({ ...state.config, ...payload });
    if (input) input.value = "";
    state.lastSiteRulesStatus = { kind: "added", domain, listKind: kind };
    renderSiteRules();
  }

  async function removeSiteRule(kind, domain) {
    if (state.destroyed) return;
    const allow = Array.isArray(state.config.autoTranslateAllowlist)
      ? state.config.autoTranslateAllowlist
      : [];
    const block = Array.isArray(state.config.autoTranslateBlocklist)
      ? state.config.autoTranslateBlocklist
      : [];
    const payload = {
      autoTranslateAllowlist:
        kind === "allow" ? allow.filter((item) => item !== domain) : [...allow],
      autoTranslateBlocklist:
        kind === "block" ? block.filter((item) => item !== domain) : [...block],
    };
    try {
      await adapter.storage.set(payload);
    } catch (err) {
      if (state.destroyed) return;
      state.lastSiteRulesStatus = {
        kind: "storageError",
        error: err instanceof Error ? err.message : String(err),
      };
      renderSiteRules();
      return;
    }
    if (state.destroyed) return;
    state.config = normalizeConfig({ ...state.config, ...payload });
    state.lastSiteRulesStatus = { kind: "removed", domain };
    renderSiteRules();
  }

  return {
    renderSiteRules,
    addSiteRule,
    removeSiteRule,
  };
}
