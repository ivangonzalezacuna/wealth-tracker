# Wealth Tracker

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Netlify Status](https://api.netlify.com/api/v1/badges/a53c2ee7-c5fa-406a-a39b-69e0126bb5bb/deploy-status)](https://app.netlify.com/projects/wealth-tracker-app/deploys)
[![CI](https://github.com/ivangonzalezacuna/wealth-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/ivangonzalezacuna/wealth-tracker/actions/workflows/ci.yml)

A self-hosted investment portfolio and net worth tracker. Runs in the browser as an
offline-capable PWA, with local SQLite storage and Google Drive sync. There is no
application backend or shared user database.

## Quick start

Requires **Node.js 24+** (see `.nvmrc`), **Yarn via Corepack**, and a Google Cloud project with
OAuth credentials and the Drive API enabled. The app uses CSS `light-dark()`, so it needs Chrome 123,
Firefox 120 or Safari 17.5 or newer.

```sh
git clone https://github.com/ivangonzalezacuna/wealth-tracker.git
cd wealth-tracker
corepack enable
yarn install --immutable
cp .env.example .env.local
# Set VITE_GOOGLE_CLIENT_ID in .env.local.
yarn dev
```

Open `http://localhost:5173` and sign in with Google.

### Google Cloud setup

1. Enable the **Google Drive API** in your Google Cloud project.
2. Create an **OAuth 2.0 Client ID** of type **Web application**. Add
   `http://localhost:5173` and your deployment URL as authorized JavaScript origins.
3. Configure Google Auth Platform **Branding**: app name, support email, home
   page, authorized domain and privacy policy URL (`<your-site>/privacy.html`).
   Update the contact link in `privacy.html` before self-deploying.
4. Add the `https://www.googleapis.com/auth/drive.appdata` scope under **Data Access**.
5. Configure an **External** audience. Testing mode is suitable for development;
   publish the production app to avoid Testing-mode grant expiry. The
   `drive.appdata` scope is non-sensitive; branding choices or other scopes may
   introduce separate Google verification requirements.

Only the hidden app-data folder is accessible, not ordinary Drive files, Sheets,
email or contacts. Each Google account has its own data. Use separate Google
Cloud projects and OAuth clients for development and production to isolate their
Drive data; the development marks alone do not prevent sync.

### Environment and deployment

Keep local configuration in the git-ignored `.env.local`; see [.env.example](.env.example).

| Variable                | Purpose                                          |
| ----------------------- | ------------------------------------------------ |
| `VITE_GOOGLE_CLIENT_ID` | Public OAuth Client ID                           |
| `VITE_APP_ENV`          | Optional override: `DEVELOPMENT` or `PRODUCTION` |

Unset, `VITE_APP_ENV` is `DEVELOPMENT` on the local dev server and on
non-production Netlify deploys, and `PRODUCTION` otherwise.

Deploy to any static host with build command `yarn build` and output directory
`dist/`. Set the environment variables in the host's settings and authorize its
origin in Google Cloud.

[netlify.toml](netlify.toml) supplies the Netlify build and security headers.
Other hosts should apply equivalent headers, including the CSP permissions for
WASM, the same-origin PDF worker, Google APIs and `api.frankfurter.dev`.

## Data, privacy and sync

- **Working data:** sql.js runs SQLite in the browser; writes are persisted in
  IndexedDB. A separate IndexedDB cache accelerates startup.
- **Cloud copy:** the SQLite file syncs to your Google Drive AppData folder.
  Writes are local first and upload automatically when connected.
- **Optional FX lookup:** Frankfurter receives currency codes and dates, not
  balances, transactions or documents. Results are cached locally.
- **Statement PDFs:** processed locally with PDF.js; documents and extracted
  text are not uploaded or included in backups.

OAuth access tokens last about an hour and are stored in memory and
`localStorage`. Reconnecting requires a user click; the app does not open
authentication popups in the background. Once a browser is set up, editing
continues offline or after token expiry. Cancelling reconnection leaves changes
on the device.

The header sync chip shows pending changes, transfer progress, failures and
offline state. Select it to reconnect or retry. A browser that has never synced
loads Drive before publishing its own data, rather than overwriting Drive with
an empty database.

If both copies changed, the app compares them with the copy it stored at the last
sync. Changes to different values are combined. Where the same value changed on
both sides, sync pauses and you choose each value (this device or Drive). Select
the chip or use **Settings > Advanced > Sync & diagnostics > Resolve sync conflict** to
reopen the choice. Without a stored copy, after a delete-everything on another
device, or when the combined data would be invalid, you instead export a backup
and choose which whole copy to keep. Cancelling preserves both copies. Drafts remain
available, but saving requires resolution and an explicit retry. Keeping a local
copy with no snapshots, transactions or property entries is blocked.

While changes are waiting to sync, **See changes** (in the account menu, or in
the sidebar on larger screens) lists them.

Signing out attempts to sync and warns if changes remain local. It revokes the
current token but does not erase local data. See the [privacy policy](privacy.html)
for storage and deletion details.

Signing in with a different Google account removes the previous account's data from
the device before loading the new one. If that data has changes that never reached
Drive, the app asks first and offers a backup.

## Using the app

The user manual lives in [docs/using-the-app.md](docs/using-the-app.md).

## Currency model and limitations

Reporting and display currency is **EUR**, not configurable. Accounts can have
native currencies; snapshot Review converts entered foreign amounts at the
snapshot month's closing FX rate. Missing rates block conversion rather than
silently saving foreign balances as EUR; retry or explicitly enter converted EUR.

Transactions store their original `currency` and a date-specific `fxRate`
**from that currency to EUR**. For example, `100 USD` at `0.92` is `92 EUR`.
Broker-provided/manual rates remain authoritative; optional Frankfurter lookups
help resolve missing context. There are no live prices or background FX polling.

**Fund merger cost-basis carryover is not implemented.** The `foldInto` field does
not yet consolidate multi-leg fund mergers. Cross-check affected cost basis and
realized P&L against broker statements. Monthly purchase/contribution figures
measure BUY activity, not net cash invested after sales.

## Development

The app uses vanilla TypeScript, Vite, sql.js, IndexedDB, Apache ECharts and PDF.js.

```sh
yarn lint          # oxlint unused-code errors, then formatting check
yarn lint:fix      # oxlint fixes, then formatting
yarn format        # Formatting only
yarn typecheck     # Source, browser tests, scripts and configuration
yarn test          # Vitest unit/DOM tests
yarn test:coverage # Vitest with a coverage report
yarn build:e2e     # Production build for the E2E server (dist-e2e)
yarn test:e2e      # Playwright: Chromium, Firefox and WebKit, against build:e2e
yarn test:visual   # Local screenshot comparison for refactors
yarn build
```

CI runs lint, typecheck, unit tests and build on pull requests and pushes to
`main`. A browser matrix also runs E2E and production PDF/CSP/offline checks.
The dependency audit runs on pull requests to `main` and weekly. High or critical
advisories in production dependencies fail it; development-only findings are warnings.
Dependabot proposes grouped weekly updates.

Keep comments for invariants, units, compatibility and non-obvious decisions,
not line-by-line narration. Tests should call production code or exercise real
interactions rather than reproduce implementation logic.

- [Architecture](docs/architecture.md)
- [FX model](docs/fx.md)
- [sql.js and WASM maintenance](docs/sqljs-wasm.md)
- [PDF snapshot import maintenance](docs/pdf-snapshot-import.md)
- [Roadmap](ROADMAP.md)

### Theme and brand

Every colour token is defined once in `src/styles/tokens.css` as
`light-dark(light, dark)`. The theme follows the OS, and the header menu forces
light or dark through `data-theme`. Charts and the `theme-color` meta read the
live tokens; `index.html` and `manifest.json` carry literal copies that a unit
test keeps in step. Change a colour in that one file and re-check contrast for the
pairs it touches.

The logo is the flat A1 "Soft Tonal" mark (`src/ui/brandMark.ts`, recoloured
through `--logo-1`, `--logo-2` and `--logo-gold`). Gold appears only in the logo cap,
never as text. The UI font is Inter and code uses JetBrains Mono, both self-hosted through Fontsource packages; Montserrat belongs to logo artwork only.

### Adding a CSV provider

Create an `ImportProfile` in `src/import/profiles/<bank>.ts`, then register it in
`src/import/profiles/index.ts`. Profiles define column mappings, locale/date
rules, transaction types and identifying headers. Follow the existing Trade
Republic and N26 profiles and add fictional fixtures in `src/import/parse.test.ts`.
Unmapped types must appear in the preview rather than disappear silently.
