# Wealth Tracker identity — Modern Ascent

**Status:** Selected design direction; vector artwork is a proposal for maintainer review, not production approval.  
**Active direction:** Modern Ascent (clear WT monogram)  
**Production status:** Existing production branding, PWA manifest and app icons remain unchanged.

## Brand intent

Wealth Tracker is a personal-use wealth tracking tool. Its identity should feel personal, intelligent, confident and carefully crafted—not like a traditional bank, investment fund, neobank or trading terminal.

The selected direction is **Modern Ascent**: a clear, custom WT monogram with an integrated vertical T structure and an ascending W silhouette. The mark should feel distinctive and interesting without relying on literal charts, coins, shields or wealth clichés.

## Current proposed artwork

The following clean SVGs are the single active logo family in this proposal:

- [Standalone WT symbol](assets/modern-ascent-symbol.svg)
- [Horizontal lockup — light theme](assets/modern-ascent-lockup-light.svg)
- [Horizontal lockup — dark theme](assets/modern-ascent-lockup-dark.svg)
- [Favicon study](assets/modern-ascent-favicon.svg)
- [PWA maskable icon study](assets/modern-ascent-maskable.svg)

The horizontal lockup pairs the symbol with the exact “Wealth Tracker” name. The mark is designed to work in monochrome; gold is a restrained optional accent, not a required recognition cue.

## Construction and color

- Midnight navy: `#0B2D5B` for the light-theme symbol.
- Warm ivory: `#F5F4F0` for the dark-theme symbol and maskable foreground.
- Muted gold: `#B58A2A` / `#C4A45A` as a small signature accent only.
- Wordmark: Inter with restrained tracking and weight.
- No tagline.

The logo palette is a proposal, not a replacement for existing semantic or interactive UI colors. The app's warm light and dark backgrounds remain `#F5F4F0` and `#141210`.

## Asset rules

- Keep one active family only; do not retain discarded logo rounds in this proposal.
- SVG artwork must remain vector, self-contained, and free of external dependencies.
- Keep the mark legible in one color and at small sizes.
- Favicon and maskable artwork are proposal studies; validate actual platform crops and export PNG/ICO sizes before production use.
- Do not copy these proposal assets into `public/`, change the web manifest, or replace installed app icons until explicit production approval.
- Do not describe the current SVG geometry as final approved branding.

## Approval and validation still required

1. Maintainer approval of the actual symbol geometry and wordmark proportions.
2. Optical review at 16, 24, 32, 48, 180, 192 and 512 px.
3. Light/dark header fit and contrast review in the running app.
4. Browser favicon, iOS home-screen and Android maskable-crop checks.
5. Monochrome reproduction and small-size legibility checks.
6. Final SVG cleanup and production PNG/ICO export only after approval.
