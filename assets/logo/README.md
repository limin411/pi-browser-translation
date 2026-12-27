# Product Logo Specification · Minimal Mushroom Mark (`r11`)

[Current Direct Architecture (Archived)](../../docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md) · [Archived Task Overview](../../docs/tasks/archive/2026-12-26-init/README.md) · [Interactive Prototype v1](../../docs/tasks/archive/2026-12-26-init/prototype/v1/README.md) · [Revision r7](../../docs/tasks/archive/2026-12-26-init/changelog/r7.md) · [Revision r11](../../docs/tasks/archive/2026-12-26-init/changelog/r11.md)

![Minimal mushroom logo full-size light and dark preview](preview.png)

## 1. Design Concept

- **Core Motif**: A minimal geometric mushroom (rounded dome cap + gently curved negative-space gap + subtly flared rounded stem), dropping the cartoon double dots (which can misread as a face or skull at `16px`) and keeping only a single curved highlight cutout on the left, ensuring immediate legibility from the `16px` Chrome toolbar icon up to the `128px` extension card.
- **Dual-Layer Metaphor**: A crisp negative-space breathing gap separates the cap and stem (`~8.5px` on a `128px` badge), paired with a light two-tone palette ("pure white cap + pale ice-blue stem") echoing the stacked "original / translation" reading rhythm. The sky-blue to cobalt gradient aligns seamlessly with the settings page accent palette while remaining crisp and recognizable.
- **Technical Cleanliness**: Every SVG uses only closed `fill-rule="evenodd"` cutout paths—**no `<mask>` elements and no cross-document ID collisions**—with zero external fonts or dependencies, ready for inline embedding, `<img>` references, and offline rasterization.

## 2. Asset Inventory

| File | Spec | Usage |
|---|---|---|
| [logo-badge.svg](logo-badge.svg) | `128×128` vector | **Primary icon master** (sky-blue to cobalt rounded square + white cap / ice-blue stem), used for extension icons, the settings brand mark, and `favicon` |
| [logo.svg](logo.svg) | `128×128` transparent vector | Standalone borderless color mark (sky-blue to cobalt cap + slate-blue stem), compatible with both light and dark backgrounds |
| [logo-mono.svg](logo-mono.svg) | `128×128` monochrome vector | `currentColor` monochrome variant for docs, light/dark monochrome contexts, and small UI icons |
| [icon-16.png](icon-16.png) / [icon-32.png](icon-32.png) / [icon-48.png](icon-48.png) / [icon-128.png](icon-128.png) | `16` / `32` / `48` / `128` px PNG | Chrome MV3 `manifest.json` `icons` and `action.default_icon` (exported from `logo-badge.svg` via `rsvg-convert`) |
| [preview.png](preview.png) | `1120×668` PNG | Light/dark background comparison, `48/32/16` size matrix, and simulated Chrome toolbar zoom preview |

## 3. Color & Geometry Baseline

| Token | Value | Notes |
|---|---|---|
| Primary gradient (start → end) | `#0EA5E9` → `#1D4ED8` | Sky blue to royal cobalt (`logo-badge.svg` rounded square and `logo.svg` cap), balancing translucency and contrast on light/dark toolbars |
| Mushroom foreground (badge variant) | Cap `#FFFFFF` / Stem `#DBEAFE` (`opacity: 0.96`) | Crisp white and pale ice-blue two-tone hierarchy for clarity at `16px` |
| Stem gradient (standalone color mark) | `#B6C4D8` → `#8396B2` | Neutral slate-blue gray legible on both `#FFFFFF` and `#151922` |
| Badge frame | `x=4 y=4 w=120 h=120 rx=28` | Spans `93.75%` of the canvas for balanced toolbar optical weight and corner padding |

## 4. Chrome MV3 Integration Convention (Implemented in `S2`)

- The repository root `assets/logo/` is the **single source of truth (SSOT)** for product branding and extension icons.
- During `S2`, `scripts/build-extension.ts` copies `assets/logo/icon-{16,32,48,128}.png` directly to `dist/chrome/icons/` (**no duplicate icon copies are stored under `extension/adapters/chrome/`**).
- `manifest.json` declares both `icons` (`16/32/48/128`) and `action.default_icon` (`16/32/48/128`).
- If `logo-badge.svg` is modified later, re-export the PNG icons with:
  ```bash
  for s in 16 32 48 128; do
    rsvg-convert -w "$s" -h "$s" logo-badge.svg -o "icon-${s}.png"
  done
  ```
