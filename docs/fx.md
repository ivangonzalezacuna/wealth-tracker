# Foreign exchange

How the app converts amounts in other currencies, and where the code for it lives.

## Currency model

The app calculates and displays in one currency, `APP_CURRENCY` (EUR). A transaction in
another currency carries `fxRate`, the multiplier from one unit of its currency to one unit of
`APP_CURRENCY`, so `amountInBase = amount * fxRate`. A missing or invalid rate on a
non-base transaction logs a warning and yields `NaN`, so callers must handle bad data
explicitly. The conversion helpers are in `src/fx.ts`.

## Rate lookup

`src/services/fxRateService.ts` is the only entry point for rates; nothing else should import
the provider or the repository. Lookup order:

1. The local `fx_rates` table in SQLite, keyed by base, target and date.
2. On a miss, a live fetch from Frankfurter, stored in the table.
3. On any network or provider error, `null`. Callers fall back to their own behaviour.

Month-end lookups use the last calendar day of the month and rely on Frankfurter returning the
nearest prior trading day. `effectiveDate` on the record is the date the provider actually
used, which differs from the requested date on weekends and holidays.

The service is switched by the `fx_integration_enabled` setting. When disabled, every lookup
returns `null` without touching the cache or the network, so single-currency users stay
fully offline.

## Provider

`src/services/frankfurter.ts` is a plain HTTP fetcher for the Frankfurter v2 single-pair
endpoint, `GET /v2/rate/{base}/{quote}[?date=YYYY-MM-DD]`. It needs no API key, returns the
latest rate when no date is sent, and keeps no state. There is no documented rate limit; the
app only fetches on demand and never polls. Failures throw `FrankfurterOfflineError` for
network problems and `FrankfurterError` for HTTP errors or unexpected response shapes.

## Snapshots

`main.ts` passes `normalizeSnapshotReview` to the snapshot dialog. It resolves month-end rates
before review, and Save stores exactly the reviewed EUR amounts without converting again.

## Telemetry

`src/db/repositories/fxTelemetry.ts` records operational status for the integration: last
successful fetch, last request URL and error, request and cache-hit counts, normalization
counters, and per-month counters. The `fx_telemetry` and `fx_telemetry_monthly` tables are
left out of backup and restore on purpose. They describe this device, not the user's data.
