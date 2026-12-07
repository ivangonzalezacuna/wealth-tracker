# Phase 0 — source-based product and design audit

**Audit date:** 2026-12-07  
**Repository baseline:** `main` at `c4f40ee13f23efa5947d12dd07f008524119e7ed`  
**Scope:** source inspection and design discovery; no runtime behavior changed  
**Status:** Desk audit complete. Visual capture and owner sign-off remain open.

## 1. Executive conclusion

Wealth Tracker should be redesigned as a **focused, premium personal-finance instrument**, not as a generic neobank dashboard. The strongest route is to preserve the app's warm editorial foundation, improve hierarchy and consistency, and introduce a distinctive geometric W mark with restrained institutional navy.

The existing product already has thoughtful mobile behavior, data semantics, chart interactions, accessibility patterns, and local-first engineering. A redesign must respect those investments. The highest-value work is visual hierarchy, typography consistency, component rhythm, navigation clarity, and a more ownable identity—not replacing the framework, adding dependencies, or flattening the product into a set of generic cards.

## 2. Verified product architecture

Repository files inspected include `README.md`, `package.json`, `src/template.ts`, `src/nav.ts`, `src/config.ts`, `src/theme.ts`, `src/styles.css`, `src/styles/01-base-nav.css`, `src/styles/06-settings-toasts.css`, `src/styles/08-header-compact.css`, `src/views/settings.ts`, `src/views/icons.ts`, `public/icon.svg`, `public/icon-maskable.svg`, `public/manifest.json`, and representative Playwright tests.

### Product shell and navigation

The actual primary navigation has five sections:
1. Net worth (landing/default section)
2. Portfolio — Holdings, Contributions, Dividends
3. Analytics
4. Settings — Portfolio, Planning, Advanced
5. Log data — Transactions, Snapshots

Navigation is hash-based. The shell uses semantic tab/tab-panel roles, roving tabindex, a mobile navigation dock, active-tab indicators, and scroll-aware behavior. The redesign should preserve these interaction contracts. It should not invent a separate Overview route: Net worth is the current landing experience.

### Screen content and feature density

- **Net worth:** monthly snapshot-derived balance history, account details, goals/planning, and separate property information.
- **Portfolio:** holdings and purchase-cost allocation, contribution history/projection, dividends/interest, drift and rebalancing suggestions.
- **Analytics:** balance movement versus investment returns, TWR/IRR-related measures, return heatmap, annual returns, account and holding allocation, risk analytics, drawdown, rolling CAGR and income.
- **Log data:** transaction ledger, CSV preview/import, monthly snapshot history, snapshot creation and statement PDF import.
- **Settings:** accounts, holdings, properties, contributions, calculation assumptions, goals, portfolio behavior, FX/integrations, cache/sync recovery, backup, reports and configuration history.

The README is the public product contract. In particular, property tracking is informational and does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports. Portfolio account allocation and holding allocation use different bases. Investment risk analytics have history/completeness gates. Those definitions must be preserved visually and textually.

## 3. Verified technical constraints

- TypeScript + Vite; no application backend or shared user database.
- Browser-based PWA; local SQLite via sql.js, IndexedDB persistence/cache, Google Drive AppData sync.
- ECharts 6.1.0 is the charting dependency.
- Styling is split across ordered CSS files imported by `src/styles.css`.
- CSS custom properties live in `src/styles/01-base-nav.css`; dark and explicit light theme overrides are in `src/styles/06-settings-toasts.css`.
- `src/theme.ts` duplicates selected color values as TypeScript constants for chart/inline-render paths. Any token change must update both sources or establish a safe shared token strategy.
- Fonts loaded by `index.html`: Inter and JetBrains Mono. Plus Jakarta Sans is not currently loaded.
- Package scripts include build, unit tests, Playwright, typecheck, lint and format checks.

**Architecture decision:** retain this stack and CSS architecture for the visual redesign. No framework migration and no new runtime styling dependency.

## 4. Verified visual baseline

### Light theme

- Page background: `#f5f4f0`
- Surface: `#ffffff`
- Secondary surface: `#faf9f6`
- Tertiary surface: `#f0ede6`
- Main text: `#0b0b0b`
- Secondary text: `#52514e`
- Borders: `#e0ddd6`, `#ccc9c0`
- Current brand: `#185fa5`
- Positive/negative/warning: `#0f6e56`, `#a32d2d`, `#ba7517`

### Dark theme

- Page background: `#141210`
- Surface: `#1d1b18`
- Secondary surface: `#242220`
- Tertiary surface: `#2a2825`
- Main text: `#f2f0ec`
- Secondary text: `#b8b5ae`
- Borders: `#302e2b`, `#3d3b37`
- Current brand: `#4e9de0`
- Semantic colors are separately adjusted for dark surfaces.

### Existing component language

- Cards use borders, moderate rounding and restrained shadows/elevation.
- KPI values use tabular numerals.
- Inter is the interface font; JetBrains Mono is reserved for identifiers/code-like data.
- Desktop navigation is a horizontally scrollable tab row; mobile uses a fixed dock.
- There are shared dialog shells, toasts, status chips, filters, paginated tables, collapsible settings cards, and chart toolboxes.

### Existing identity

The current app icon is three ascending rounded bars in blue/green on a deep-blue field. It tells a clear “tracking/growth” story and is already integrated into favicon, Apple touch and PWA assets. It is not a W monogram. The three logo concepts in this PR are new exploratory directions, not screenshots of existing assets.

## 5. Existing strengths to preserve

- Clear warm light/dark theme personality.
- Good financial-data density without requiring a server.
- Mobile navigation dock with intentional behavior on long pages.
- Chart zoom/pan, reset, table, fullscreen, keyboard legends and drill-down interactions.
- Accessible tab semantics, roving focus, dialog focus trapping and Escape handling.
- Import previews, undo/recovery, explicit save/review and destructive confirmations.
- Local-first storage, offline behavior, sync status and conflict recovery.
- Comprehensive unit and Playwright coverage.

## 6. Design problems/opportunities to validate visually

These are hypotheses from source structure, not claims that the current rendered UI is defective. They require screenshots and a live walkthrough before implementation:
1. The shell currently gives the product name/subtitle, auth status, sync chip and theme/account menu a compact header arrangement. Test whether brand identity and sync state are sufficiently legible at common widths.
2. Five top-level sections and several nested tab systems create multiple navigation layers. Preserve their semantics but improve visual distinction between global navigation, section sub-navigation and contextual filters.
3. The app has many dense analytical surfaces. Improve hierarchy and whitespace without reducing visible decision-relevant information.
4. Repeated cards/tables/forms need a more coherent typographic and spacing rhythm.
5. The current blue brand is used in links, active states and charts. Any navy shift must distinguish brand emphasis from semantic positive/negative/warning colors and data-series palettes.
6. Settings are organized into multiple groups and cards; improve scanning and discoverability without moving or renaming settings unnecessarily.
7. Mobile layouts are highly intentional; visual changes need tests at the existing 320, 390, 640, 768 and desktop widths rather than relying on desktop-first assumptions.

## 7. Audit gaps — do not pretend these are complete

The repository connector provided source files, not a running browser session. Therefore this pass has **not**:
- captured actual app screenshots at desktop/mobile in both themes;
- inspected real user data density or every empty/loading/error state in a live session;
- measured contrast for every existing component and chart series;
- conducted usability interviews or received owner feedback;
- run the project test suite or built the app from a local checkout;
- verified the existing logo's rendering at every favicon/PWA mask crop.

These are explicit remaining tasks for a true visual sign-off. The current draft includes vector logo concepts to accelerate discussion, not production-ready approval.

## 8. Phase 0 exit recommendation

The desk discovery work is complete enough to select a direction and plan implementation. Before calling Phase 0 fully signed off, the owner should review the logo comparison and screen blueprints, and the team should complete visual capture/contrast review using the running app. Proposed defaults and decisions are in [Phase 0 decisions](phase-0-decisions.md).
