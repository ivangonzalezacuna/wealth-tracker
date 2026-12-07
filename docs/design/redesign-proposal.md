# Wealth Tracker visual redesign proposal

**Status:** Exploratory design package — not approved for implementation  
**Direction:** Modern Financial Institution, warm/editorial interpretation  
**Scope:** Full application experience; documentation and concept assets only

## Executive summary

Wealth Tracker is a self-hosted personal wealth and ETF portfolio tracker. The redesign should feel like a serious financial instrument: measured, precise, dependable and professionally composed. It should not imitate a retail neobank, trading terminal or generic SaaS dashboard.

Retain the product's warm light and dark themes while improving brand distinctiveness, hierarchy, consistency and responsive behavior. The redesign is visual only: financial meaning, calculations, data handling and established workflows are invariants.

## Decisions already established

- Full visual redesign scope; all existing screens and nested views remain in scope.
- Modern Financial Institution direction, with a warm/editorial character.
- Preserve the existing light and dark theme foundations.
- Keep Inter and JetBrains Mono; do not introduce a third font in the first release.
- Keep the existing five primary sections and nested navigation. Net worth remains the landing/overview experience; do not create a separate Overview route.
- Retain TypeScript, Vite, existing CSS architecture, ECharts and current dependencies.
- Preserve financial/data semantics, local-first storage, persistence, Google Drive sync, offline/PWA behavior, imports, exports and recovery workflows.
- No production branding or application code changes are authorized by this proposal.

## Product context

The repository documents a browser-based, offline-capable PWA using local SQLite through sql.js, IndexedDB persistence and Google Drive AppData synchronization. It includes portfolio/holdings, net worth, analytics (including TWR and IRR), transactions and imports, monthly snapshots, goals, projections, retirement withdrawals, properties, account management, integrations and backup/sync workflows.

The implementation uses Vite and TypeScript, ECharts, Vitest, Playwright, Oxlint and Oxfmt. The README, package manifest and source are the implementation sources of truth.

## Design principles

1. **Institutional confidence:** precise alignment, controlled contrast, disciplined typography and a distinctive identity—not decorative finance clichés.
2. **Numbers first:** financial values, dates, units and comparisons must scan quickly.
3. **Semantic clarity:** distinguish net worth, liquid wealth, account balances, cost basis, performance and cash flows.
4. **System consistency:** coherent navigation, tables, forms, charts, dialogs and feedback.
5. **Warmth retained:** preserve the existing warm-neutral light and dark canvases.
6. **Responsive by design:** dense data remains usable on touch screens and narrow viewports.
7. **Accessible by default:** contrast, visible focus, keyboard operation and non-color status cues.
8. **Functional fidelity:** visual changes must not alter calculations, data meaning or workflows.

## Visual foundation

Verified theme tokens, typography and component constraints are documented in [the design system](design-system.md). The proposed identity palette is an accent system, not a replacement for semantic status colors or all existing interactive blues. No color token is approved for implementation until contrast and live UI review are complete.

## Information architecture and scope

The five actual primary sections are:

- **Net worth:** landing experience and overview.
- **Portfolio:** Holdings, Contributions and Dividends.
- **Analytics.**
- **Settings:** Portfolio, Planning and Advanced.
- **Log data:** Transactions and Snapshots.

All nested views and existing workflows are included. Screen-level proposals are in [screen redesigns](screen-redesigns.md) and [screen blueprints](screen-blueprints.md). Do not invent new routes or features.

## Brand status

The earlier Geometric W SVG is an exploratory study, not an approved identity. The maintainer's feedback is that it reads as too simple and insufficiently institutional. It is superseded as the active recommendation. The revised brief and distinct design territories are recorded in [logo concepts](logo-concepts.md). No logo direction is approved yet.

## Risks and non-goals

- Do not change formulas, data definitions, rounding, date handling, FX behavior or historical records.
- Property tracking does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports.
- Do not imply projections are guarantees or trading/tax advice.
- Preserve local-first behavior, offline operation, Google Drive conflict handling, import review, undo/recovery and explicit confirmation.
- Do not add a framework or runtime dependency solely for styling.

## Phase and approval status

The source-level desk audit and product/navigation mapping are complete. Phase 0 is **not formally signed off**: live browser captures, full contrast review, logo selection and maintainer acceptance remain outstanding. See [Phase 0 audit](phase-0-audit.md), [decision register](phase-0-decisions.md) and [implementation roadmap](implementation-roadmap.md).

No implementation PR should begin until the owner approves the identity and visual direction, screen plans and acceptance criteria. This documentation PR does not authorize production changes.
