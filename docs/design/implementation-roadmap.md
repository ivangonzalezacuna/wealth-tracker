# Proposed implementation roadmap

**Status:** Source audit and responsive screen specification drafted; formal design sign-off and live visual validation pending. No implementation authorized.

## Phase 0 — Discovery, source audit and design decisions

### Completed
- Inspected README, package scripts, main template, navigation parser, configuration defaults, theme/token implementation, ordered CSS layers, settings rendering, PWA manifest/icons and representative Playwright tests.
- Mapped the five actual primary sections and nested views.
- Verified light/dark token values, fonts, app icon direction and key responsive/accessibility contracts.
- Documented financial semantics, architecture constraints and regression guardrails.
- Prepared source-based audit, decision register, screen blueprints and responsive screen specification.
- Consolidated the logo proposal to one Modern Ascent WT monogram family: standalone symbol, horizontal light/dark lockups, favicon study and maskable icon study. Removed superseded concept artwork and reconciled the identity documents.
- Recorded the selected modern-minimal interface, balanced density, card-based surfaces, subtle gold, hybrid responsive navigation and interactive chart direction.

### Still required for formal sign-off
- Maintainer approval of the Modern Ascent vector geometry, wordmark proportions and light/dark lockups.
- Run the app and capture representative screens at 1440×900, 1024×768, 390×844 and 320×720 in explicit light and dark modes.
- Review empty, representative-data, long-value and error/validation states across all five primary sections and nested views.
- Complete contrast review for text, controls, focus rings, charts and semantic states.
- Validate the responsive screen specification against actual application behavior and obtain maintainer approval of the implementation acceptance criteria.

### Phase 0 exit criteria
- Logo artwork and wordmark explicitly approved.
- Screen plans accepted against actual running app behavior.
- Light/dark color roles pass contrast review.
- Existing feature semantics and data workflows are mapped and frozen for visual-only implementation.
- Regression and accessibility test plan accepted.

See [Phase 0 audit](phase-0-audit.md), [Phase 0 decisions](phase-0-decisions.md), [screen blueprints](screen-blueprints.md), [screen redesigns](screen-redesigns.md), [responsive screen specifications](responsive-screen-specifications.md), [design system](design-system.md) and [logo concepts](logo-concepts.md).

## Phase 1 — Brand and foundations

- Finalize production SVG lockups and PWA assets only after explicit logo approval.
- Map design roles to existing CSS tokens and mirrored TypeScript values in `src/theme.ts`.
- Establish consistent typography, spacing, surface, border and focus patterns.
- Add/refine reusable primitives only where justified by the current code.

**Exit:** both themes pass contrast review; representative components render consistently; no calculations or persistence behavior change.

## Phase 2 — Application shell

- Refine desktop sidebar, compact tablet navigation, persistent five-item mobile bottom dock, nested tabs, page headings, theme selection and sync status.
- Preserve offline and sync feedback states, including conflicts and failures.

**Exit:** all existing destinations remain reachable; keyboard and touch navigation work at supported viewports.

## Phase 3 — Core financial screens

- Net worth landing experience, Portfolio (Holdings/Contributions/Dividends) and Analytics.
- Standardize metrics, interactive charts, tables, filters and contextual explanations without changing meaning.

**Exit:** financial outputs match before/after for identical fixture data; chart interactions, drill-downs and data tables remain available.

## Phase 4 — Log data and settings

- Transactions, Snapshots, statement PDF/CSV import, account management, properties, integrations, backup and settings.
- Refine review, validation, draft, save and destructive-action states.

**Exit:** existing workflows pass regression tests; explicit review and confirmation steps remain intact.

## Phase 5 — Responsive refinement and quality

- Test mobile/tablet/desktop, long values, localization, empty/error/loading states, keyboard and screen-reader flows.
- Run visual regression checks and existing CI commands.

**Exit:** build, typecheck, lint, unit tests and relevant Playwright tests pass; no known high-severity accessibility or responsive defects remain.

## Engineering guardrails

- Keep Vite/TypeScript and the existing CSS architecture.
- Preserve ECharts and existing chart affordances.
- Do not change SQLite schema, financial calculations, FX behavior, persistence, Google Drive AppData sync, import parsing, backup format or offline behavior.
- Add no runtime dependencies without a documented need and maintainer approval.
- Use deterministic fixtures to compare financial values before and after UI changes.

## Suggested verification commands

The package manifest documents `yarn build`, `yarn test`, `yarn test:e2e`, `yarn typecheck` and `yarn lint`. Run commands supported by the project environment and report results accurately. The documentation/concept branch has not run the application test suite or a live browser audit.
