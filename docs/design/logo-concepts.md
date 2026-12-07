# Wealth Tracker identity — Angular WT

**Status:** Vector redraw of the supplied approved visual reference; proposal assets only.  
**Active artwork:** Angular WT monogram with a rising gold cap and Wealth Tracker wordmark.  
**Production status:** Existing production branding, PWA manifest and app icons remain unchanged.

## Visual source of truth

The supplied brand-board image is the visual reference for the mark and wordmark. The SVG family follows its defining construction: a bold, angular navy WT ligature, three ascending/slanted geometric strokes, a restrained gold cap on the upper-right stroke, and a clean “Wealth Tracker” wordmark. This replaces the earlier rounded-line interpretation, which is not the selected design.

## SVG family

- [Standalone angular WT symbol](assets/modern-ascent-symbol.svg)
- [Horizontal lockup — light theme](assets/modern-ascent-lockup-light.svg)
- [Horizontal lockup — dark theme](assets/modern-ascent-lockup-dark.svg)
- [Favicon study](assets/modern-ascent-favicon.svg)
- [PWA maskable icon study](assets/modern-ascent-maskable.svg)

## Theme application

The artwork uses the established warm theme rather than introducing a new palette:

- Light surfaces: warm ivory `#F5F4F0`; symbol and wordmark in navy `#0B2D5B`.
- Dark surfaces: charcoal `#141210`; symbol and wordmark in warm ivory `#F5F4F0`.
- Gold accent: muted gold `#B58A2A`, limited to the small upper-right cap.
- Slate blue `#6F89AB` remains a supporting UI/chart color, not a dominant logo color.

The standalone lockups are transparent so they can sit on the app's established light and dark surfaces. The maskable icon uses the charcoal theme background and ivory mark.

## Asset rules and remaining validation

- Keep one active family only; the earlier rounded WT line artwork is superseded.
- SVGs are self-contained vectors with no external image dependencies.
- Validate optical proportions at small sizes, light/dark header fit, browser favicon rendering, iOS/Android icon crops, and monochrome legibility before production rollout.
- Do not copy proposal assets into `public/`, change the web manifest, or replace installed app icons until explicit production approval.
- These files are a clean vector redraw from the supplied visual reference; final optical tuning may still be needed against the original high-resolution source artwork.
