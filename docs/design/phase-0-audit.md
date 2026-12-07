# Phase 0 — source-based product and design audit

**Audit date:** 2026-12-07  
**Repository baseline:** `main` at `c4f40ee13f23efa5947d12dd07f008524119e7ed`  
**Scope:** source inspection and design discovery; no runtime behavior changed  
**Status:** Source-level desk audit complete; formal Phase 0 sign-off pending

## 1. Executive conclusion

Wealth Tracker should be redesigned as a focused, premium personal-finance instrument, not as a generic neobank dashboard. Preserve the app's warm editorial foundation, improve hierarchy and consistency, and develop a distinctive institutional identity. The first Geometric W execution was reviewed and judged too simple and insufficiently institutional; it is superseded. The next logo round must explore materially different constructions rather than minor variations of that mark.

The existing product has thoughtful mobile behavior, data semantics, chart interactions, accessibility patterns and local-first engineering. The highest-value work is visual hierarchy, typography consistency, component rhythm, navigation clarity and a more ownable identity—not replacing the framework, adding dependencies or flattening the product into generic cards.

## 2. Verified product architecture

Repository files inspected include `README.md`, `package.json`, `src/template.ts`, `src/nav.ts`, `src/config.ts`, `src/theme.ts`, `src/styles.css`, ordered CSS layers, settings rendering, PWA assets/manifest and representative Playwright tests.

### Product shell and navigation

The actual primary navigation has five sections:
1. Net worth (landing/default section)
2. Portfolio — Holdings, Contributions, Dividends
3. Analytics
4. Settings — Portfolio, Planning, Advanced
5. Log data — Transactions, Snapshots

Navigation is hash-based. The shell uses semantic tab/tab-panel roles, roving tabindex, a mobile navigation dock, active-tab indicators and scroll-aware behavior. Preserve these interaction contracts. Do not invent a separate Overview route: Net worth is the current landing experience.

### Screen content and feature density

- **Net worth:** monthly snapshot-derived balance history, account details, goals/planning and separate property information.
- **Portfolio:** holdings and purchase-cost allocation, contribution history/projection, dividends/interest, drift and rebalancing suggestions.
- **Analytics:** balance movement versus investment returns, TWR/IRR-related measures, return heatmap, annual returns, account and holding allocation, risk analytics, drawdown, rolling CAGR and income.
- **Log data:** transaction ledger, CSV preview/import, monthly snapshot history, snapshot creation and statement PDF import.
- **Settings:** accounts, holdings, properties, contributions, calculation assumptions, goals, portfolio behavior, FX/integrations, cache/sync recovery, backup, reports and configuration history.

The README is the public product contract. Property tracking is informational and does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports. Portfolio account allocation and holding allocation use different bases. Investment risk analytics have history/completeness gates. Preserve those definitions visually and textually.

## 3. Verified technical constraints

- TypeScript + Vite; no application backend or shared user database.
- Browser-based PWA; local SQLite via sql.js, IndexedDB persistence/cache, Google Drive AppData sync.
- ECharts 6.1.0 is the charting dependency.
- Styling is split across ordered CSS files imported by `src/styles.css`.
- CSS custom properties live in `src/styles/01-base-nav.css`; dark and explicit light theme overrides are in `src/styles/06-settings-toasts.css`.
- `src/theme.ts` duplicates selected color values as TypeScript constants for chart/inline-render paths. Any token change must update both sources or establish a safe shared token strategy.
- Fonts loaded by `index.html`: Inter and JetBrains Mono. Plus Jakarta Sans is not currently loaded and is not proposed for v1.
- Package scripts include build, unit tests, Playwright, typecheck, lint and format checks.

**Architecture decision:** retain this stack and CSS architecture. No framework migration and no new runtime styling dependency.

## 4. Verified visual baseline

### Light theme
- Page background: `#f5f4f0`
- Surface: `#ffffff`; secondary: `#faf9f6`; tertiary: `#f0ede6`
- Main text: `#0b0b0b`; secondary: `#52514e`
- Borders: `#e0ddd6`, `#ccc9c0`
- Current brand: `#185fa5`
- Positive/negative/warning: `#0f6e56`, `#a32d2d`, `#ba7517`

### Dark theme
- Page background: `#141210`
- Surface: `#1d1b18`; secondary: `#242220`; tertiary: `#2a2825`
- Main text: `#f2f0ec`; secondary: `#b8b5ae`
- Borders: `#302e2b`, `#3d3b37`
- Current brand: `#4e9de0`
- Semantic colors are separately adjusted for dark surfaces.

### Existing component language and identity

Cards use borders, moderate rounding and restrained shadows. KPI values use tabular numerals. Inter is the interface font; JetBrains Mono is reserved for identifiers/code-like data. Desktop navigation is a horizontally scrollable tab row; mobile uses a fixed dock. Shared dialogs, toasts, status chips, filters, paginated tables, settings cards and chart toolboxes are present.

The current production icon is three ascending rounded bars in blue/green on a deep-blue field and is integrated into favicon, Apple touch and PWA assets. It is not a W monogram. First-round W SVGs in this PR are superseded concept studies, not production assets.

## 5. Existing strengths to preserve

- Warm light/dark theme personality and analytical data density.
- Mobile navigation dock and its intentional long-page behavior.
- Chart zoom/pan, reset, table, fullscreen, keyboard legends and drill-down interactions.
- Accessible tab semantics, roving focus, dialog focus trapping and Escape handling.
- Import previews, undo/recovery, explicit save/review and destructive confirmations.
- Local-first storage, offline behavior, sync status and conflict recovery.
- Existing unit and Playwright coverage.

## 6. Design opportunities to validate visually

These are source-based hypotheses, not claims that the rendered UI is defective:
1. Test whether brand identity and sync state are sufficiently legible in the compact shell.
2. Improve distinction between global navigation, section sub-navigation and contextual filters without changing route structure.
3. Improve hierarchy and whitespace across dense analytical surfaces without hiding decision-relevant information.
4. Normalize typographic and spacing rhythm across cards, tables and forms.
5. Separate identity navy from interactive/focus blues, chart series and semantic colors.
6. Improve Settings scanning without moving or renaming settings unnecessarily.
7. Validate mobile behavior at existing 320, 390, 640, 768 and desktop widths.

## 7. Audit gaps — not complete

The repository connector provided source files, not a running browser session. This pass has not:
- captured actual app screenshots at desktop/mobile in both themes;
- inspected every live empty/loading/error state or representative user-data density;
- measured contrast for every component and chart series;
- conducted usability interviews;
- run the project test suite or built the app from a local checkout;
- verified production icon rendering at every favicon/PWA mask crop.

These remain required for visual sign-off. No live-browser or test result should be inferred from this desk audit.

## 8. Phase 0 exit recommendation

The source-level audit is complete and the documentation has been reconciled around the verified five-section information architecture and current engineering constraints. Phase 0 is **not formally complete** until the second-round identity comparison, live screen captures, contrast review and maintainer approvals are finished. See [Phase 0 decisions](phase-0-decisions.md), [logo concepts](logo-concepts.md), [screen redesigns](screen-redesigns.md) and [implementation roadmap](implementation-roadmap.md).
