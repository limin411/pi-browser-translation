# Tasks

The contract is in each directory's `SPEC.md`; if marked DRAFT / BLOCKED, the gates listed in the document must first be closed. The existence of the file must not be taken to mean that it is frozen or authorized. Implementation order is in `PLAN.md`.

> Unscheduled future feature plans and ideas are tracked centrally in [ROADMAP.md](../ROADMAP.md).

| Directory | Status | Contents |
|---|---|---|
| [2026-12-27-direct-pi-ai](archive/2026-12-27-direct-pi-ai/SPEC.md) | COMPLETED & ARCHIVED (2026-12-27) | Pure browser extension (Chrome MV3 initial target) powered directly by `@earendil-works/pi-ai` with zero local daemon/bridge: 20 built-in browser-safe providers + 3 custom protocol endpoints (`custom-openai`/`custom-anthropic`/`custom-google`), single global AI configuration with light single-column centered options UI (top pill nav + custom searchable pickers), single Translate/Original (`翻译/原文`) context-menu toggle button, forced lowest thinking tier (`clampThinkingLevel(model, "off")`), model-scoped `LRUCache(2000)` + `Semaphore(2)`, non-destructive `bilingual`/`replace` CSS switching, enhanced DOM coverage/noise filtering/typography polish, and Headless Chrome CDP verification. |
| [2026-12-26-init](archive/2026-12-26-init/README.md) | SUPERSEDED / ARCHIVED (2026-12-27) | Superseded initial local `pi --print` HTTP bridge + `launchd` architecture (completed S0–S4a in commits `3c31b90`–`1afe9ad`, replaced by user choice of Scheme B direct `@earendil-works/pi-ai` pure extension). |
