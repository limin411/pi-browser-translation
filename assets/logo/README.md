# Product Logo & Icon Specification

[README](../../README.md) · [Architecture](../../docs/ARCHITECTURE.md) · [Changelog](../../CHANGELOG.md)

![Minimal mushroom logo full-size light and dark preview](preview.png)

## 1. Design Concept

- **Core Motif**: A minimal geometric mushroom (rounded dome cap + gently curved negative-space gap + subtly flared rounded stem) with a single curved highlight cutout on the left, ensuring immediate legibility from the `16px` toolbar icon up to the `128px` extension card.
- **Dual-Layer Metaphor**: A crisp negative-space breathing gap separates the cap and stem (`~8.5px` on a `128px` badge), paired with a light two-tone palette ("pure white cap + pale ice-blue stem") echoing clean, uncluttered readability. The sky-blue to cobalt gradient aligns with the settings page accent palette while remaining crisp on both light and dark toolbars.
- **Technical Cleanliness**: Every SVG uses closed `fill-rule="evenodd"` cutout paths—**no `<mask>` elements and no cross-document ID collisions**—with zero external fonts or dependencies, ready for inline embedding, `<img>` references, and offline rasterization.

## 2. Asset Inventory

| File | Spec | Usage |
| --- | --- | --- |
| [logo-badge.svg](logo-badge.svg) | `128×128` vector | **Primary icon master** (sky-blue to cobalt rounded square + white cap / ice-blue stem), used for extension icons, the settings brand mark, and `favicon` |
| [logo.svg](logo.svg) | `128×128` transparent vector | Standalone borderless color mark (sky-blue to cobalt cap + slate-blue stem), compatible with both light and dark backgrounds |
| [logo-mono.svg](logo-mono.svg) | `128×128` monochrome vector | `currentColor` monochrome variant for docs, monochrome contexts, and small UI icons |
| [icon-16.png](icon-16.png) / [icon-32.png](icon-32.png) / [icon-48.png](icon-48.png) / [icon-128.png](icon-128.png) | `16` / `32` / `48` / `128` px PNG | MV3 `manifest.json` `icons` and `action.default_icon` across Chrome, Edge, Firefox, and Safari (exported from `logo-badge.svg` via `rsvg-convert`) |
| [preview.png](preview.png) | `1120×668` PNG | Light/dark background comparison, `48/32/16` size matrix, and simulated toolbar zoom preview |

## 3. Color & Geometry Baseline

| Token | Value | Notes |
| --- | --- | --- |
| Primary gradient (start → end) | `#0EA5E9` → `#1D4ED8` | Sky blue to royal cobalt (`logo-badge.svg` rounded square and `logo.svg` cap), balancing translucency and contrast on light/dark toolbars |
| Mushroom foreground (badge variant) | Cap `#FFFFFF` / Stem `#DBEAFE` (`opacity: 0.96`) | Crisp white and pale ice-blue two-tone hierarchy for clarity at `16px` |
| Stem gradient (standalone color mark) | `#B6C4D8` → `#8396B2` | Neutral slate-blue gray legible on both `#FFFFFF` and `#151922` |
| Badge frame | `x=4 y=4 w=120 h=120 rx=28` | Spans `93.75%` of the canvas for balanced toolbar optical weight and corner padding |

## 4. Multi-Browser MV3 Integration Convention

- The repository root `assets/logo/` directory is the **single source of truth (SSOT)** for product branding and extension icons.
- [`scripts/build-extension.ts`](../../scripts/build-extension.ts) copies `assets/logo/icon-{16,32,48,128}.png` directly into `dist/<target>/icons/` for Chrome, Edge, Firefox, and Safari (**no duplicate icon copies are stored under `extension/adapters/<target>/`**).
- `manifest.json` declares both `icons` (`16/32/48/128`) and `action.default_icon` (`16/32/48/128`).
- If `logo-badge.svg` is modified later, re-export the PNG icons with:
  ```bash
  for s in 16 32 48 128; do
    rsvg-convert -w "$s" -h "$s" logo-badge.svg -o "icon-${s}.png"
  done
  ```
