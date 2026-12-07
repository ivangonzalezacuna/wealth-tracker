# Proposed design system

**Status:** Concept for review; not wired into the application.

## Color direction

| Role | Proposed light | Proposed dark | Notes |
|---|---|---|---|
| Page background | `#F5F4F0` | `#141210` | Retain warm neutral character; verify current tokens |
| Surface | `#FFFFFF` | `#211F1C` | Cards and elevated panels |
| Primary brand | `#0B2D5B` | `#8EA6C0` | Contrast-adjusted navy family |
| Secondary brand | `#6F89A8` | `#7891AD` | Secondary emphasis |
| Muted accent | `#B8C3D0` | `#657487` | Use sparingly |
| Main text | `#20252D` | `#F1F0ED` | High-contrast content |
| Secondary text | `#69717D` | `#AAA8A3` | Supporting labels |
| Border | `#E5E3DE` | `#393631` | Subtle structure |
| Positive | `#23845B` | `#55B88A` | Pair with text/icon, not color alone |
| Negative | `#C45E59` | `#E17C76` | Pair with text/icon, not color alone |
| Warning | TBD | TBD | Select only after contrast testing |
| Focus | TBD | TBD | Visible on all surface types |

All colors are provisional. Validate text, icon, chart, focus, and component contrast against WCAG 2.2 AA before adoption. Avoid using the same semantic color to mean unrelated concepts.

## Typography

- **Interface/body:** Inter (existing documented choice; verify actual font loading).
- **Financial values / tabular data:** JetBrains Mono (existing documented choice; verify actual font loading).
- **Display headings:** Plus Jakarta Sans is an optional proposal, not a requirement. Prefer avoiding a new font if it adds unnecessary network or maintenance cost.

Use tabular numerals for financial values. Keep currency, sign, percentage, date range, and unit context visible. Avoid using monospace for long prose.

## Layout and spacing

Use a consistent spacing scale (suggested 4, 8, 12, 16, 24, 32, 40, 48 CSS px) and a small set of radii. Prefer subtle borders over heavy shadows. Establish page-level max widths and responsive gutters after measuring existing layouts; do not impose a narrow content width on analytical tables.

## Component principles

- **App shell:** stable navigation, clear current-page state, accessible mobile navigation.
- **Page header:** title, concise context, primary action and optional period controls.
- **Metric cards:** label, value, unit/period, optional comparison and definition/help affordance.
- **Tables:** aligned numeric columns, sticky headers only where helpful, responsive overflow or alternate mobile presentation, explicit empty/loading/error states.
- **Charts:** restrained gridlines, labeled axes, accessible data table alternative, clear series naming, keyboard-operable legends and touch-friendly controls.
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

Define and test breakpoints based on content, not device labels. On narrow screens:
- Prioritize primary values and actions.
- Convert wide tables to a deliberate compact/stacked pattern or controlled horizontal scrolling.
- Keep chart tooltips and drill-down actions touch accessible.
- Ensure navigation, dialogs and form controls fit without clipping.
- Respect reduced-motion preferences.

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

Before implementation, map these proposed roles to the application's actual CSS variables and components. Avoid parallel token systems. The final system should extend the existing architecture rather than introduce a second styling framework.
