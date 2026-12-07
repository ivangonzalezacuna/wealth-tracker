# Proposed implementation roadmap

**Status:** Phase 0 desk audit and design package prepared; visual capture and maintainer sign-off still required. No implementation authorized.

## Phase 0 — Discovery and design decisions

**Completed desk investigation**
- Inspected README, package scripts, main template, navigation parser, configuration defaults, theme/token implementation, ordered CSS layers, settings rendering, PWA manifest/icons and representative Playwright tests.
- Mapped the five actual primary sections and nested views.
- Verified light/dark token values, fonts, app icon direction and key responsive/accessibility contracts.
- Prepared three logo SVG concepts and a visual comparison sheet.
- Prepared a source-based audit, decision register and screen blueprints.

**Still required for formal sign-off**
- Run the app and capture representative screens at 1440×900, 1024×768, 390×844 and 320×720 in explicit light and dark modes.
- Review empty, representative-data, long-value and error/validation states for each primary section.
- Run a contrast audit for text, controls, focus rings, charts and semantic states.
- Have the maintainer select/adjust the logo and accept the decision register.

**Phase 0 exit criteria**
- Maintainer accepts the decision register and screen priorities.
- One logo concept is selected.
- Light/dark color roles pass contrast review.
- Existing feature semantics and data workflows are mapped and frozen for visual-only implementation.

See [Phase 0 audit](phase-0-audit.md), [Phase 0 decisions](phase-0-decisions.md), [screen blueprints](screen-blueprints.md), and [logo concepts](logo-concepts.md).

## Phase 1 — Brand and foundations

**Work**
- Finalize production SVG lockups and PWA assets only after logo approval.
- Map design roles to the existing CSS tokens and mirrored TypeScript values in `src/theme.ts`.
- Establish consistent typography, spacing, surface, border and focus patterns.
- Add or refine reusable primitives only where justified by the current code.

**Risks**
- Theme regressions, insufficient contrast, duplicate CSS systems, icon mismatch.

**Exit criteria**
- Both themes pass contrast review.
- No production calculations or persistence behavior changed.
- Representative components render consistently.

## Phase 2 — Application shell

**Work**
- Refine desktop/mobile header, five-section navigation, nested tabs, page headings, theme selection and sync status.
- Preserve offline and sync feedback states, including conflicts and failures.

**Risks**
- Navigation regressions; important sync state becoming less visible.

**Exit criteria**
- All existing destinations remain reachable.
- Keyboard and touch navigation work at supported viewport sizes.

## Phase 3 — Core financial screens

**Work**
- Net worth (the existing landing/overview), portfolio, analytics, goals and projections/retirement.
- Standardize metrics, charts, tables, filters and contextual explanations.

**Risks**
- Visual changes accidentally obscuring metric definitions, units, caveats or completeness gates.

**Exit criteria**
- Existing financial outputs match before/after for the same fixture data.
- Chart interactions, drill-downs and data tables remain available.

## Phase 4 — Data workflows and settings

**Work**
- Snapshot entry, PDF/CSV import, transactions, account management, properties, integrations, backup and settings.
- Refine review, validation, draft, save and destructive-action states.

**Risks**
- Breaking import mapping, deduplication, conflict resolution or save semantics.

**Exit criteria**
- Existing workflows pass regression tests with representative fixtures.
- Explicit review and confirmation steps remain intact.

## Phase 5 — Responsive refinement and quality

**Work**
- Test mobile/tablet/desktop, long values, localization, empty/error/loading states, keyboard and screen-reader flows.
- Run visual regression checks and existing CI commands.

**Exit criteria**
- Build, typecheck, lint, unit tests and relevant Playwright tests pass.
- No known high-severity accessibility or responsive defects remain.

## Engineering guardrails

- Keep the existing Vite/TypeScript architecture unless a separate proposal justifies change.
- Preserve ECharts and existing chart affordances unless a distinct technical review approves otherwise.
- Do not change SQLite schema, financial calculations, FX behavior, persistence, Google Drive AppData sync, import parsing, backup format, or offline behavior as part of visual-only work.
- Add no runtime dependencies without a documented need and maintainer approval.
- Use deterministic fixtures to compare financial values before and after UI changes.

## Suggested verification commands

The repository package manifest documents:
- `yarn build`
- `yarn test`
- `yarn test:e2e`
- `yarn typecheck`
- `yarn lint`

Run the commands supported by the project environment and report results accurately. The proposal branch has not run the application test suite.
