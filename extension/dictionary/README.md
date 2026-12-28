# Offline Dictionary Source (English → Simplified Chinese)

`en-zh-cn.tsv` is the curated source wordlist for the built-in offline dictionary fast path. It is intentionally **English → Simplified Chinese only** for `v0.5.0` and is compiled at build time into a compact lazy runtime asset (`dist/<target>/dict/en-zh-cn.json`) for all four extension targets.

## Scope & Editorial Rules

- Lowercase ASCII single words (`[a-z]+`) only; one entry per line: `word<TAB>translation`.
- Keys are strict single English tokens. Matching is case-insensitive and trims surrounding punctuation/whitespace at runtime; there is **no runtime lemmatization**.
- Common noun plural forms are stored directly as their own entries so standalone plural words can match without stemming.
- Translations are concise, plain-text Simplified Chinese glosses (at most 20 characters, no HTML, no line breaks) suitable for standalone UI labels, navigation items, settings rows, and general high-frequency words.
- Highly ambiguous function words (articles, pronouns, prepositions, conjunctions, auxiliary verbs) are excluded so unmatched/risky text falls back to AI contextual translation.
- Entries are reviewed/spot-checked; ambiguous or improper-noun entries are excluded where practical. The runtime dictionary is only a fast path (`Preferences → Prefer offline dictionary replacements`, default on) and never replaces configured-model AI translation for full sentences or unmatched words.

## Provenance & License

The initial draft glosses for general high-frequency entries were generated from [ECDICT](https://github.com/skywind3000/ECDICT) (MIT License, Copyright (c) 2025 Linwei), then filtered, normalized, and combined with manually curated web-UI / navigation / settings / technical-documentation glosses maintained in this repository. ECDICT-derived entries remain subject to the MIT License below:

```text
MIT License

Copyright (c) 2025 Linwei

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Build Validation

`scripts/build-extension.ts` parses this file (ignoring `#` comments) and fails the build when:

- a key is not lowercase ASCII letters only, or is duplicated;
- a translation is empty, longer than 20 characters, contains control characters/newlines/tabs/`<`/`>`, or has no Chinese character;
- the file contains fewer than 5,000 unique entries.

The build emits a sorted-key `dict/en-zh-cn.json` asset into each target output directory. The TSV source and this README are not packaged into extension builds.
