# Logo concepts

**Status:** Concept A selected for refinement by the maintainer; final vector approval pending. No production assets changed.

## Brand brief

Wealth Tracker should feel like a modern financial institution: precise, dependable, calm, and contemporary. The identity should work in the app header, browser tab, PWA icon, documentation, and small mobile surfaces.

## Selected direction — Concept A: Geometric W

The maintainer selected Concept A with a horizontal symbol + wordmark presentation. The refined mark is a balanced, rounded angular W on a midnight navy field. Its simple continuous stroke is intended to remain recognizable at compact sizes while avoiding literal stock-chart imagery.

### Horizontal lockups

**Light surfaces**

![Wealth Tracker horizontal Geometric W lockup](assets/concept-a-wordmark.svg)

[Open light lockup SVG](assets/concept-a-wordmark.svg)

**Dark surfaces**

![Wealth Tracker horizontal Geometric W lockup for dark surfaces](assets/concept-a-wordmark-dark.svg)

[Open dark lockup SVG](assets/concept-a-wordmark-dark.svg)

### Icon and compact variants

![Geometric W app icon](assets/concept-a-geometric-w.svg)

- [Square app icon concept](assets/concept-a-geometric-w.svg)
- [Standalone navy mark](assets/concept-a-symbol.svg)
- [Standalone ivory mark for dark surfaces](assets/concept-a-symbol-light.svg)
- [Favicon candidate](assets/concept-a-favicon.svg)
- [Maskable icon candidate](assets/concept-a-maskable.svg)

## Design rationale

- The W is more ownable than generic ascending bars.
- Rounded caps and joins soften the geometry without making it playful.
- Navy and warm ivory connect the mark to the proposed identity while respecting the current warm themes.
- A separate horizontal lockup provides a clear app-header signature; icon-only versions suit compact surfaces.
- Inter remains the wordmark family, avoiding an extra font dependency.

## Alternatives considered

- **Concept B — Measured Growth:** a conservative refinement of the current rising-bars icon. Familiar, but less distinctive.
- **Concept C — Institutional Frame:** a framed W. Formal, but risks looking like a generic bank badge.

The maintainer chose A, so B and C remain documented alternatives rather than active directions.

## Final approval checks

Before replacing any production asset:
1. Review the light and dark lockups beside the actual app header at desktop and mobile widths.
2. Test symbol recognition at 16, 24, 32, 48, 180, 192 and 512 px.
3. Verify favicon rendering on browser tabs and PWA launcher crops.
4. Verify maskable safe area on Android launchers.
5. Check monochrome reproduction and contrast.
6. Confirm the wordmark remains legible at the smallest supported header width.

## Production asset requirements after approval

- Primary horizontal SVG.
- Standalone symbol SVG.
- Single-color light and dark variants.
- Favicon set and browser PNG variants as required by the existing build.
- Apple touch icon.
- PWA maskable PNGs with safe-area validation.

The candidate SVGs are review artifacts only. Existing production `public/icon.svg`, PWA icon assets and manifest are intentionally untouched.
