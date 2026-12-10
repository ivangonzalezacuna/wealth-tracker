# Roadmap

Wealth Tracker remains a self-hosted, client-only PWA. Core tracking must work
offline. External data is an optional, cached, on-demand enhancement, not a
requirement for opening or editing a portfolio.

## Open work

These are candidates, not delivery commitments.

- **Chart accessibility:** provide keyboard access to the in-canvas toolbox.
  The chart data table and HTML legend are the current accessible alternatives.
- **Configurable reporting currency:** native account currencies and month-end
  snapshot conversion already work, but calculation/display currency is fixed
  to EUR. Any change needs a plan for historical transaction rates and snapshots,
  not just a display setting.
- **ETF mergers:** implement and verify cost-basis carryover for multi-leg fund
  mergers before relying on `foldInto`. Current affected results require checking
  against broker statements.

## Product discovery decisions

- **Cash-flow calendar: discarded.** Investment transactions do not cover household
  bills, and maintaining recurring payments manually would add too much work.
- **More diversification charts: not pursued.** Existing allocation views cover
  the main breakdowns. Another donut would not resolve cost versus market
  exposure or show overlap within ETFs.
- **Return correlation: deferred.** The added value is unclear without verified,
  aligned per-holding return histories. Position values also reflect trades.
- **Property scope: informational only.** Cover a home, shared ownership,
  an inheritance already received or construction in progress. Support a few
  properties without adding rent tracking, repayment ledgers or forecasting.

## Integration decisions

**Frankfurter FX:** retained. Resolve the exact required currency pair/date from
cache first, then fetch on demand. Preserve provider effective dates and local
fetch timestamps. Manual/broker rates remain authoritative. Unavailable rates
must not silently turn foreign balances into EUR.

**ETF metadata APIs (FMP and alternatives):** dropped. Reliability and maintenance
cost did not justify the value. No metadata enrichment phases are queued.

Live price feeds, scheduled data-fetching jobs and background FX polling remain
out of scope. Keep any future integration decision separate from the FX track.
