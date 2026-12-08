# UI redesign specification (follow-up, not implemented)

**Status:** Target design for a later PR. The app today keeps its top header and tab bar. Everything here that mentions a desktop sidebar or a five-item dock is the target, not the current shell.
**Scope:** layouts, behaviour and acceptance criteria per screen. Brand and tokens: [brand-identity.md](brand-identity.md), [design-system.md](design-system.md). Data, calculations, sync and offline behaviour stay as they are.
**Mock:** the mock used in round 1 was removed from the repository. Recreate it from this spec when the redesign starts.

## Contents

1. Global rules, token rules and breakpoints (section 1)
2. Screens: Net worth, Portfolio, Analytics, Settings, Log data (sections 2 to 6)
3. Shared components, accessibility and acceptance gates (sections 7 to 10)
4. Blueprints and redesign notes (section 11)

## 1. Global design and responsive rules

### 1.1 Design principles

- Present financial information clearly and calmly; avoid a trading-terminal or bank-marketing aesthetic.
- Use cards for meaningful content groups, not as decoration around every control.
- Keep information density balanced: important summaries first, useful detail close by, and no unnecessary whitespace that hides data.
- Use consistent alignment, spacing, typography, chart conventions, and interaction states across all five primary sections.
- Preserve semantic distinctions in the existing product. In particular, account allocation and holding allocation use different bases.
- Property tracking remains separate from financial totals, goals, returns, forecasts, retirement calculations, and annual reports.

### 1.2 Theme tokens

Implemented values live in [design-system.md](design-system.md). Do not copy token values into this file. Rules that matter for layout:

- Light and dark both use the warm, flat palette of the implementation (ivory and graphite surfaces, navy brand tints).
- Gold is the logo cap only. It is never text, never a status, never a required UI boundary.
- Positive and negative movement must be distinguishable without colour (sign, arrow or text).
- Verify every foreground and background pair in both themes before implementing a screen.

### 1.3 Typography

- Inter: navigation, headings, labels, buttons, explanatory text, tables.
- JetBrains Mono: ISINs and other identifiers only.
- Montserrat: the logo wordmark only (ideally converted to outlines), never UI text.
- Use Inter tabular numerals for all comparable financial values.
- Preserve a clear hierarchy: page title, primary metric, section heading, supporting label, metadata.
- Montserrat appears only inside the logo artwork.

### 1.4 Surfaces and components

- Cards use a consistent radius, subtle border, restrained shadow, and theme-aware surface color.
- Prefer one elevation level for ordinary cards and a second level only for overlays or genuinely prominent content.
- Tables remain tables; do not convert every row into a card on desktop.
- Controls must have visible hover, focus, active, disabled, loading, and error states as applicable.
- Use skeletons only for genuine loading states. Empty, offline, stale, and error states must be distinguishable.

### 1.5 Responsive breakpoints and navigation

Use content-driven breakpoints, with these initial targets for design and QA:

| Viewport          | Layout                                                                  |
| ----------------- | ----------------------------------------------------------------------- |
| 1440 px and wider | Full desktop sidebar; multi-column cards and charts                     |
| 1024–1439 px      | Sidebar retained; tighter gutters and adaptive card grids               |
| 768–1023 px       | Compact/collapsible sidebar; avoid forcing desktop multi-column layouts |
| 320–767 px        | Persistent five-item bottom navigation dock; single-column content      |

The exact CSS breakpoint values may be adjusted after testing the actual application, but the behaviors above are requirements.

**Desktop (768 px and wider):**

- Persistent left sidebar with the five primary destinations: Net Worth, Portfolio, Analytics, Settings, Log Data.
- Main content uses the remaining width and a consistent maximum reading width where appropriate.
- Sidebar can become compact at tablet widths without hiding the current destination or making navigation ambiguous.

**Mobile (below 768 px):**

- Persistent bottom dock with all five destinations, icon and short label.
- Respect device safe-area insets.
- Main content reserves bottom padding so the dock never covers the final card, table action, or form control.
- Keep page-level actions in the page header or a compact overflow menu; do not overload the dock.
- Use touch targets of at least 44 × 44 CSS pixels.
- Horizontal scrolling is allowed only for genuinely tabular data or chart timelines, with an obvious affordance; avoid horizontal page overflow.

### 1.6 Shared chart interaction contract

All interactive charts must:

- Support the existing relevant date/range choices and clearly show the active range.
- Show a precise tooltip on pointer hover and touch/tap; provide a clear way to dismiss or move the selected point on touch.
- Include axis labels, units, date context, and meaningful empty/no-data states.
- Use accessible text summaries or equivalent data tables for users who cannot interpret the visual chart.
- Support keyboard focus and navigation where the chart library and current architecture permit; expose a useful accessible name and summary.
- Avoid implying missing or interpolated values are actual observations.
- Preserve the existing financial formulas and source data. Chart interaction is presentation, not a new calculation layer.
- Remain usable at narrow widths without making labels illegible.

## 2. Net Worth

**Purpose:** Give the user an immediate, trustworthy picture of their overall financial position.

### Desktop layout

1. Page header with title and global period/range selector where supported.
2. Primary summary row:
   - Total Net Worth (visually dominant).
   - Total Assets.
   - Total Liabilities.
3. Main content row:
   - Net Worth Trend chart as the largest card.
   - Account Allocation card as a supporting visualization.
4. Recent Activity card with a small, useful set of latest transactions and a route to the full log.

### Mobile layout

- Header and range selector remain compact and reachable.
- Net Worth is first and most prominent.
- Assets and liabilities appear as two stacked or paired compact cards, depending on width.
- Trend chart follows, with a touch-friendly tooltip and horizontally legible time axis.
- Account Allocation and Recent Activity stack below.
- Avoid shrinking desktop charts into unreadable thumbnails.

### Interactions and states

- Range selection updates the displayed series and active state without changing stored data.
- Tapping a chart point reveals its date and value.
- Recent Activity entries navigate to the corresponding transaction detail/edit flow if one exists.
- Clearly distinguish zero values, unavailable data, and loading.
- Offline state must not imply that cached values are freshly synchronized.

### Acceptance criteria

- Net Worth is the default landing section; do not introduce a separate Overview route.
- The headline net-worth figure, assets, and liabilities use existing calculation sources and match existing behavior.
- Property tracking is excluded from financial totals and related calculations.
- Account allocation uses the existing account-level basis and is not substituted with holding allocation.
- At 320 px, the headline value and its label remain readable without horizontal page scrolling.
- Chart tooltips work with pointer and touch, and the chart has an accessible summary.
- Both themes preserve clear hierarchy and legible chart labels.

## 3. Portfolio

**Purpose:** Provide a precise workspace for holdings and portfolio activity.

### Information architecture

Keep Portfolio as one primary navigation destination with three subsections:

- Holdings
- Contributions
- Dividends

Do not turn these subsections into additional primary navigation items.

### Desktop layout

- Page title and subsection tabs.
- Holdings view: sortable/readable table with the existing supported fields (for example ticker, name, units, price, value, allocation).
- Portfolio Allocation card beside or above the table when space allows.
- Contributions and Dividends views use clear tables or structured lists with relevant totals and date context, preserving current product semantics.

### Mobile layout

- Subsection tabs become a horizontally scrollable tab row or compact selector with clear active state.
- Holdings retain their tabular meaning. Use a compact responsive table with a deliberate horizontal scroll region or a row-detail presentation; do not silently omit columns.
- Keep ticker/name and value visible as the primary scan fields where possible.
- Allocation visualization moves below the holdings list or into a collapsible supporting card.
- Contribution and dividend records remain individually readable and tappable.

### Interactions and states

- Preserve existing sort, filter, edit, add, import, and navigation behavior where present.
- Sort indicators must communicate direction and active sort column.
- Allocation charts use the correct holding-level basis and label the basis.
- No-data, no-match, offline, and load-error states are distinct.
- Do not invent new investment recommendations, trading actions, or portfolio calculations.

### Acceptance criteria

- Holdings, Contributions, and Dividends remain subsections of Portfolio.
- All existing fields and actions remain accessible at desktop and mobile widths.
- Account allocation and holding allocation are never conflated.
- Sorting and any existing filtering remain functional with keyboard and touch.
- Monetary and quantity columns use consistent numeric alignment and formatting.
- Mobile table behavior is discoverable and does not create page-level horizontal overflow.
- No financial calculation or stored data semantics change as part of the visual redesign.

## 4. Analytics

**Purpose:** Explain performance and trends with clear context, not decorative charts.

### Desktop layout

- Page header with supported period controls.
- Performance Over Time as the primary chart card.
- Supporting cards for Allocation and Contributions vs. Returns, using only metrics already supported by the product.
- Related explanatory labels and legends remain close to their charts.

### Mobile layout

- One-column card stack.
- Primary performance chart first, with controls that remain reachable.
- Supporting charts follow in a clear reading order.
- Chart legends wrap or move below the chart; they must not overlap plot content.
- Tooltips open in a touch-friendly way and do not obscure the only relevant data point.

### Interactions and states

- Range selector updates the selected period consistently across the relevant analytics view.
- Hover/tap reveals exact date/category/value details.
- Legends may toggle series only if that behavior is supported by the existing chart/data model; do not imply hidden series are included in visible totals.
- Clearly explain what each metric represents and its basis.
- Empty and insufficient-history states explain why a chart cannot yet show a meaningful trend.

### Acceptance criteria

- Every chart has a title, unit/basis, date context, and understandable legend.
- Performance, allocation, contributions, and returns retain their existing definitions.
- Interactive tooltips work on touch and pointer devices.
- Charts remain legible at 320 px and at 200% zoom without clipped essential labels.
- Color is not the sole distinction between series; use labels, line styles, markers, or patterns as appropriate.
- Analytics presentation does not introduce new forecasts or reinterpret historical results.

## 5. Settings

**Purpose:** Make configuration discoverable without competing visually with financial screens.

### Information architecture

Keep Settings as one primary destination with three grouped areas:

- Portfolio
- Planning
- Advanced

### Desktop layout

- Page title and short orientation text.
- Three clearly separated cards or grouped panels.
- Each group has a concise description and direct entry/action.
- Related options are grouped within their existing area rather than scattered across the page.

### Mobile layout

- Stack the three groups vertically.
- Cards use full-width actions with clear labels.
- Long forms remain single-column with labels above fields.
- Destructive or recovery-sensitive actions are visually distinct and require the existing confirmation behavior.

### Interactions and states

- Preserve existing portfolio configuration, planning, import/export, sync, recovery, and advanced options.
- Explain consequential settings in plain language.
- Show sync/offline status accurately; do not imply cloud sync has completed before confirmation.
- Keep validation errors adjacent to the relevant field and preserve entered values after validation failures where current behavior allows.

### Acceptance criteria

- Portfolio, Planning, and Advanced remain the three Settings groups.
- Every existing setting and action remains reachable.
- Form labels, help text, errors, and focus states are accessible in both themes.
- Import, export, backup, restore, and sync behavior are unchanged.
- Destructive actions cannot be triggered accidentally and retain existing safeguards.
- Settings layout is usable at 320 px without clipped controls.

## 6. Log Data

**Purpose:** Provide an efficient, trustworthy record-management workspace.

### Information architecture

Keep Log Data as one primary destination with two subsections:

- Transactions
- Snapshots

### Desktop layout

- Page header with relevant actions.
- Subsection tabs.
- Transactions: table with date, description, category, amount, balance or other existing fields; filters and export action where supported.
- Snapshots: table/list with date and existing snapshot metadata, plus supported create/view/delete actions.
- Keep table headers visible and align numeric columns consistently.

### Mobile layout

- Subsection selector at the top.
- Filters and export actions move into a compact toolbar or overflow panel.
- Records use either a horizontally scrollable table region or compact row cards that preserve all fields and actions.
- Keep date, description, and amount visible in the first scan.
- Editing/deleting actions must be discoverable without relying on hover.

### Interactions and states

- Preserve existing search, filter, sort, add/edit/delete, snapshot, import, and export behavior.
- Filters communicate active criteria and provide a clear reset action.
- Empty results distinguish “no records exist” from “no records match these filters.”
- Confirm destructive actions using existing safeguards.
- Keep transaction and snapshot concepts distinct.

### Acceptance criteria

- Transactions and Snapshots remain subsections of Log Data.
- Existing records, fields, filters, and actions remain available.
- Filtering and sorting work with keyboard and touch.
- Export output and import behavior are unchanged.
- Destructive operations retain safeguards and provide clear feedback.
- Mobile layout preserves all record information without page-level horizontal overflow.

## 7. Shared reusable component inventory

Build or refine shared components before duplicating patterns across sections:

1. **AppShell** — theme, responsive navigation, page frame, safe-area handling.
2. **DesktopSidebar** — five primary destinations, selected/focus states, compact tablet mode.
3. **MobileNavigationDock** — five destinations, active state, safe-area padding, accessible labels.
4. **PageHeader** — title, optional description, page-level actions.
5. **SectionTabs** — subsections for Portfolio and Log Data, with responsive behavior.
6. **SummaryMetricCard** — label, formatted value, optional comparison/status, accessible reading order.
7. **SurfaceCard** — shared card surface, border, radius, elevation and theme tokens.
8. **ChartCard** — title, period control, chart, legend, tooltip, accessible summary and empty state.
9. **DataTable** — semantic headers, numeric alignment, sorting, responsive overflow/row mode.
10. **FilterToolbar** — search, filters, active-filter summary and reset.
11. **StatusBadge** — semantic status with text/icon, not color alone.
12. **EmptyState / ErrorState / OfflineState / LoadingState** — distinct and reusable feedback.
13. **FormField** — label, help, validation, focus and disabled states.
14. **ConfirmAction** — consistent confirmation for destructive/recovery-sensitive actions.
15. **ThemeControl** — preserve current theme switching and persistence behavior.

Prefer extending existing components and styles over introducing a parallel design system. Keep the existing TypeScript/Vite/CSS architecture and ECharts integration unless implementation inspection demonstrates a concrete need to change them.

## 8. Cross-cutting accessibility and quality requirements

- All interactive controls are keyboard reachable and show a visible focus indicator.
- Use semantic landmarks, headings, buttons, links, labels, and table markup.
- Provide accessible names for icon-only controls.
- Do not encode meaning by color alone.
- Respect reduced-motion preferences; chart transitions must not be required to understand values.
- Text and controls meet WCAG 2.2 AA contrast requirements in both themes, subject to measured verification.
- At 320 px, no essential content or controls are clipped and the page has no unintended horizontal overflow.
- At 200% zoom, core workflows remain operable.
- Touch targets are at least 44 × 44 CSS pixels where practical.
- Error, offline, loading, empty, stale-sync and success states are visually and textually distinct.

## 9. Implementation acceptance gates

The redesign is ready for implementation sign-off only when all of the following are satisfied:

1. Maintainer approves the final logo artwork and its light/dark lockups. The current Layered Identity direction is a direction, not production-ready vector artwork.
2. Maintainer approves this five-section screen specification and responsive navigation behavior.
3. Existing app is captured and reviewed at 1440, 1024, 390 and 320 px in both light and dark themes.
4. A contrast review is completed for text, controls, chart series, focus indicators, and semantic states in both themes.
5. Every existing screen action and data workflow is mapped to the redesigned UI; no behavior is removed by omission.
6. Financial formulas, allocation bases, property-data separation, local-first persistence, sync, offline/PWA, import/export and recovery are regression-tested.
7. All five sections pass the acceptance criteria above on desktop, tablet and mobile.
8. Keyboard-only, touch, reduced-motion and 200%-zoom checks are completed.
9. Production branding and app code remain unchanged until explicit approval to implement.

## 10. Explicit non-goals

- No backend or account-system introduction.
- No change to financial formulas, data model, persistence, synchronization, import/export, or offline behavior.
- No new primary navigation section or separate Overview route.
- No investment advice, trading workflow, or invented financial metric.
- No property values feeding financial totals, goals, returns, forecasts, retirement calculations, or annual reports.
- No replacement of the existing warm light/dark theme foundations.
- No production logo or branding change before explicit approval.

---

## 11. Blueprints and redesign notes

### 11.1 Screen blueprints (visual structure)

These are implementation-oriented layout decisions grounded in the current template and README. They describe hierarchy and grouping, not a new product specification. Existing features and actions remain in place.

#### Global shell

**Desktop**

- Header row: brand-package WT monogram + Wealth Tracker wordmark at left ; account/theme controls and sync status at right.
- Primary navigation immediately below, with the five existing sections and a clear active state.
- Content width should remain comfortable for analytical tables; avoid arbitrarily narrowing the app.
- A consistent page heading can be added inside each section where it clarifies context, but do not duplicate labels already obvious from navigation.

**Mobile**

- Keep the tested fixed bottom navigation dock and its current hide/reveal behavior.
- Do not move critical sync status into an inaccessible overflow menu.
- Ensure content has reserved space above the dock, safe-area padding and no horizontal page overflow.
- Keep existing compact sub-tabs and snapshot action alignment unless screenshots reveal a concrete issue.

#### Net worth — landing page

Recommended order:

1. Page title and selected time context.
2. Primary net-worth KPI group, with liquid/locked or other distinctions explicitly labeled where already available.
3. Main historical net-worth chart.
4. Account breakdown/details.
5. Goal and planning summaries.
6. Separate property information, clearly marked as informational and outside financial totals.

Do not insert a new generic “welcome dashboard” above the current experience. Keep empty state focused on the first snapshot action.

#### Portfolio

Keep the existing three subviews. Within Holdings:

1. Portfolio-level KPI summary.
2. Holdings table with strong numeric alignment and discoverable filters.
3. Purchase-cost allocation and return explanation.
4. Drift/rebalancing section with explanatory language and clear distinction from trade execution.

Contributions:

1. contribution summary,
2. monthly purchases by ETF chart,
3. month-by-month table and projection context.

Dividends:

1. income KPIs,
2. dividend payments,
3. interest,
4. annual breakdown.

Do not combine account allocation and holding allocation into one chart or imply they share the same valuation basis.

#### Analytics

Recommended grouping:

1. Headline performance/balance metrics and date range.
2. Balance movement explanation, clearly distinct from investment returns.
3. Contributions versus market movement.
4. Monthly return heatmap and annual investment returns.
5. Account allocation and holding allocation as two explicitly distinct panels.
6. Advanced risk section (drawdown, rolling CAGR, risk metrics) with data eligibility note.
7. Income history.

Keep methodology explanations close to TWR/IRR and risk metrics. Do not remove completeness gates or caveats to make the screen look cleaner.

#### Log data

Keep Transactions and Snapshots as subviews. In Transactions:

- Ledger heading and import action.
- Search, type filters and select/bulk actions.
- Import CSV panel and review preview.
- Ledger and pagination.

In Snapshots:

- Add monthly snapshot action remains prominent.
- Latest metadata/month strip.
- Search and safe selection/deletion controls.
- Snapshot history list.

Preserve review-before-save and all import undo/recovery states. Do not turn import into an automatic upload.

#### Settings

Keep the three existing subgroups:

- Portfolio: Accounts, Holdings, Properties.
- Planning: Contributions, Calculation assumptions, Goals.
- Advanced: Portfolio behavior, Integrations, Cache & sync recovery, Backup, Reports, Configuration history.

Improve subgroup navigation and card-heading rhythm. Preserve per-card draft/save/discard behavior, sync locks and confirmation for destructive actions. Do not flatten all settings into one long form.

#### Shared component rules

- Page title: concise, sentence case; one clear primary action at most.
- Metric: label first, prominent value, units and period context, comparison only when defined.
- Card: title + context + body; avoid unnecessary nested card borders.
- Table: left-align identifiers/labels; right-align values; use tabular numerals; keep units in headers; maintain keyboard disclosure behavior.
- Chart: clear title, period, units, legend and accessible data table; do not rely on color alone.
- Form: visible label, helper text where needed, inline validation, explicit unsaved/saved state.
- Destructive action: visually distinct and confirmed.
- Sync state: visible and actionable for offline, pending, syncing, failed and conflict states.

#### Visual review checklist

For each blueprint, capture screenshots for:

- Desktop: 1440 × 900 and 1024 × 768.
- Mobile: 390 × 844 and 320 × 720.
- Themes: explicit light and dark.
- Data states: empty, representative data, long labels/large values, validation or error state where relevant.

Compare screenshots before/after for hierarchy, overflow, legibility, density and navigation—not only aesthetic preference.

### 11.2 Redesign exploration (per screen)

**Status:** Consolidated visual direction; validate against live UI before implementation  
**Scope:** All existing primary sections and nested views; no new routes or features

#### Global application shell

Use the brand-package horizontal lockup , product controls and visible sync state. Pending changes, transfer progress, failures, offline state, reconnection and conflict resolution must remain understandable and actionable.

- Desktop: persistent sidebar with the five primary destinations.
- Tablet: compact/collapsible sidebar with clear active destination.
- Mobile: fixed five-item bottom dock, including tested behavior and keyboard semantics.
- Reserve safe-area and bottom-dock spacing so content and actions are never obscured.

#### Net worth — landing experience

This is the existing landing experience, not a new Overview route.

- Give total net worth clear hierarchy with date/period context.
- Separate liquid wealth from total net worth where those metrics already exist.
- Present historical evolution and existing breakdowns without crowding the first viewport.
- Distinguish valuation changes from investment returns.
- Keep property tracking clearly separate: property data does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports.

#### Portfolio

Preserve the existing Holdings, Contributions and Dividends subviews.

##### Holdings

- Make account/security filters discoverable.
- Use aligned numeric columns and stable units.
- Distinguish account allocation (snapshot balances) from holding allocation (purchase-cost basis), as documented.
- Make target drift and buy-only rebalancing suggestions understandable without presenting them as trade instructions.
- Keep TER/fee context visible but secondary.

##### Contributions

- Preserve the existing contribution summary, monthly purchase visualization and table/projection context.
- Keep assumptions and periods visible.

##### Dividends

- Preserve income metrics, dividend payments, interest and annual breakdowns.
- Keep gross/net and date context explicit wherever currently represented.

#### Analytics

- Separate net-worth/balance movement from investment performance.
- Give TWR and IRR clear labels and concise explanations.
- Place date range, data completeness and minimum-history caveats near the relevant chart/metric.
- Group return history, risk metrics and income history coherently.
- Preserve accessible chart data tables and existing ECharts interactions.
- Keep account allocation and holding allocation separate; their bases differ.

#### Log data

Preserve the Transactions and Snapshots subviews.

##### Transactions

- Prioritize search, filters, date, account, security, transaction type and amount.
- Make CSV import preview and duplicate handling clear.
- Keep bulk deletion visibly distinct and confirm destructive actions.
- Do not imply the app provides tax reporting where it only records informational tax/refund history.

##### Snapshots

- Keep the monthly snapshot workflow explicit, with draft and saved states.
- Visually distinguish copied, edited, missing and reviewed values where those states exist.
- Keep statement PDF import mapping and undo discoverable.
- Preserve review-before-save and replacement confirmation.
- Explain that snapshot position changes can include trades and transfers and are not automatically investment returns.

#### Settings

Preserve the existing Portfolio, Planning and Advanced subgroups and their actual settings. Improve scanning and grouping without moving or renaming settings unnecessarily. Keep per-card draft/save/discard behavior, sync locks and confirmation for destructive actions. Do not flatten settings into one long form.

#### Cross-screen invariants

- No new route or feature is implied by these visual recommendations.
- Preserve every existing workflow and its current data semantics.
- Do not change calculations, units, dates, FX, rounding or persisted data.
- Keep offline, sync, conflict, import, backup and recovery states visible and usable.
- Maintain keyboard, screen-reader, touch and reduced-motion behavior.

#### Validation before sign-off

Capture the running implementation in light and dark themes, including empty, representative-data, long-value and error/validation states. Compare actual data density and interactions before finalizing any layout. Do not treat source-level recommendations as proof of live visual quality.
