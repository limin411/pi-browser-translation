# Tasks

The contract is in each directory's `SPEC.md`; if marked DRAFT / BLOCKED, the gates listed in the document must first be closed. The existence of the file must not be taken to mean that it is frozen or authorized. Implementation order is in `PLAN.md`.

> 尚未立项的后续功能计划与想法备忘统一记录在 [ROADMAP.md](../ROADMAP.md)。

| Directory | Status | Contents |
|---|---|---|
| [2026-12-27-direct-pi-ai](activate/2026-12-27-direct-pi-ai/SPEC.md) | ACTIVE · Direct `@earendil-works/pi-ai` Multi-Profile Extension (2026-12-27) | Pure browser extension (Chrome MV3 initial target) powered directly by `@earendil-works/pi-ai` with zero local daemon/bridge: 20 built-in browser-safe providers + 3 custom protocol endpoints (`custom-openai`/`custom-anthropic`/`custom-google`), multi-profile CRUD & right-click quick switcher, forced lowest thinking tier (`clampThinkingLevel(model, "off")`), profile-scoped `LRUCache(2000)` + `Semaphore(2)`, non-destructive `bilingual`/`replace` CSS switching, and Headless Chrome CDP verification. |
| [2026-12-26-init](archive/2026-12-26-init/README.md) | SUPERSEDED / ARCHIVED (2026-12-27) | Superseded initial local `pi --print` HTTP bridge + `launchd` architecture (completed S0–S4a in commits `3c31b90`–`1afe9ad`, replaced by user choice of Scheme B direct `@earendil-works/pi-ai` pure extension). |
