# Using the app

## Language

The app is in English, German and Spanish. It starts in your browser's language and you can switch it
on the sign-in screen, in the account menu (side bar on wide screens) or under Settings, Advanced.
Switching reloads the page. Numbers are written the German way (1.234,56) in every language, and
names you typed, CSV files, the privacy page and the installed app name are not translated.

## Saving and Google

Editing needs Google once on the device. After that you can open forms and draft
changes without a connection, and Google is asked only when something is saved:
**Save**, **Add**, confirming a delete, or saving a settings card. If you close or
block the sign-in, nothing is saved and what you typed stays. Saving accepts only
the account the data on the device belongs to; use the sign-in button to switch.

If newer data arrived in the meantime, your input is combined with it. When both
changed the same value you choose which to keep, and a delete stops if the entry
changed. Offline, changes stay on the device until you connect again.
**Force full resync** and **Delete all data** need a connection and are disabled
while offline.

## Typing numbers

Use a comma for cents and decimals: `1234,56`. In money fields a dot groups
thousands, so `1.500` is one thousand five hundred. Input that could mean two
things, such as `1,500`, is refused with a hint. CSV imports follow the format
of the file.

## Accounts and holdings

In **Settings**, add accounts and the holdings you track. Accounts can carry
country, currency, group, contribution and expected-return settings. A security
has one definition even when held in several accounts.

**Add from transactions** previews the securities you bought that are not
holdings yet, and never changes existing ones. A position without a buy in the
last 3 months of your transactions starts as Closed, and a sold-out one starts
unticked. Select the status to switch it, or open a row to change the short name,
then save the holdings.
Active holdings without a recent buy show a "No buy since" hint.

Closing an account preserves its history; reopening does not automatically
restart contributions. Locked pension/retirement balances count toward total
net worth, but not liquid goal progress or the accumulation forecast. Retirement
projections release them from their configured unlock year: in the retirement
drawdown, money still locked at the start joins in January of that year.

The global contribution budget goes to the primary investment account.
Additional accounts can have their own contribution amounts and cadences.
Holding targets enable allocation drift and buy-only rebalancing suggestions;
TER values enable annual fee estimates. These projections are illustrative,
not trading advice.

## Properties (optional)

In **Settings > Portfolio > Properties**, enter the estimated value of the
**whole property** in EUR, your ownership percentage and the estimate date.
For a mortgage, enter **your share of the outstanding principal** and its
statement date. Exclude future interest and leave the amount unknown if unsure.
Changes stay in draft until you select **Save** on the Properties card.

The separate **Net worth** overview shows equity: half of a EUR 420,000 home
minus EUR 140,000 of personal mortgage debt is EUR 70,000 before selling costs
and taxes. It is hidden when empty, and missing mortgage amounts prevent a
complete equity total. Property tracking **does not affect financial totals,
goals, returns, forecasts, retirement calculations or annual reports**.

The optional **Payoff estimate** uses your annual loan interest rate and your
share of the monthly principal-and-interest payment. It assumes both stay
constant and payments start the month after the statement. After an extra
repayment, update the balance and statement date; only change the rate or payment
if needed. The estimate never updates the recorded balance or marks it paid.

Entries sync to Drive and are included in JSON backups. The register keeps only
the latest estimates, with no automatic appreciation, currency conversion or
rent tracking. For a home under construction, enter the current value of land
and completed work and only debt already drawn.

## Monthly snapshots

1. Open **Log data** and add a snapshot for a **completed month**.
2. Enter that month's closing balance for each account, including explicit zero
   where appropriate. Copied balances are starting points, not verified values.
3. Optionally enter **holdings breakdowns** for investment accounts. Values belong
   to an `(account, ISIN)` pair. **Other holdings** accepts additional positions
   without creating holdings configuration or transactions.
4. Review totals, allocations, currency conversions and any replacement of an
   existing month, then select **Save snapshot**.

Each account on **Net worth** shows its change since the same month a year
earlier, deposits included. The header says how old the figure is once two or
more month ends are missing.

Holding subtotals may be below their account balance, but not above it. A remainder
could be cash or unrecorded positions; it is not automatically classified as
cash. Blank holding fields are omitted, not saved as zero. Amber/green field
indicators and Review hints distinguish missing/copied values from edits.
Review also names the accounts still holding a copied balance you never edited.

The month identifies the valuation date, not the entry date: record October's
closing balances as October even when entering them in November. Snapshot
position changes include trades and transfers, so they are not investment returns.

The **+** button opens last month. In the dialog, a month without a snapshot and
the arrow leading to it are shown in the warning colour.

### Import values from a statement PDF

Select **Import PDF** inside the snapshot dialog. Text-based **German
Trade Republic valuation statements** are supported. The statement must be dated
at month-end and match the selected completed month.

Set a combined securities/cash, split-account or positions-only mapping. Imported
fields replace draft values; unrelated fields remain unchanged. **Undo import**
preserves subsequent edits. Finish with the normal **Review > Save snapshot** flow.

Mappings can target investment accounts open in the statement month, including
historical accounts that are no longer primary. Explicitly saved mappings follow
backups and Drive sync, even if the snapshot is cancelled. Edit or reset them in
**Settings > Integrations > Statement imports**.

English layouts, other brokers, scans/OCR and password-protected PDFs are not
supported. See the [PDF import guide](pdf-snapshot-import.md) for limits,
parser contracts and maintenance.

## Transactions and CSV import

Use **Log data > Import CSV** for Trade Republic full transaction history or N26
savings transactions. Review the preview before confirming. Repeated imports
deduplicate by provider ID or deterministic profile-based ID; existing rows are
not overwritten.

You can also add, edit and delete transactions manually, including BUY and SELL.
The ledger supports search, filters and bulk deletion. Cost basis uses the
configured average-cost, FIFO, LIFO or HIFO method.

Every search box finds entries containing all the words you type, in any order.
Escape or the × button empties it.

Standalone fees with an ISIN belong to that holding; fees without one remain
portfolio-level. Imported taxes/refunds are informational cash-flow history,
not jurisdiction-aware tax reporting or filing guidance.
Tax amounts are read as cash flows: negative means paid, positive means
refunded. A tax you type on a buy, sell or dividend is saved as paid; when you edit
a refund, the sign is kept as you type it.

Yearly income is net dividends plus net savings interest. Sales gains and
losses appear next to the year and are not part of the total. A restored backup
whose ledger sells more than was bought is rejected before anything is replaced.

**Settings > Advanced > Reports** downloads a self-contained summary of one
year. It opens with the totals and keeps long lists folded; printing includes
them.

## Portfolio and analytics

**Portfolio** provides holdings, contributions, dividends/interest, allocation
drift and contribution-based rebalancing. Account filters select holdings rows;
they do not produce account-specific transaction cost basis or P&L.

**Analytics** separates net worth growth from investment performance. TWR is
cumulative and adjusts for external flows; IRR is annualized and also reflects
their timing, counting the first measured value as the opening investment.
Both require complete balances and cash-flow records.
Where every holding owned has a month-end value, returns use purchases and sales,
and leave out cash and accounts without holding values. Otherwise they use
deposits and withdrawals. No return shows when purchases have no recorded money
behind them, and IRR waits
for 12 months. Portfolio's total return does not include savings interest, nor
N26 tax entries, or a Trade Republic refund that equals the tax taken on an
interest payment; those count with interest.

Account allocation uses snapshot balances; holding allocation uses purchase
costs, so their totals differ. Risk summaries require 24 recorded months of
investment returns, normally 25 snapshots. A month without a snapshot is bridged:
the next one carries the combined return, and returns and risk become estimates.
A gap across New Year counts in the later year.
The return heatmap has its own history-count gate. It shows the
latest ten years; selecting a year opens its return, market gain, net added and
months (a bottom sheet on phones). Cell colour follows the monthly percentage.

Recorded income follows the latest transaction month rather than today's date.
Amounts are summed without separately deducting tax; gross/net treatment depends
on the source. Income and valuation denominators can cover different accounts.
Income growth per year compares full calendar years only and is hidden until
there are two.

## Goals and projections

Configure named goals and milestones in Settings. Progress uses liquid net worth,
excluding locked accounts. A reached goal stays on the page with the first
month end that met it.

The **Net worth > Projections** card provides forecast scenarios and retirement
withdrawals: fixed monthly amounts, inflation-linked amounts or an annual
percentage of the remaining balance paid monthly. An inflation-linked amount rises
every 12 months from the start. Withdrawal amounts are pre-tax.
Amounts are the euros actually paid on each date. With an inflation rate set, the
chart tooltip adds what an amount is worth today.
Projections assume fixed returns and do not model sequence-of-returns risk.

## Charts and navigation

Charts support zoom/pan, reset, a data table, fullscreen and keyboard-operable
legends. On desktop, use Ctrl + wheel to zoom; on touch screens, pinch to zoom
and swipe sideways to pan. Chart drill-down opens the relevant ledger, snapshot
or holding; on touch screens, use the tooltip's **Open** button.

Expandable table rows respond to click, Enter or Space. The header menu controls
Light, Dark or System theme. Install the PWA through your browser's install or
**Add to Home Screen** action for offline use.

## Using more than one device

Changes to different values on two devices are combined when you sync. If both
changed the same value, you are asked which one to keep, value by value or all
from one side. **Later** keeps sync paused and changes nothing.

While something is waiting to sync, **See changes** in the account menu (or the
sidebar on a laptop) shows the old and new values.

## One tab at a time

Each tab works on its own copy of the database, so only the most recently opened
one saves. Earlier tabs and windows say so and offer **Use here**, which reloads
them with the current data.

## Backup and restore

**Settings > Advanced > Backup & restore** exports a human-readable JSON backup
of accounts, holdings, settings, snapshots, transactions, import metadata and FX
cache. Restore asks for confirmation, replaces local data and explicitly replaces
the Drive copy when sync succeeds. Export a backup before destructive recovery.
The app flags backups older than 30 days.

Restore points are compressed database copies kept in the Drive app-data folder.
Each calendar month with changes keeps its final state, and is listed once the
month is over. The last 12 are kept, and the last 10 points are taken before a CSV import,
a restore, removing an account or holding, deleting snapshots or several
transactions, and resolving a sync conflict. Offline they wait on the device.
Each row says how the point differs from what is on the device now. Tap it to
restore, which works like restoring a file. Delete all data removes them.

When this device and Drive both changed, sync pauses and asks which copy to keep.
Pick one, then confirm. You can export a backup from the same dialog first.

Exports from a development build are named
`wealth-tracker-backup-dev-<date>.json`, and restoring one into a production
build shows a warning.

Old backups containing global holding valuations are rejected without replacing live
data. Use an account-linked backup exported after conversion in the previous release.
