# Screen blueprints — recommended visual structure

These are implementation-oriented layout decisions grounded in the current template and README. They describe hierarchy and grouping, not a new product specification. Existing features and actions remain in place.

## Global shell

**Desktop**
- Header row: proposed Modern Ascent mark + Wealth Tracker wordmark at left (pending final artwork approval); account/theme controls and sync status at right.
- Primary navigation immediately below, with the five existing sections and a clear active state.
- Content width should remain comfortable for analytical tables; avoid arbitrarily narrowing the app.
- A consistent page heading can be added inside each section where it clarifies context, but do not duplicate labels already obvious from navigation.

**Mobile**
- Keep the tested fixed bottom navigation dock and its current hide/reveal behavior.
- Do not move critical sync status into an inaccessible overflow menu.
- Ensure content has reserved space above the dock, safe-area padding and no horizontal page overflow.
- Keep existing compact sub-tabs and snapshot action alignment unless screenshots reveal a concrete issue.

## Net worth — landing page

Recommended order:
1. Page title and selected time context.
2. Primary net-worth KPI group, with liquid/locked or other distinctions explicitly labeled where already available.
3. Main historical net-worth chart.
4. Account breakdown/details.
5. Goal and planning summaries.
6. Separate property information, clearly marked as informational and outside financial totals.

Do not insert a new generic “welcome dashboard” above the current experience. Keep empty state focused on the first snapshot action.

## Portfolio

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

## Analytics

Recommended grouping:
1. Headline performance/balance metrics and date range.
2. Balance movement explanation, clearly distinct from investment returns.
3. Contributions versus market movement.
4. Monthly return heatmap and annual investment returns.
5. Account allocation and holding allocation as two explicitly distinct panels.
6. Advanced risk section (drawdown, rolling CAGR, risk metrics) with data eligibility note.
7. Income history.

Keep methodology explanations close to TWR/IRR and risk metrics. Do not remove completeness gates or caveats to make the screen look cleaner.

## Log data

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

## Settings

Keep the three existing subgroups:
- Portfolio: Accounts, Holdings, Properties.
- Planning: Contributions, Calculation assumptions, Goals.
- Advanced: Portfolio behavior, Integrations, Cache & sync recovery, Backup, Reports, Configuration history.

Improve subgroup navigation and card-heading rhythm. Preserve per-card draft/save/discard behavior, sync locks and confirmation for destructive actions. Do not flatten all settings into one long form.

## Shared component rules

- Page title: concise, sentence case; one clear primary action at most.
- Metric: label first, prominent value, units and period context, comparison only when defined.
- Card: title + context + body; avoid unnecessary nested card borders.
- Table: left-align identifiers/labels; right-align values; use tabular numerals; keep units in headers; maintain keyboard disclosure behavior.
- Chart: clear title, period, units, legend and accessible data table; do not rely on color alone.
- Form: visible label, helper text where needed, inline validation, explicit unsaved/saved state.
- Destructive action: visually distinct and confirmed.
- Sync state: visible and actionable for offline, pending, syncing, failed and conflict states.

## Visual review checklist

For each blueprint, capture screenshots for:
- Desktop: 1440 × 900 and 1024 × 768.
- Mobile: 390 × 844 and 320 × 720.
- Themes: explicit light and dark.
- Data states: empty, representative data, long labels/large values, validation or error state where relevant.

Compare screenshots before/after for hierarchy, overflow, legibility, density and navigation—not only aesthetic preference.
