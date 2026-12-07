# Proposed design system

**Status:** Source-grounded design tokens and component principles; not wired into the application.

## Direction

A warm, editorial take on a modern financial institution: quiet, precise, readable and data-led. Retain the current warm canvas and dark charcoal-brown theme. Introduce a stronger navy identity primarily through the logo and carefully selected brand accents, not by recoloring every chart or status.

## Verified existing tokens

The current values below are read from `src/styles/01-base-nav.css`, `src/styles/06-settings-toasts.css` and `src/theme.ts`. Preserve them as the baseline unless a reviewed contrast issue requires a change.

| Role | Light | Dark |
|---|---|---|
| Page background | `#F5F4F0` | `#141210` |
| Surface | `#FFFFFF` | `#1D1B18` |
| Secondary surface | `#FAF9F6` | `#242220` |
| Tertiary surface | `#F0EDE6` | `#2A2825` |
| Main text | `#0B0B0B` | `#F2F0EC` |
| Secondary text | `#52514E` | `#B8B5AE` |
| Border | `#E0DDD6` | `#302E2B` |
| Strong border | `#CCC9C0` | `#3D3B37` |
| Current interactive brand | `#185FA5` | `#4E9DE0` |
| Positive | `#0F6E56` | `#2DB88A` |
| Negative | `#A32D2D` | `#E06060` |
| Warning | `#BA7517` | `#D4A020` |

## New identity palette proposal

| Role | Proposed value | Intended use |
|---|---|---|
| Midnight navy | `#0B2D5B` | Primary logo field, brand lockup, restrained brand emphasis |
| Slate blue | `#6F89A8` | Secondary brand graphics, selected chart series only after chart review |
| Muted silver | `#B8C3D0` | Illustration, subtle dividers and secondary logo treatment |

Do not use silver or mid-slate as small text on light backgrounds. Keep semantic colors (positive, negative, warning, info) separate from the brand palette. Keep the existing dark interactive blue until contrast testing proves a better replacement. A candidate light/dark logo treatment may use navy/ivory without requiring the UI's interactive blue to change.

## Typography

- **Interface/body/headings:** Inter (already loaded in `index.html`).
- **Financial values and technical identifiers:** JetBrains Mono only where tabular alignment or code-like semantics help.
- Use tabular numerals for balances, percentages, quantities and dates.
- Do not add Plus Jakarta Sans in the first release. One interface family plus a specialist numeric family is sufficient.

## Layout and spacing

The current system uses a 4–24 px spacing vocabulary, compact controls, 8/12 px card radii, and multiple mobile-specific overrides. Do not replace these wholesale. Normalize only where audit screenshots reveal inconsistencies. Retain 44 px navigation hit areas and existing phone-specific density patterns where tests require them.

## Component principles

- **App shell:** stable five-section navigation, visible sync state, brand and theme/account controls.
- **Page heading:** title, context/date range, optional single primary action.
- **Metric cards:** label, value, units/period, optional comparison and definition/help affordance.
- **Tables:** aligned numeric columns, sticky headers only where helpful, responsive overflow or alternate mobile presentation, explicit empty/loading/error states.
- **Charts:** restrained gridlines, labeled axes, accessible data table, clear series naming, keyboard-operable legends and touch-friendly controls.
- **Forms:** persistent labels, inline validation, clear draft/saved state and confirmation for destructive actions.
- **Dialogs:** focus management, escape behavior, clear primary/secondary actions.
- **Status:** text plus icon/shape; never rely on color alone.
- **Feedback:** consistent success, warning, error, and pending patterns.

## Financial data visualization

- Positive/negative colors represent direction only where the underlying metric supports that interpretation.
- Distinguish account allocation from holding allocation; the README documents different bases.
- Clearly label TWR and IRR and provide concise definitions.
- Show date ranges and completeness caveats near derived metrics.
- Do not visually imply forecast certainty. Label assumptions and scenarios.
- Preserve existing ECharts interaction affordances documented in the README, including zoom/pan, reset, data table, fullscreen, keyboard legends, and drill-down.

## Responsive behavior

Preserve the fixed mobile navigation dock and its tested hide/reveal behavior. Test existing viewport coverage at 320, 390, 640 and desktop widths. Keep tables readable through deliberate compact patterns or controlled horizontal scrolling; do not simply shrink text. Ensure chart tooltips, data tables, and drill-down actions remain touch and keyboard accessible. Respect reduced-motion preferences.

## Accessibility checklist

- WCAG 2.2 AA contrast checks for text and interactive controls.
- Visible keyboard focus in both themes.
- Semantic headings, labels, table headers and landmarks.
- Keyboard access to navigation, charts, menus and dialogs.
- Screen-reader announcements for async sync/import states where appropriate.
- Non-color indicators for positive/negative/warning and validation.
- Touch targets and zoom support.
- Reduced-motion support.

## Implementation note

Before implementation, map design roles to existing CSS variables and the mirrored TypeScript token object in `src/theme.ts`. Avoid parallel token systems. The final system should extend the existing architecture rather than introduce a second styling framework.
