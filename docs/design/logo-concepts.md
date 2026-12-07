# Wealth Tracker identity — Angular WT

**Status:** Refined vector redraw of the supplied brand-board reference; proposal assets only.  
**Active artwork:** Angular WT monogram, gold upper-right cap, and Wealth Tracker wordmark.  
**Production status:** Existing production branding, PWA manifest and app icons remain unchanged.

## Visual source of truth

The supplied brand-board screenshot is the visual source of truth for the mark and lockup. The SVG family follows its defining visual language: a compact, forward-leaning angular WT ligature, bold navy geometric strokes, a distinct gold cap on the upper-right stroke, and a clean, proportionate Wealth Tracker wordmark. The silhouette is intentionally sharp and architectural; avoid rounded-line interpretations, extra outlines, gradients, shadows, or decorative flourishes.

## SVG family

- [Standalone angular WT symbol](assets/modern-ascent-symbol.svg)
- [Horizontal lockup — light theme](assets/modern-ascent-lockup-light.svg)
- [Horizontal lockup — dark theme](assets/modern-ascent-lockup-dark.svg)
- [Favicon study](assets/modern-ascent-favicon.svg)
- [PWA maskable icon study](assets/modern-ascent-maskable.svg)

## Theme application

The screenshot's logo structure is retained while the established app theme governs its surfaces:

- Light surfaces: warm ivory `#F5F4F0`; symbol and wordmark in navy `#0B2D5B`.
- Dark surfaces: charcoal `#141210`; symbol and wordmark in warm ivory `#F5F4F0`.
- Signature cap: gold `#D4AF37`, used only on the upper-right accent.
- Slate blue `#6F89AB` remains a supporting UI/chart color, not a dominant logo color.

The horizontal lockups have transparent backgrounds so they can sit directly on the app's established light and dark surfaces. The favicon uses the warm-ivory surface; the maskable icon uses charcoal with an ivory mark.

## Craft and usage rules

- Preserve the sharp, custom geometric silhouette and consistent diagonal rhythm.
- Keep the gold cap as a separate, crisp polygon; do not extend gold into other parts of the mark.
- Maintain deliberate clear space between the symbol and wordmark.
- Use the exact same geometry across symbol, lockup, favicon and maskable variants, adjusting only scale and placement.
- Keep SVGs self-contained, vector-based and free of external dependencies.
- Do not add a tagline to the primary lockup.

## Remaining validation

These are carefully redrawn vectors based on the supplied screenshot, not source-vector extractions. Before production rollout, compare the rendered SVGs side-by-side with the original high-resolution artwork, refine optical proportions, and validate favicon rendering, iOS/Android icon crops, and monochrome legibility at small sizes. Do not copy proposal assets into `public/`, change the web manifest, or replace installed app icons until explicit production approval.
