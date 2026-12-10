/** Shared SVG icon constants for inline button icons. */

export const ROW_DISCLOSURE_ICON = `<svg class="row-expand-chevron" viewBox="0 0 12 12" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg>`;
export const EDIT_ICON = `<svg class="u-fill-none btn-icon-svg" viewBox="0 0 16 16" aria-hidden="true" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.4"><path d="M10.5 2.5l3 3L6 13H3v-3z"/><path d="M9 4l3 3"/></svg>`;
export const DELETE_ICON = `<svg class="u-fill-none btn-icon-svg" viewBox="0 0 16 16" aria-hidden="true" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.4"><path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4 4.5l.7 8.6a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9l.7-8.6M6.75 7v4.5M9.25 7v4.5"/></svg>`;
export const CLEAR_ICON = `<svg class="btn-icon-svg" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
export const CALENDAR_ICON = `<svg class="btn-icon-svg" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.3"><rect x="1.5" y="3.5" width="13" height="11" rx="1.2"/><path d="M5 1.5v4M11 1.5v4M1.5 7.5h13"/></svg>`;
export const SCENARIOS_ICON = `<svg class="btn-icon-svg" viewBox="0 0 14 14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 4.5 Q3.5 3 5 4.5 Q6.5 6 8 4.5 Q9.5 3 11 4.5"/><path d="M2 9.5 Q3.5 8 5 9.5 Q6.5 11 8 9.5 Q9.5 8 11 9.5"/></svg>`;
export const SCENARIOS_OFF_ICON = `<svg class="btn-icon-svg" viewBox="0 0 14 14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 4.5 Q3.5 3 5 4.5 Q6.5 6 8 4.5 Q9.5 3 11 4.5"/><path d="M2 9.5 Q3.5 8 5 9.5 Q6.5 11 8 9.5 Q9.5 8 11 9.5"/><line x1="11.5" y1="2" x2="2.5" y2="12"/></svg>`;
export const UNDO_ICON = `<svg class="u-fill-none btn-icon-svg" viewBox="0 0 16 16" aria-hidden="true" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6h7a4 4 0 0 1 0 8H6"/></svg>`;

/* Header icons: one 24px outline family (1.7 stroke, round caps) so the sync state and the
   account button read as a pair. */
const outline24 = (cls: string, body: string) =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.3A3.5 3.5 0 0 0 7 18Z"/>';

export type SyncIconName = 'check' | 'upload' | 'failed' | 'cloud-off' | 'offline' | 'conflict';

const syncIcon = (body: string) => outline24('sync-chip-icon', body);

export const SYNC_ICONS: Record<SyncIconName, string> = {
  check: syncIcon(`${CLOUD}<path d="M9.4 13.2l1.9 1.9 3.4-3.6"/>`),
  upload: syncIcon(`${CLOUD}<path d="M12 16.2v-5.4M9.7 13l2.3-2.3 2.3 2.3"/>`),
  failed: syncIcon(`${CLOUD}<path d="M10 11.2l4 4M14 11.2l-4 4"/>`),
  'cloud-off': syncIcon(`${CLOUD}<path d="M4 4l16 16"/>`),
  offline: syncIcon(
    '<path d="M3 9a14 14 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9.2 16a4 4 0 0 1 5.6 0M4 4l16 16"/>',
  ),
  conflict: syncIcon(
    '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 8v8M6 8c0 3 3 4 10 4"/>',
  ),
};

export const USER_ICON = outline24(
  'header-menu-icon',
  '<circle cx="12" cy="8" r="3.6"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>',
);

const menuIcon = (body: string) =>
  `<svg class="header-menu-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;

export const THEME_ICON_BODIES = {
  light: menuIcon(
    '<circle cx="8" cy="8" r="3.1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.4v2M8 12.6v2M1.4 8h2M12.6 8h2M3.34 3.34l1.42 1.42M11.24 11.24l1.42 1.42M12.66 3.34l-1.42 1.42M4.76 11.24l-1.42 1.42" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  ),
  dark: menuIcon(
    '<path d="M10.6 1.7a5.9 5.9 0 1 0 3.7 8.5A6.3 6.3 0 0 1 10.6 1.7Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  ),
  system: menuIcon(
    '<rect x="2.2" y="2.4" width="11.6" height="8.2" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 13h4M8 10.8V13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  ),
} as const;

export const SIGN_OUT_ICON = menuIcon(
  '<path d="M6.5 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M10.5 5l3 3-3 3M13.3 8H6.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
);
