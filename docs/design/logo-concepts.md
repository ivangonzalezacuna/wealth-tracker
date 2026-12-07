# Wealth Tracker identity — Angular WT

**Status:** Screenshot-traced vector redraw; proposal assets only.  
**Active artwork:** Angular WT monogram, gold upper-right cap, and Wealth Tracker wordmark.  
**Production status:** Existing production branding, PWA manifest and app icons remain unchanged.

## Visual source of truth

The supplied brand-board screenshot is the source of truth. The current SVG paths are rebuilt from the visible silhouette and proportions of the reference mark, rather than from the previous improvised three-slash construction. The monogram retains the screenshot's broad angular W, two rising inner/right strokes, separate gold cap, compact forward-leaning silhouette, and adjacent Wealth Tracker wordmark.

## SVG family

- [Standalone angular WT symbol](assets/modern-ascent-symbol.svg)
- [Horizontal lockup — light theme](assets/modern-ascent-lockup-light.svg)
- [Horizontal lockup — dark theme](assets/modern-ascent-lockup-dark.svg)
- [Favicon study](assets/modern-ascent-favicon.svg)
- [PWA maskable icon study](assets/modern-ascent-maskable.svg)

## Theme application

The screenshot's logo construction is retained while the established app theme governs the surfaces:

- Light surfaces: warm ivory `#F5F4F0`; symbol and wordmark in navy `#0B2D5B`.
- Dark surfaces: charcoal `#141210`; symbol and wordmark in warm ivory `#F5F4F0`.
- Signature cap: gold `#D4AF37`, used only on the upper-right accent.
- Slate blue `#6F89AB` remains a supporting UI/chart color, not a dominant logo color.

The horizontal lockups have transparent backgrounds. The favicon uses the warm-ivory surface; the maskable icon uses charcoal with an ivory mark.

## Craft and usage rules

- Preserve the reference silhouette, crisp polygon edges, and consistent diagonal rhythm.
- Keep the gold cap as a separate, crisp polygon.
- Maintain deliberate clear space between the symbol and wordmark.
- Reuse the same mark geometry across symbol, lockup, favicon and maskable variants, adjusting only scale and placement.
- Keep SVGs self-contained, vector-based and free of external dependencies.
- Do not add a tagline to the primary lockup.

## Remaining validation

The artwork is traced/redrawn from the supplied raster screenshot, not extracted from original vector source files. Review rendered sizes and optical balance in the running app before production rollout. Validate favicon rendering, iOS/Android icon crops, and monochrome legibility at small sizes. Do not copy proposal assets into `public/`, change the web manifest, or replace installed app icons until explicit production approval.
