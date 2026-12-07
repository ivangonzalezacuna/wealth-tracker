# Wealth Tracker visual redesign proposal

**Status:** Exploratory proposal — not approved for implementation  
**Direction:** Modern Financial Institution  
**Scope:** Full application experience; documentation and concepts only  
**Branch:** `docs/propose-modern-institution-redesign`

## Executive summary

This proposal explores a more cohesive, professional visual identity for Wealth Tracker, a self-hosted ETF portfolio and net-worth tracker. The proposed direction takes cues from modern financial institutions: precise typography, disciplined information hierarchy, restrained navy/slate accents, and calm data visualization.

The existing warm light and dark theme foundations should remain recognizable. The goal is refinement, not a wholesale change of personality.

**No application source, production branding, database, calculations, persistence, synchronization, imports, or deployment configuration is changed by this proposal.**

## Product context verified from the repository

The README describes a browser-based, offline-capable PWA with local SQLite storage powered by sql.js, IndexedDB persistence, and Google Drive AppData synchronization. It documents portfolio and holdings, net worth, analytics (including TWR and IRR), transactions and CSV imports, monthly snapshots and statement PDF imports, goals, projections and retirement withdrawals, properties, account management, integrations, and backup/sync workflows.

The application uses Vite and TypeScript, ECharts for charts, Vitest and Playwright for tests, and Oxlint/Oxfmt for linting and formatting. The README and package manifest should be treated as the source of truth when implementation planning is revisited.

## Design principles

1. **Trust through restraint:** avoid gradients, decorative financial clichés, excessive color, and noisy surfaces.
2. **Numbers first:** financial values, dates, units, and comparisons must be easy to scan.
3. **Clear meaning:** distinguish net worth, liquid wealth, account balances, cost basis, performance, and cash flows.
4. **Consistent patterns:** use a shared system for navigation, cards, tables, forms, charts, dialogs, and feedback.
5. **Warmth retained:** preserve the current warm neutral background character in both themes.
6. **Responsive by design:** dense tables and chart interactions must remain usable on touch screens and narrow viewports.
7. **Accessible by default:** meaningful contrast, visible focus, keyboard operation, and non-color status cues.
8. **Functional fidelity:** visual changes must not alter financial semantics or data workflows.

## Proposed visual direction

- Primary brand: midnight navy `#0B2D5B`
- Secondary: slate blue `#6F89A8`
- Muted accent: silver `#B8C3D0`
- Existing light background proposal: `#F5F4F0`
- Existing dark background proposal: `#141210`
- Typography proposal: Inter for interface text; JetBrains Mono for financial figures; Plus Jakarta Sans for selected display headings.

These are hypotheses for design exploration, not final approved tokens. Verify actual existing tokens and contrast before implementation. In particular, do not assume the proposed background values are exact current production values without checking the source.

## Proposed information architecture and screen coverage

- **Overview:** net-worth headline, period context, historical trend, allocation, performance and recent activity.
- **Portfolio:** holdings, account filters, allocation, target drift and buy-only rebalancing context.
- **Net worth:** asset/liability composition and clear explanation of liquidity and property treatment.
- **Analytics:** TWR/IRR, income, risk summaries and return history, with metric definitions discoverable.
- **Transactions:** searchable/filterable ledger, import review and safe bulk actions.
- **Snapshots / Log data:** month selection, draft review, statement import mapping and explicit save confirmation.
- **Goals and projections:** progress based on the app's documented definitions; clear assumptions and scenario uncertainty.
- **Retirement:** withdrawal assumptions, timing and pre-tax caveats visible near results.
- **Settings:** accounts, holdings, contributions, goals, properties, integrations, imports, backup, sync and appearance.
- **Global shell:** desktop/mobile navigation, sync state, theme control, responsive dialogs and consistent page headers.

The exact current route/component names and any additional screens should be confirmed by inspecting the implementation before design work begins.

## Risks and non-goals

- Do not change formulas, data definitions, rounding, date handling, FX behavior, or historical records as part of a visual redesign.
- Do not imply property estimates feed financial totals, goals, returns, forecasts, retirement calculations, or reports where the README says they do not.
- Do not imply that projections are guarantees or trading/tax advice.
- Preserve local-first behavior, offline operation, Google Drive conflict handling, import review, and explicit user confirmation.
- Do not add a framework or runtime dependency solely for styling.

## Decisions requested from maintainers

1. Is the Modern Financial Institution direction appropriate?
2. Should the W monogram be the primary mark, or should the wordmark lead?
3. Should Plus Jakarta Sans be introduced, or should the existing typography remain limited to current fonts?
4. Which screens should be redesigned first after approval?
5. Should the visual system favor compact information density or more generous spacing on desktop?

## Review outcome

This document is a discussion artifact. Approval of this proposal should not be interpreted as approval to change production UI. A separate implementation plan/PR should follow explicit design review.
