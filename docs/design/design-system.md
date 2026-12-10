# Design system

Tokens as implemented. Every value below is taken from the CSS and checked against this table. Change a value in the code and here in the same commit.

## Where the tokens live

| Layer                     | File                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| Light tokens              | `src/styles/01-base-nav.css` (`:root`)                                                       |
| Dark tokens               | `src/styles/06-settings-toasts.css`: system preference, explicit dark, explicit light blocks |
| TypeScript mirror         | `src/theme.ts` (`T`, `resolvedT()`)                                                          |
| Categorical chart colours | `src/colors.ts` (`SERIES_PALETTE`)                                                           |
| Chart theme               | `src/views/charts/theme.ts` (reads CSS variables)                                            |

`theme-color` meta, `manifest.json` and the ECharts palette follow the same values.

## Surfaces and text

| Token          | Light     | Dark      | Notes                     |
| -------------- | --------- | --------- | ------------------------- |
| `--bg`         | `#f7f4ec` | `#171d23` | Page                      |
| `--surface`    | `#fdfcf8` | `#202a33` | Cards                     |
| `--surface-2`  | `#f1ede1` | `#283641` | Inset                     |
| `--surface-3`  | `#eae5d6` | `#2b3945` | Derived                   |
| `--line`       | `#e3ddce` | `#35434f` | Hairlines                 |
| `--line-2`     | `#cfc8b5` | `#465662` | Stronger borders          |
| `--line-muted` | `#d9d3c2` | `#3e4c58` | Dividers                  |
| `--ink`        | `#1f2937` | `#f2f1ed` | Text                      |
| `--ink-2`      | `#4b5563` | `#b6c0c8` | Secondary text            |
| `--ink-3`      | `#667085` | `#8f9da8` | Tertiary text             |
| `--ink-4`      | `#646d7d` | `#8794a0` | Axis labels, derived      |
| `--on-solid`   | `#ffffff` | `#171d23` | Text on solid brand fills |

## Brand and charts

| Token              | Light     | Dark      | Notes                                                                 |
| ------------------ | --------- | --------- | --------------------------------------------------------------------- |
| `--brand`          | `#0b2d4b` | `#9dbad1` | Links, selected text. Dark is a light tint because it is used as text |
| `--brand-hover`    | `#174268` | `#b3ccdf` |                                                                       |
| `--brand-border`   | `#5e7f99` | `#3c6585` |                                                                       |
| `--brand-weak`     | `#e5eaec` | `#163851` | Selected backgrounds. Navy lives here in dark                         |
| `--brand-bg-hover` | `#eef1f1` | `#1a3b56` |                                                                       |
| `--brand-chart`    | `#0b2d4b` | `#d9e1e7` | Primary series                                                        |
| `--series-2`       | `#547a99` | `#86a7c0` |                                                                       |
| `--series-3`       | `#9aabb9` | `#587c96` |                                                                       |

Categorical fallback (`SERIES_PALETTE`): `#3b77a3 #2f8570 #9a6a14 #7b5a99 #a94b63 #5c7185`. Chosen so white text on a filled segment is at least 4.5:1. Purple and rose are about 2.6 to 2.7:1 against the dark surface (known, accepted).

## Status

| Token                     | Light                 | Dark                  | Notes                       |
| ------------------------- | --------------------- | --------------------- | --------------------------- |
| `--pos`                   | `#0f6e56`             | `#64c6a0`             | Positive movement           |
| `--neg`                   | `#a32d2d`             | `#f0938b`             | Negative movement           |
| `--warn`                  | `#ba7517`             | `#e0a93b`             | Warnings. Amber, never gold |
| `--ok-bg` / `--ok-fg`     | `#e4f0ea` / `#0f6e56` | `#173a31` / `#64c6a0` |                             |
| `--info-bg` / `--info-fg` | `#e5eaec` / `#0b2d4b` | `#163851` / `#9dbad1` |                             |
| `--warn-bg` / `--warn-fg` | `#fdf3e3` / `#8a5a0b` | `#3a2f14` / `#e0b35a` |                             |
| `--err-bg` / `--err-fg`   | `#f6e4e1` / `#a32d2d` | `#3d2224` / `#f0938b` |                             |
| `--dist-bg` / `--dist-fg` | `#e5eaec` / `#0b2d4b` | `#163851` / `#9dbad1` | Distribution charts         |
| `--neg-border`            | `#e8c4c0`             | `#6a3a3c`             |                             |

## Brand mark and gold

| Token         | Light     | Dark      | Notes                        |
| ------------- | --------- | --------- | ---------------------------- |
| `--logo-1`    | `#0b2d4b` | `#f2f1ed` | Main stroke                  |
| `--logo-2`    | `#21415a` | `#cbd3d9` | Second tone, derived on dark |
| `--logo-gold` | `#d7ae61` | `#d7ae61` | Cap                          |
| `--gold`      | `#a87a14` | `#d7ae61` | Reserved. Not used for text  |

Gold rules: the logo cap is the only use today. `--gold` is reserved for future single accents (for example the active tab marker). On light surfaces `#a87a14` is 3.5:1, so marks only, never text. The handoff value `#DDAF3F` was not used because it did not match the logo SVG.

## Typography

- UI: Inter, with tabular numerals for figures.
- Identifiers (ISIN and similar): JetBrains Mono.
- Montserrat: logo artwork only.

## Verified contrast (measured)

- Ink on background: 13.4:1 light, 15.0:1 dark.
- Ink-3 on surface: 4.8:1 light, 5.2:1 dark.
- Brand text on `--brand-weak` (dark): 6.5:1.
- Positive and negative on dark surface: 7.0:1 and 6.4:1.
- Gold on ivory: 1.9:1 (logo only).

Re-measure after any token change, for every foreground and background pair actually used.

## Deviations from the handoff

- Dark `--brand` is a light tint, not the navy (see above).
- `--ink-4`, `--surface-3`, `--line-2` (light), `--brand-hover` and status pairs are derived, not from the handoff.
- `--on-solid` is text on solid brand fills; it flips to dark in dark mode.
