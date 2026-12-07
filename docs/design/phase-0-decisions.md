# Phase 0 — design decisions and approvals

**Status:** Design direction selected; formal implementation sign-off pending  
**Decision owner:** Wealth Tracker maintainer  
**Scope:** Visual identity and experience only

This register separates selected design direction from approval of production artwork and implementation.

## Decision register

| ID | Topic | Current decision | Status |
|---|---|---|---|
| D01 | Product positioning | Personal-use wealth tracker: personal, intelligent, confident and precise; not a traditional bank | Selected |
| D02 | Visual direction | Modern minimal | Selected |
| D03 | Logo direction | Modern Ascent: clear, custom WT monogram with integrated ascending geometry | Selected direction; artwork approval pending |
| D04 | Wordmark | Horizontal symbol + “Wealth Tracker”; no tagline | Selected |
| D05 | Production identity | Keep production icons, manifest and app branding unchanged until explicit approval | Confirmed constraint |
| D06 | Theme | Preserve light, dark and system modes | Confirmed constraint |
| D07 | Backgrounds | Preserve light `#F5F4F0` and dark `#141210` | Confirmed constraint |
| D08 | Brand accents | Navy `#0B2D5B`; restrained gold accent | Selected direction; contrast validation pending |
| D09 | Supporting accents | Slate blue `#6F89A8` for supporting data; not a semantic status color | Selected direction |
| D10 | Typography | Inter + JetBrains Mono; no third font | Confirmed |
| D11 | Layout/IA | Five primary sections; no separate Overview route | Confirmed |
| D12 | Density | Balanced | Selected |
| D13 | Surfaces | Card-based surfaces with subtle borders and restrained elevation | Selected |
| D14 | Charts | Interactive charts; preserve ECharts and existing affordances | Selected direction |
| D15 | Semantic colors | Green/red remain reserved for meaningful financial movement | Confirmed |
| D16 | Responsive | Desktop sidebar, tablet compact/collapsible sidebar, persistent five-item mobile dock | Selected |
| D17 | Architecture | Keep TypeScript, Vite, CSS architecture and existing dependencies | Confirmed |
| D18 | Financial semantics | No formula, metric, date, currency, property or projection semantics may change | Non-negotiable |
| D19 | Data/privacy | Preserve local-first storage, Google Drive AppData sync, offline, imports and backup behavior | Non-negotiable |

## Information architecture

Keep the five actual primary sections and nested views:
- Net worth — landing experience.
- Portfolio — Holdings, Contributions, Dividends.
- Analytics.
- Settings — Portfolio, Planning, Advanced.
- Log data — Transactions, Snapshots.

Do not create a separate Overview route or split Net Worth into another primary destination.

## Brand assets

The active proposal artwork is the Modern Ascent SVG family in [logo concepts](logo-concepts.md): standalone symbol, light/dark horizontal lockups, favicon study and maskable icon study. Earlier exploration assets have been removed from the proposal branch to keep one coherent direction. These SVGs are still proposal artwork; production `public/` assets and manifest are unchanged.

## Phase 0 acceptance criteria

- [x] Source-level architecture and navigation audit.
- [x] Existing light/dark token and font audit.
- [x] Product semantics and engineering guardrails documented.
- [x] Five-section navigation and nested views mapped.
- [x] Modern Ascent direction selected and coherent proposal SVG family prepared.
- [x] Responsive screen specification documented.
- [ ] Maintainer approves final vector geometry and wordmark execution.
- [ ] Running-app screenshots reviewed at 1440, 1024, 390 and 320 px in light and dark.
- [ ] Contrast review completed for text, controls, focus, charts and semantic states.
- [ ] Screen hierarchy validated against the running application.
- [ ] Implementation split, regression strategy and acceptance tests approved.

## Explicit non-goals

No new dashboard features, stock/live-price feeds, investment recommendations, account types or data models; no framework migration; no rework of sync, storage or import internals; no production branding replacement before approval.
