# Status

Read this first. Last updated 2026-12-08.

## Where things stand

- **Implemented in the app (PR #316):** A1 "Soft Tonal" logo, light theme from PR #316, dark Palette 02, solid tonal layering, no gradients. Functionality unchanged.
- **Not implemented:** the sidebar shell and section layouts in [ui-redesign-spec.md](ui-redesign-spec.md). The app keeps its top header and tab bar.
- **Validated:** tsc, oxlint, oxfmt, vitest, Chromium e2e (156). Colour values in [design-system.md](design-system.md) match the CSS in both themes.
- **Known flake:** `account-lifecycle-visual` fails once in a parallel run ("A sync or save is in progress"). It passes alone on `main` and on this branch. Treated as a sync race, not a styling problem.

## Decisions

| ID  | Decision                                                                                      | Status                      |
| --- | --------------------------------------------------------------------------------------------- | --------------------------- |
| D01 | Personal wealth tracker, not a bank                                                           | Selected                    |
| D02 | Source of truth: the brand guide PDF; production logo files in `brand/final/`                 | Confirmed                   |
| D03 | Logo A1 Soft Tonal. A2 flat is the fallback only                                              | Implemented                 |
| D04 | Light theme: PR #316 palette                                                                  | Implemented                 |
| D05 | Dark theme: Palette 02 (graphite, navy tints, no gradients)                                   | Implemented                 |
| D06 | Gold only in the logo cap (`#D7AE61` dark, `#A87A14` for marks on light). Warnings stay amber | Implemented                 |
| D07 | Dark `--brand` is a light tint (`#9dbad1`), because it is used as text                        | Deviation from handoff      |
| D08 | Keep the top header and tab bar. Sidebar is a follow-up                                       | Deviation from handoff mock |
| D09 | UI font Inter; JetBrains Mono for identifiers; Montserrat only in logo                        | Derived                     |
| D10 | Architecture unchanged: TypeScript, Vite, CSS layers, ECharts                                 | Confirmed                   |
| D11 | Financial semantics, local-first data and sync unchanged                                      | Non-negotiable              |
| D12 | Single logo family in `brand/final/`; original traced logos removed                           | Done                        |
| D13 | No tagline in app or lockups (the package has two conflicting ones)                           | Open                        |

## Deviations from the handoff

- Top header and tab bar kept instead of a sidebar (keeps ids, ARIA roles and 71 test references).
- Dark `--brand` as light tint; navy in `--brand-weak`, logo and tiles.
- Gold `#D7AE61` from the logo SVG, not `#DDAF3F` from the JSON.
- Derived: on-dark A1 pair, `--ink-4`, `--surface-3`, `--line-2` (light), `--brand-hover` and status pairs.
- Lockups added (outlined wordmark, no tagline); the handoff had none.
- Dark purple and rose chart colours are about 2.6 to 2.7:1 (accepted).

## Open items

- [ ] Designer review of the mark as clean vector art (16 and 32 px)
- [ ] Tagline: none, or one (D13)
- [ ] Screenshot baselines at 1440, 1024, 390 and 320 px in both themes
- [ ] Other browsers and PWA install check
- [ ] Follow-up PR: sidebar shell and section layouts from [ui-redesign-spec.md](ui-redesign-spec.md)

## Rules for changes

- Change a token in code and in [design-system.md](design-system.md) in the same commit.
- A new colour needs a source (handoff or derived) and a measured contrast.
- Brand value changes need a new row in the decisions table above.
- Gold is never text. Montserrat is never UI.
- Financial semantics, local-first storage and sync are out of scope for design work.
