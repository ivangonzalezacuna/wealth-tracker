# Screen-by-screen redesign exploration

**Status:** Consolidated visual direction; validate against live UI before implementation  
**Scope:** All existing primary sections and nested views; no new routes or features

## Global application shell

Use the proposed Modern Ascent horizontal lockup (pending final artwork approval), product controls and visible sync state. Pending changes, transfer progress, failures, offline state, reconnection and conflict resolution must remain understandable and actionable.

- Desktop: persistent sidebar with the five primary destinations.
- Tablet: compact/collapsible sidebar with clear active destination.
- Mobile: fixed five-item bottom dock, including tested behavior and keyboard semantics.
- Reserve safe-area and bottom-dock spacing so content and actions are never obscured.

## Net worth — landing experience

This is the existing landing experience, not a new Overview route.
- Give total net worth clear hierarchy with date/period context.
- Separate liquid wealth from total net worth where those metrics already exist.
- Present historical evolution and existing breakdowns without crowding the first viewport.
- Distinguish valuation changes from investment returns.
- Keep property tracking clearly separate: property data does not feed financial totals, goals, returns, forecasts, retirement calculations or annual reports.

## Portfolio

Preserve the existing Holdings, Contributions and Dividends subviews.

### Holdings
- Make account/security filters discoverable.
- Use aligned numeric columns and stable units.
- Distinguish account allocation (snapshot balances) from holding allocation (purchase-cost basis), as documented.
- Make target drift and buy-only rebalancing suggestions understandable without presenting them as trade instructions.
- Keep TER/fee context visible but secondary.

### Contributions
- Preserve the existing contribution summary, monthly purchase visualization and table/projection context.
- Keep assumptions and periods visible.

### Dividends
- Preserve income metrics, dividend payments, interest and annual breakdowns.
- Keep gross/net and date context explicit wherever currently represented.

## Analytics

- Separate net-worth/balance movement from investment performance.
- Give TWR and IRR clear labels and concise explanations.
- Place date range, data completeness and minimum-history caveats near the relevant chart/metric.
- Group return history, risk metrics and income history coherently.
- Preserve accessible chart data tables and existing ECharts interactions.
- Keep account allocation and holding allocation separate; their bases differ.

## Log data

Preserve the Transactions and Snapshots subviews.

### Transactions
- Prioritize search, filters, date, account, security, transaction type and amount.
- Make CSV import preview and duplicate handling clear.
- Keep bulk deletion visibly distinct and confirm destructive actions.
- Do not imply the app provides tax reporting where it only records informational tax/refund history.

### Snapshots
- Keep the monthly snapshot workflow explicit, with draft and saved states.
- Visually distinguish copied, edited, missing and reviewed values where those states exist.
- Keep statement PDF import mapping and undo discoverable.
- Preserve review-before-save and replacement confirmation.
- Explain that snapshot position changes can include trades and transfers and are not automatically investment returns.

## Settings

Preserve the existing Portfolio, Planning and Advanced subgroups and their actual settings. Improve scanning and grouping without moving or renaming settings unnecessarily. Keep per-card draft/save/discard behavior, sync locks and confirmation for destructive actions. Do not flatten settings into one long form.

## Cross-screen invariants

- No new route or feature is implied by these visual recommendations.
- Preserve every existing workflow and its current data semantics.
- Do not change calculations, units, dates, FX, rounding or persisted data.
- Keep offline, sync, conflict, import, backup and recovery states visible and usable.
- Maintain keyboard, screen-reader, touch and reduced-motion behavior.

## Validation before sign-off

Capture the running implementation in light and dark themes, including empty, representative-data, long-value and error/validation states. Compare actual data density and interactions before finalizing any layout. Do not treat source-level recommendations as proof of live visual quality.
