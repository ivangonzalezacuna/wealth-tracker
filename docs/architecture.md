# Architecture

A static, offline-capable PWA written in vanilla TypeScript and built with Vite. There is no
application backend: data lives in SQLite (sql.js) in the browser and syncs to the user's own Google
Drive AppData folder.

## Layers

The layers below are listed from the top of the call chain to the bottom; lower layers do not import from higher ones.

| Layer             | Folder                                       | Role                                                                                          |
| ----------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Entry and shell   | `src/main.ts`, `src/app/`, `src/template.ts` | Boot, routing between sections, app-level flows (restore, setup banner, snapshot form)        |
| Views and dialogs | `src/views/`, `src/ui/`                      | Render sections and dialogs from the store, wire events                                       |
| Services and sync | `src/services/`, `src/sync/`, `src/auth/`    | FX lookup, Google sign-in, Drive upload and conflict handling                                 |
| Store             | `src/store/`, `src/cache/`                   | Settings, goals and accounts read through getters; IndexedDB cache for fast startup           |
| Model             | `src/model/`, `src/import/`, `src/backup/`   | Pure calculations (cost basis, drift, forecast, insights), CSV and PDF parsing, backup format |
| Database          | `src/db/`                                    | sql.js connection, schema, migrations, repositories                                           |

`src/model/` stays free of DOM and Vite-only imports. Playwright fixtures import part of it in
plain Node, and `src/db/playwrightImports.test.ts` guards that graph.

## Cross-module calls

Modules that cannot import each other (for example settings forms calling the sync engine) go
through `src/app/bridge.ts`, which `main.ts` fills at start-up. Tests replace it with
`registerBridge` and `resetBridge`.

## Styling

`src/styles.css` declares the cascade layers (`tokens, base, components, views, utilities`) and
imports one stylesheet per concern. All colours, spacing, type sizes, radii, shadows, z-index
layers and durations are tokens in `src/styles/tokens.css`; colours are `light-dark()` pairs, so
light and dark are defined once. Charts read the live tokens through `src/views/charts/theme.ts`.
The breakpoint set is documented at the top of `tokens.css` and enforced by a test.

## Languages

All visible text lives in `src/i18n/{en,de,es}/<area>.ts`. English is the source of truth; German
and Spanish are typed `typeof en`, so a missing message fails the type check. The language is fixed
for the life of a page (changing it reloads), so `t` may be read when a module loads.

- Add a string: add it to the English area file and to both others, then use `t.<area>.<key>`.
  Messages with values are functions; write whole sentences rather than joining fragments.
- Add a language: copy `en/` to a new folder, translate it, and register it in `src/i18n/index.ts`
  and `src/i18n/lang.ts`. Add its date locale in `src/dateFormat.ts` and its ECharts locale in
  `src/views/charts/core.ts`.
- `src/i18n/identical.test.ts` lists the German and Spanish words that equal the English ones; add
  a word there only if it really is the same in that language.
- Store data language-neutral and translate at display time (for example change-history rows).

## Testing

- `yarn test`: Vitest for logic and DOM tests next to the code.
- `yarn test:e2e`: Playwright against a production build served by `preview:e2e`
  (`yarn build:e2e` first). Chromium, Firefox and WebKit run in CI.
- `yarn test:visual`: local screenshot comparison for refactors; capture a baseline with
  `--update-snapshots` on the base commit first. Not part of CI.
- `yarn test:coverage`: unit-test coverage report.

See also [FX model](fx.md), [sql.js and WASM](sqljs-wasm.md) and
[PDF snapshot import](pdf-snapshot-import.md).
