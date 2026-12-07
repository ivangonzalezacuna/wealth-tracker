# Proposed design system

**Status:** Selected visual direction and source-grounded design tokens; not wired into the application.

## Direction

**Modern Ascent + modern minimal + subtle gold.** Wealth Tracker is a personal-use wealth tracker, not a bank or trading terminal. The interface should feel clear, contemporary, composed and approachable, with enough precision for serious financial data.

Use balanced information density and card-based surfaces. Cards should group meaningful content; avoid nesting cards or adding decorative containers around every control. Retain the existing warm light and dark foundations.

## Brand identity

The selected logo direction is a clear WT monogram named **Modern Ascent**. Proposed vector artwork and lockups are documented in [logo concepts](logo-concepts.md). It is not production-approved; existing app icons and manifest remain unchanged pending explicit approval.

- Midnight navy `#0B2D5B`: restrained brand identity and selected emphasis.
- Slate blue `#6F89A8`: secondary data and supporting emphasis.
- Muted gold `#B58A2A`: sparse brand signature only.
- Green and red remain semantic financial movement colors, not brand colors.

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

## Typography

- **Interface/body/headings:** Inter.
- **Financial values and technical identifiers:** JetBrains Mono only where tabular alignment or code-like semantics help.
- Use tabular numerals for balances, percentages, quantities and dates.
- Do not add a third typeface.

## Layout and surfaces

- Balanced density: prioritize headline metrics and useful context without hiding analytical detail.
- Card-based surfaces with consistent radius, subtle borders and restrained elevation.
- Use flat table regions for dense records; do not turn every row into a card.
- Keep spacing and alignment consistent across sections.
- Preserve 44 px navigation hit areas and existing phone-specific density patterns where tests require them.

## Component principles

- **App shell:** desktop sidebar, compact tablet navigation, persistent five-section mobile dock, visible sync state and theme controls.
- **Page heading:** title, context/date range, optional single primary action.
- **Metric cards:** label, value, units/period, optional comparison and definition/help affordance.
- **Tables:** aligned numeric columns, sticky headers only where helpful, responsive overflow or alternate mobile presentation, explicit empty/loading/error states.
- **Charts:** restrained gridlines, labeled axes, accessible data table, clear series naming, keyboard-operable legends and touch-friendly tooltips.
- **Forms:** persistent labels, inline validation, clear draft/saved state and confirmation for destructive actions.
- **Status:** text plus icon/shape; never rely on color alone.
- **Feedback:** distinct success, warning, error, offline, stale and pending patterns.

## Financial data visualization

- Positive/negative colors represent direction only where the underlying metric supports that interpretation.
- Distinguish account allocation from holding allocation; the README documents different bases.
- Clearly label TWR and IRR and provide concise definitions.
- Show date ranges and completeness caveats near derived metrics.
- Do not visually imply forecast certainty. Label assumptions and scenarios.
- Preserve existing ECharts interaction affordances documented in the README, including zoom/pan, reset, data table, fullscreen, keyboard legends, and drill-down.

## Responsive behavior

Desktop uses the sidebar; mobile uses the persistent five-section bottom dock. Use a compact/collapsible sidebar at tablet widths. Test 1440, 1024, 390 and 320 px. Keep tables readable through deliberate compact patterns or controlled horizontal scrolling; do not simply shrink text. Ensure chart tooltips, data tables, and drill-down actions remain touch and keyboard accessible. Respect reduced-motion preferences and device safe-area insets.

## Accessibility checklist

- WCAG 2.2 AA contrast checks for text and interactive controls in both themes.
- Visible keyboard focus in both themes.
- Semantic headings, labels, table headers and landmarks.
- Keyboard access to navigation, charts, menus and dialogs.
- Screen-reader announcements for async sync/import states where appropriate.
- Non-color indicators for positive/negative/warning and validation.
- Touch targets and zoom support.
- Reduced-motion support.

## Implementation note

Before implementation, map design roles to existing CSS variables and the mirrored TypeScript token object in `src/theme.ts`. Avoid parallel token systems. The final system should extend the existing architecture rather than introduce a second styling framework.
