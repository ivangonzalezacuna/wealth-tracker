# Phase 0 — design decisions and open approvals

**Status:** Source-grounded decisions recorded; Phase 0 sign-off pending  
**Decision owner:** Wealth Tracker maintainer  
**Scope:** Visual identity and experience only

This register separates confirmed constraints, selected design direction and unresolved approvals. A direction being explored is not equivalent to approval of a specific visual execution.

## Decision register

| ID | Topic | Current decision | Status |
|---|---|---|---|
| D01 | Product positioning | Serious, premium personal wealth instrument; credible and measured, not a neobank or trading terminal | Direction |
| D02 | Visual direction | Modern Financial Institution, warm/editorial interpretation | Selected direction |
| D03 | Logo | Reopen exploration; first Geometric W execution judged too simple and insufficiently institutional | Rejected execution; new round open |
| D04 | Wordmark presentation | Horizontal symbol + “Wealth Tracker” is the required comparison format | Presentation requirement |
| D05 | Production identity | Keep current production icons and manifest until explicit logo approval | Confirmed constraint |
| D06 | Theme | Preserve light, dark and system modes | Confirmed constraint |
| D07 | Backgrounds | Preserve light `#F5F4F0` and dark `#141210` as verified baselines | Confirmed constraint |
| D08 | Brand accents | Explore navy `#0B2D5B`; do not replace all existing interactive blues | Proposed |
| D09 | Supporting accents | Slate `#6F89A8` and silver `#B8C3D0` are restrained supporting colors, not semantic statuses or small text | Proposed |
| D10 | Typography | Inter + JetBrains Mono; no third font in v1 | Confirmed direction |
| D11 | Layout/IA | Refine existing shell; no route or information-architecture rewrite | Confirmed constraint |
| D12 | Density | Preserve analytical density; improve hierarchy and grouping rather than hiding information | Confirmed direction |
| D13 | Surfaces | Restrained surfaces, borders and subtle elevation; avoid generic rounded dashboard tiles | Proposed |
| D14 | Charts | Retain ECharts and existing interaction affordances | Confirmed constraint |
| D15 | Semantic colors | Keep positive, negative, warning and distribution semantics separate from brand navy | Confirmed constraint |
| D16 | Responsive | Preserve mobile dock and tested compact table/dialog behavior | Confirmed constraint |
| D17 | Architecture | Keep TypeScript, Vite, CSS architecture and existing dependencies | Confirmed constraint |
| D18 | Financial semantics | No formula, metric, date, currency, property or projection semantics may change | Non-negotiable |
| D19 | Data/privacy | Preserve local-first storage, Google Drive AppData sync, offline, imports and backup behavior | Non-negotiable |

## Verified theme baseline

See [design system](design-system.md) for the complete source-verified token table. Preserve existing surfaces and semantic colors unless a documented contrast audit demonstrates a problem. The identity palette is not a wholesale replacement for interactive or chart colors.

## Logo exploration reset

The first Geometric W monoline inside a rounded square is not approved and is no longer the active recommendation. The next round must compare three distinct design territories: Ledger Monogram, Institutional Device and Capital Signature. Each must include the same horizontal lockup and light/dark/icon presentations. See [logo concepts](logo-concepts.md).

## Information architecture — verified

Keep the five actual primary sections and nested views:
- Net worth — landing/overview experience.
- Portfolio — Holdings, Contributions, Dividends.
- Analytics.
- Settings — Portfolio, Planning, Advanced.
- Log data — Transactions, Snapshots.

Do not create a separate Overview route or split Net worth into a second primary destination.

## Screen priority

1. App shell, brand and navigation.
2. Net worth landing experience.
3. Portfolio.
4. Analytics.
5. Log data.
6. Settings.

This is sequencing, not permission to omit any existing screen or nested view.

## Phase 0 acceptance criteria

- [x] Source-level architecture and navigation audit.
- [x] Existing light/dark token and font audit.
- [x] Product semantics and engineering guardrails documented.
- [x] Five-section navigation and nested views mapped.
- [x] First logo exploration reviewed and feedback incorporated into revised brief.
- [ ] Three materially distinct second-round logo territories compared in like-for-like horizontal lockups.
- [ ] Maintainer explicitly approves one identity direction and execution.
- [ ] Running-app screenshots reviewed at 1440, 1024, 390 and 320 px in light and dark.
- [ ] Contrast review completed for text, controls, focus, charts and semantic states.
- [ ] Screen hierarchy and blueprints accepted.
- [ ] Implementation split, regression strategy and acceptance tests approved.

## Explicit non-goals

No new dashboard features, stock/live-price feeds, investment recommendations, account types or data models; no framework migration; no rework of sync, storage or import internals; no production branding replacement before approval.
