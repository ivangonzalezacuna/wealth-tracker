# Phase 0 — proposed design decisions

**Decision status:** Recommended defaults for owner review  
**Decision owner:** Wealth Tracker maintainer  
**Scope:** Visual identity and experience only

This document deliberately makes concrete recommendations so implementation can proceed without reopening every foundational question. “Proposed default” means the design team recommends adopting it unless the maintainer objects; it is not permission to change production code.

## Decision register

| ID | Topic | Recommended decision | Rationale | Status |
|---|---|---|---|---|
| D01 | Product positioning | Premium, calm personal-finance instrument | Fits an analytical, self-hosted wealth tracker better than a consumer neobank aesthetic | Proposed |
| D02 | Visual direction | Modern Financial Institution, warm/editorial variant | Precise and trustworthy without abandoning the current warm character | Proposed |
| D03 | Logo | Concept A — Geometric W | Distinctive, compact, readable and not a literal chart icon | Proposed |
| D04 | Existing icon | Keep the rising-bars icon as the current production mark until A is approved | Avoid premature asset replacement; Concept B offers a conservative alternative | Proposed |
| D05 | Theme | Keep light, dark and system modes | Existing theme behavior is mature and tested | Confirmed constraint |
| D06 | Backgrounds | Retain light `#f5f4f0` and dark `#141210` | Preserve existing brand personality | Proposed |
| D07 | Brand accent | Add deep navy `#0B2D5B` as primary identity accent; retain current dark-mode blue behavior pending contrast validation | Gives a stronger institutional signature without flattening semantic colors | Proposed |
| D08 | Supporting accent | Use slate `#6F89A8` and silver `#B8C3D0` sparingly | Secondary structure, not small text or status colors | Proposed |
| D09 | Typography | Keep Inter + JetBrains Mono; do not add Plus Jakarta Sans in v1 | Avoid a third font and extra visual/maintenance complexity | Proposed |
| D10 | Layout | Refine existing shell and components; no wholesale information-architecture rewrite | Preserve learned workflows and route stability | Proposed |
| D11 | Density | Keep analytical density; improve hierarchy, grouping and whitespace rather than hiding information | Core audience needs detailed data and comparisons | Proposed |
| D12 | Cards | Prefer restrained surfaces, borders and subtle elevation; avoid excessive rounded “dashboard tiles” | More institutional, less generic | Proposed |
| D13 | Charts | Retain ECharts and its existing interaction affordances; tune typography, palette and legends | No reason to replace working chart infrastructure | Confirmed constraint |
| D14 | Semantic colors | Preserve positive, negative, warning and distribution semantics separately from brand navy | Prevent meaning drift and misleading chart encodings | Confirmed constraint |
| D15 | Responsive | Preserve the mobile dock and existing compact table/dialog patterns; refine rather than replace | Existing tests cover nuanced phone behavior | Confirmed constraint |
| D16 | Architecture | Keep TypeScript, Vite, existing CSS tokens and component modules; no new runtime dependency | Visual scope does not justify a stack change | Confirmed constraint |
| D17 | Financial semantics | No formula, metric, date, currency, property or projection semantics may change | Visual work must not change user interpretation or stored values | Non-negotiable |
| D18 | Data/privacy | Preserve local-first storage, Google Drive AppData sync, offline support, imports and backup behavior | Product trust depends on these behaviors | Non-negotiable |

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
| Brand identity | `#0B2D5B` | `#8EA6C0` (candidate) | Logo and high-level brand accents |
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
- No new font in the first redesign release. If a distinct display face is later desired, test it as a separate optional decision.

## Logo decision

Recommend **Concept A — Geometric W** as the lead candidate. It is abstract enough to be ownable and simple enough for a favicon. The existing ascending-bars mark remains a valid conservative alternative and is represented by Concept B. Concept C is more formal but risks looking like a generic institutional badge.

Proposed lockup: symbol on the left, “Wealth Tracker” wordmark on the right, with an icon-only version for compact surfaces. Use warm ivory on navy for the primary app tile; provide monochrome versions for constrained contexts.

Before replacing production assets, approve the actual shape and run optical-size, contrast, maskable-safe-area and small-size checks. SVG concepts in this PR are discussion assets, not final production exports.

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

- [ ] Owner accepts or edits the decision register.
- [ ] One logo direction selected (or asks for another round).
- [ ] Light and dark theme swatches approved after contrast review.
- [ ] Current app screenshots reviewed at 1440px, 1024px, 390px and 320px in light and dark.
- [ ] Main section and nested navigation hierarchy accepted.
- [ ] No changes to metric meaning, calculation, units, financial values or data workflows.
- [ ] Implementation split and test plan accepted.

## Explicit non-goals

No new dashboard widgets unless they already exist in the product; no stock/live-price feeds; no new investment recommendations; no new account types or data models; no framework migration; no rework of sync, storage or import internals; no production icon replacement before approval.
