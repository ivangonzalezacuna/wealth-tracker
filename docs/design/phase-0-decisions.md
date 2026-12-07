# Phase 0 — proposed design decisions

**Decision status:** Direction selected for refinement; final approval pending visual review  
**Decision owner:** Wealth Tracker maintainer  
**Scope:** Visual identity and experience only

The maintainer selected **Concept A — Geometric W** with a **horizontal icon + wordmark** presentation. This is now the chosen design direction for refinement. The exact vector execution remains a candidate for final approval, not a production asset authorization.

## Decision register

| ID | Topic | Recommended decision | Rationale | Status |
|---|---|---|---|---|
| D01 | Product positioning | Premium, calm personal-finance instrument | Fits an analytical, self-hosted wealth tracker better than a consumer neobank aesthetic | Proposed |
| D02 | Visual direction | Modern Financial Institution, warm/editorial variant | Precise and trustworthy without abandoning the current warm character | Proposed |
| D03 | Logo | Concept A — Geometric W, rounded monoline execution | Selected by maintainer for refinement; distinctive, compact and readable | Selected direction |
| D04 | Wordmark | Horizontal symbol + “Wealth Tracker” | Selected by maintainer | Selected |
| D05 | Existing icon | Keep current production assets until final logo approval | Avoid premature replacement | Pending |
| D06 | Theme | Keep light, dark and system modes | Existing theme behavior is mature and tested | Confirmed constraint |
| D07 | Backgrounds | Retain light `#f5f4f0` and dark `#141210` | Preserve existing brand personality | Proposed |
| D08 | Brand accent | Add deep navy `#0B2D5B` as primary identity accent; retain current dark-mode interactive blue pending contrast validation | Gives a stronger institutional signature without flattening semantic colors | Proposed |
| D09 | Supporting accent | Use slate `#6F89A8` and silver `#B8C3D0` sparingly | Secondary structure, not small text or status colors | Proposed |
| D10 | Typography | Keep Inter + JetBrains Mono; do not add Plus Jakarta Sans in v1 | Avoid a third font and extra visual/maintenance complexity | Proposed |
| D11 | Layout | Refine existing shell and components; no wholesale information-architecture rewrite | Preserve learned workflows and route stability | Proposed |
| D12 | Density | Keep analytical density; improve hierarchy, grouping and whitespace rather than hiding information | Core audience needs detailed data and comparisons | Proposed |
| D13 | Cards | Prefer restrained surfaces, borders and subtle elevation; avoid excessive rounded “dashboard tiles” | More institutional, less generic | Proposed |
| D14 | Charts | Retain ECharts and its existing interaction affordances; tune typography, palette and legends | No reason to replace working chart infrastructure | Confirmed constraint |
| D15 | Semantic colors | Preserve positive, negative, warning and distribution semantics separately from brand navy | Prevent meaning drift and misleading chart encodings | Confirmed constraint |
| D16 | Responsive | Preserve the mobile dock and existing compact table/dialog patterns; refine rather than replace | Existing tests cover nuanced phone behavior | Confirmed constraint |
| D17 | Architecture | Keep TypeScript, Vite, existing CSS tokens and component modules; no new runtime dependency | Visual scope does not justify a stack change | Confirmed constraint |
| D18 | Financial semantics | No formula, metric, date, currency, property or projection semantics may change | Visual work must not change user interpretation or stored values | Non-negotiable |
| D19 | Data/privacy | Preserve local-first storage, Google Drive AppData sync, offline support, imports and backup behavior | Product trust depends on these behaviors | Non-negotiable |

## Selected palette proposal

The following is a starting token map, not a completed contrast certification.

| Role | Light | Dark | Use |
|---|---|---|---|
| Page background | `#F5F4F0` | `#141210` | Preserve current warm canvas |
| Primary surface | `#FFFFFF` | `#1D1B18` | Main panels |
| Secondary surface | `#FAF9F6` | `#242220` | Grouping/inputs |
| Tertiary surface | `#F0EDE6` | `#2A2825` | Muted KPI/surface |
| Main text | `#0B0B0B` | `#F2F0EC` | Body and values |
| Secondary text | `#52514E` | `#B8B5AE` | Labels |
| Brand identity | `#0B2D5B` | `#0B2D5B` logo tile | Logo and high-level brand accents |
| Interactive accent | Existing blue family to be contrast-tested | Existing `#4E9DE0` pending review | Links, focus, selected states |
| Supporting slate | `#6F89A8` | `#8EA0B5` | Secondary decorative/series role only |
| Muted silver | `#B8C3D0` | `#657487` | Borders/illustration only; not body text |
| Positive | Existing `#0F6E56` | Existing `#2DB88A` | Positive performance/confirmation |
| Negative | Existing `#A32D2D` | Existing `#E06060` | Negative performance/error |
| Warning | Existing `#BA7517` | Existing `#D4A020` | Warning/attention |

Do not replace all existing blues with navy in one pass. Separate logo/brand identity, interactive/focus, chart series and semantic status into explicit roles. Check CSS and TypeScript token parity.

## Typography decision

- Inter: all general UI, headings, labels, buttons and explanatory text.
- JetBrains Mono: ISINs, technical identifiers and selected dense numeric contexts only.
- Use tabular numerals for money, percentages, quantities and dates.
- No new font in the first redesign release.

## Logo direction selected for refinement

The maintainer selected **Concept A — Geometric W** and the **horizontal symbol + wordmark** layout.

The refined proposal uses:
- A midnight navy rounded-square field.
- A warm-ivory, single-stroke W with rounded joins and caps.
- An Inter semibold wordmark in charcoal for light surfaces and warm ivory for dark surfaces.
- A standalone symbol for favicon/app icon contexts.
- A monochrome mark for contexts where color is unavailable.

Candidate files:
- [Horizontal light lockup](assets/concept-a-wordmark.svg)
- [Horizontal dark lockup](assets/concept-a-wordmark-dark.svg)
- [Square icon](assets/concept-a-geometric-w.svg)
- [Standalone navy mark](assets/concept-a-symbol.svg)
- [Standalone ivory mark](assets/concept-a-symbol-light.svg)
- [Favicon candidate](assets/concept-a-favicon.svg)
- [Maskable SVG candidate](assets/concept-a-maskable.svg)

These are design-review assets, not production replacements. Final approval still requires checking the wordmark proportions, W legibility at small sizes, PWA maskable safe area, favicon rendering and actual app-header fit.

## Information architecture decision

Keep the five primary sections and existing nested subviews:
- Net worth
- Portfolio: Holdings / Contributions / Dividends
- Analytics
- Settings: Portfolio / Planning / Advanced
- Log data: Transactions / Snapshots

Do not add an Overview route. Treat Net worth as the home/overview experience. Improve labels, visual hierarchy and page-level context only where source and user feedback support it.

## Screen priority

1. App shell, brand and navigation — establishes the system.
2. Net worth — primary landing page and first impression.
3. Portfolio — core holding workflow and dense tables.
4. Analytics — chart-heavy and semantically sensitive.
5. Log data — high-risk forms/imports and save states.
6. Settings — broadest configuration surface; complete after foundations stabilize.

This is sequencing, not permission to omit any screen. All five sections and their nested views remain in scope.

## Acceptance criteria for design approval

- [x] Logo direction selected: Concept A — Geometric W.
- [x] Presentation selected: horizontal icon + wordmark.
- [ ] Owner approves the refined vector lockup and standalone icon.
- [ ] Light and dark logo treatments approved.
- [ ] Light/dark UI swatches approved after contrast review.
- [ ] Current app screenshots reviewed at 1440px, 1024px, 390px and 320px in light and dark.
- [ ] Main section and nested navigation hierarchy accepted.
- [ ] No changes to metric meaning, calculation, units, financial values or data workflows.
- [ ] Implementation split and test plan accepted.

## Explicit non-goals

No new dashboard widgets unless they already exist in the product; no stock/live-price feeds; no new investment recommendations; no new account types or data models; no framework migration; no rework of sync, storage or import internals; no production icon replacement before final approval.
