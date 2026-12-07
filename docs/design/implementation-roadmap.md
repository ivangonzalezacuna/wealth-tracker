# Proposed implementation roadmap

**Status:** Planning only. This document does not authorize implementation.

## Phase 0 — Discovery and design approval

**Work**
- Inventory actual routes, components, CSS, theme logic, PWA assets, chart wrappers, and responsive behavior.
- Capture representative current screens in light/dark and mobile/desktop.
- Confirm design direction, logo route, typography and color contrast.
- Agree on visual acceptance criteria.

**Exit criteria**
- Maintainer approves a documented design system and screen priorities.
- Existing behavior and data semantics are mapped before changes begin.

## Phase 1 — Brand and foundations

**Work**
- Produce approved logo SVG variants and PWA assets.
- Map design tokens to existing theme architecture.
- Establish shared typography, spacing, surface, border and focus patterns.
- Add or refine reusable primitives only where justified by the current code.

**Risks**
- Theme regressions, insufficient contrast, duplicate CSS systems, icon mismatch.

**Exit criteria**
- Both themes pass contrast review.
- No production calculations or persistence behavior changed.
- Representative components render consistently.

## Phase 2 — Application shell

**Work**
- Refine desktop and mobile navigation, page headers, global actions, theme selection and sync status.
- Preserve offline and sync feedback states, including conflicts and failures.

**Risks**
- Navigation regressions; important sync state becoming less visible.

**Exit criteria**
- All existing destinations remain reachable.
- Keyboard and touch navigation work at supported viewport sizes.

## Phase 3 — Core financial screens

**Work**
- Overview, portfolio, net worth, analytics, goals and projections/retirement.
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

Run the commands supported by the project environment and report results accurately. This proposal branch has not run the application test suite.

## Suggested sequencing

Prefer small implementation PRs after design approval: (1) foundations and brand assets, (2) shell, (3) overview, (4) portfolio and analytics, (5) net worth/goals/projections, (6) data workflows/settings, (7) responsive/accessibility polish. Adjust ordering after source-level dependency mapping.
