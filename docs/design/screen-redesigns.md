# Screen-by-screen redesign exploration

**Status:** Conceptual recommendations. Confirm current routes and components against source before implementation.

## Global application shell

Create a consistent visual frame with a clear page title, predictable navigation, theme control, and sync status. Sync state is operationally important: pending changes, transfer progress, failures, offline state, reconnection, and conflict resolution must remain visible and understandable. Mobile navigation must not obscure these controls.

## Overview

- Give total net worth a clear primary hierarchy, with date/period context.
- Separate liquid net worth from total net worth where both are shown.
- Present historical evolution and allocation without crowding the first viewport.
- Surface a small number of useful supporting metrics and recent activity.
- Explain comparisons and avoid implying that a valuation change is necessarily investment return.

## Portfolio and holdings

- Make account/security filters discoverable.
- Use aligned numeric columns and stable units.
- Distinguish account allocation (snapshot balances) from holding allocation (purchase-cost basis), as documented.
- Make target drift and buy-only rebalancing suggestions understandable without presenting them as trade instructions.
- Keep TER/fee context visible but secondary.

## Net worth and properties

- Clearly distinguish assets, liabilities, property equity, and liquid wealth.
- Show estimate dates and ownership context.
- Preserve the documented property limitation: property tracking does not affect financial totals, goals, returns, forecasts, retirement calculations, or annual reports.
- Make incomplete mortgage data visibly incomplete rather than implying a definitive equity total.

## Analytics

- Separate net-worth growth from investment performance.
- Give TWR and IRR clear labels and concise explanations.
- Place date range, data completeness and minimum-history caveats near the relevant chart/metric.
- Group income, risk and return history into coherent sections.
- Preserve accessible chart data tables and existing chart interactions.

## Transactions

- Prioritize search, filters, date, account, security, transaction type and amount.
- Make import preview and duplicate handling clear.
- Keep bulk deletion visibly distinct and confirm destructive actions.
- Differentiate informational tax/refund history from tax reporting.

## Monthly snapshots / Log data

- Use a guided month-first workflow with explicit draft and saved states.
- Visually distinguish copied, edited, missing and reviewed values.
- Keep statement PDF import mapping and undo discoverable.
- Preserve review-before-save and replacement confirmation.
- Explain that snapshot position changes can include trades and transfers and are not automatically investment returns.

## Goals and projections

- Show each goal's target, progress basis and milestone.
- Keep locked-account treatment explicit where it affects progress.
- Display scenario assumptions, return assumptions, inflation and withdrawal method next to outputs.
- Make clear that withdrawal amounts are pre-tax and projections are illustrative, not guarantees.

## Retirement

- Use a clear timeline and scenario comparison.
- Explain when locked balances are released under configured unlock years.
- Show withdrawal assumptions and pre-tax status in the result context.
- Avoid false precision; use ranges or scenario bands only where supported by the existing calculation model.

## Settings and account management

- Group settings by user task: portfolio/accounts, contributions/goals, properties, integrations/imports, backup/sync, appearance.
- Use consistent section headers and save/cancel behavior.
- Make destructive, irreversible, and sync-sensitive actions explicit.
- Avoid hiding important sync/conflict states deep in settings.

## Mobile and responsive experience

- Prioritize key balances, dates and primary actions.
- Avoid shrinking desktop tables until text is unreadable.
- Provide intentional compact row/card alternatives or horizontal scrolling.
- Ensure chart tooltips, data tables, and drill-down actions work with touch and keyboard.
- Test long labels, large values, negative values, and localized currency formats.

## Validation before design sign-off

For every screen, capture the current implementation in light and dark themes, document actual interactions and empty/error/loading states, and compare the proposal against real data density. The proposal must not assume features or screen routes that are not present in the source.
