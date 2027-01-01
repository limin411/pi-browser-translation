# Security Policy

## Supported Versions

Security fixes are provided on the latest release on the `main` branch.

| Version | Supported |
| --- | --- |
| `0.6.x` / `main` | Yes |
| `< 0.6.0` | No |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues or pull requests.

Instead, report vulnerabilities privately via **GitHub Private Vulnerability Reporting (Security Advisories)**:

- [Open a private security advisory](https://github.com/limin411/pi-browser-translation/security/advisories/new)

When submitting a report, please include:

- A clear description of the vulnerability and its potential impact
- Steps to reproduce or a minimal proof of concept
- Affected extension version and browser version
- Suggested fix or mitigation, if you have one

We aim to acknowledge reports within **5 business days** and coordinate a fix and disclosure timeline with you.

## Security Design Scope

Pi Browser Translation is designed with a minimal attack surface:

- **Direct-to-provider network model**: No developer-operated backend, proxy, or telemetry server exists; requests go directly from the extension MV3 background runtime (Service Worker on Chrome, Edge, and Safari; module background script on Firefox) to the provider endpoint configured by the user.
- **Strict plain-text DOM rendering**: Translated segments and error banners are rendered exclusively via `textContent` (no `innerHTML`, `outerHTML`, or `insertAdjacentHTML`), enforced by automated static checks.
- **Secret redaction**: API keys are stored locally in WebExtension `storage.local` and stripped from surfaced error messages via `redactErrorText`.
- **Prompt-injection resilience**: Page text is isolated inside escaped `<segments_json>` fences with structured output parsing, Study Mode context inside `<selection_context>`, and keyless follow-up search results inside escaped `<web_results>` fences treated as untrusted data.
