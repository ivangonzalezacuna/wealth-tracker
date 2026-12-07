# Wealth Tracker visual redesign proposal

**Status:** Consolidated design proposal — final artwork and implementation approval pending  
**Direction:** Modern Ascent identity + modern-minimal interface  
**Scope:** Full application experience; documentation and proposal assets only

## Executive summary

Wealth Tracker is a personal-use wealth and ETF portfolio tracker. The redesign should feel personal, intelligent, confident, contemporary and precise—not like a traditional bank, neobank, trading terminal or generic SaaS dashboard.

The selected direction is **Modern Ascent**: a clear WT monogram with integrated ascending geometry, paired with a restrained horizontal wordmark. The interface uses modern-minimal styling, balanced information density, card-based surfaces and subtle gold accents. Preserve the existing warm light and dark themes.

This proposal changes design documentation and proposal artwork only. It does not authorize production branding or application code changes.

## Decisions established

- Modern-minimal visual direction; personal product character, not traditional-bank styling.
- Modern Ascent is the selected logo direction; final vector execution still awaits maintainer approval.
- Horizontal symbol + “Wealth Tracker” lockup; no tagline.
- Preserve light/dark/system modes and existing backgrounds: light `#F5F4F0`, dark `#141210`.
- Navy identity with subtle gold; slate blue for restrained supporting emphasis.
- Inter and JetBrains Mono only.
- Balanced information density and card-based surfaces.
- Desktop sidebar, compact/collapsible tablet sidebar, persistent five-section mobile bottom dock.
- Interactive charts with pointer/touch details and accessible summaries.
- Keep the five actual primary sections and nested views. Net worth is the landing experience; no separate Overview route.
- Retain TypeScript, Vite, existing CSS architecture, ECharts and current dependencies.
- Preserve financial/data semantics, local-first storage, persistence, Google Drive sync, offline/PWA behavior, imports, exports and recovery workflows.

## Product context

The repository documents a browser-based, offline-capable PWA using local SQLite through sql.js, IndexedDB persistence and Google Drive AppData synchronization. It includes portfolio/holdings, net worth, analytics (including TWR and IRR), transactions and imports, monthly snapshots, goals, projections, retirement withdrawals, properties, account management, integrations and backup/sync workflows.

The implementation uses Vite and TypeScript, ECharts, Vitest, Playwright, Oxlint and Oxfmt. The README, package manifest and source are the implementation sources of truth.

## Screen specification

The five-section responsive specification is in [responsive screen specifications](responsive-screen-specifications.md). It defines layouts, interactions, shared components, mobile behavior, accessibility requirements and acceptance gates. Existing features and nested views remain in scope.

## Visual foundation and logo

- [Design system](design-system.md) records the existing verified theme tokens and selected visual roles.
- [Modern Ascent logo family](logo-concepts.md) contains the current proposed symbol, horizontal light/dark lockups, favicon and maskable icon studies.
- Earlier exploratory SVGs have been removed from the active proposal so the branch presents one coherent direction.

The artwork is not yet production-approved. Existing `public/` branding, PWA manifest and application code remain untouched until explicit approval.

## Risks and non-goals

- Do not change formulas, data definitions, rounding, date handling, FX behavior or historical records.
- Property tracking does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports.
- Do not imply projections are guarantees or trading/tax advice.
- Preserve local-first behavior, offline operation, Google Drive conflict handling, import review, undo/recovery and explicit confirmation.
- Do not add a framework or runtime dependency solely for styling.

## Approval and validation status

The source-level desk audit and product/navigation mapping are complete. Formal implementation sign-off remains pending:
- Final logo artwork and wordmark approval.
- Live browser captures at 1440, 1024, 390 and 320 px in both themes.
- Contrast review and responsive/accessibility validation.
- Maintainer acceptance of the screen specification and regression plan.

See [Phase 0 audit](phase-0-audit.md), [decision register](phase-0-decisions.md) and [implementation roadmap](implementation-roadmap.md).
