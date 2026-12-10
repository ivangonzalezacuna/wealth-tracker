/* One outline family for every icon: 24 grid, 1.7 stroke, round caps and joins. */
const outline24 = (cls: string, body: string) =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ROW_DISCLOSURE_ICON = outline24('row-expand-chevron', '<path d="M9 6l6 6-6 6"/>');
export const EDIT_ICON = outline24(
  'btn-icon-svg',
  '<path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
);
export const DELETE_ICON = outline24(
  'btn-icon-svg',
  '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
);
export const CLEAR_ICON = outline24('btn-icon-svg', '<path d="M18 6L6 18M6 6l12 12"/>');
export const SCENARIOS_ICON = outline24(
  'btn-icon-svg',
  '<path d="M3 9c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
);
export const SCENARIOS_OFF_ICON = outline24(
  'btn-icon-svg',
  '<path d="M3 9c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M4 4l16 16"/>',
);
export const UNDO_ICON = outline24(
  'btn-icon-svg',
  '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
);

/* Inline symbols that used to be font glyphs. Sized by the text around them. */
const symbol = (body: string) => outline24('ui-icon', body);
export const X_ICON = symbol('<path d="M18 6L6 18M6 6l12 12"/>');
export const CHECK_ICON = symbol('<path d="M5 12l5 5L20 7"/>');
export const ARROW_LEFT_ICON = symbol('<path d="M5 12h14M5 12l5-5M5 12l5 5"/>');
export const ARROW_RIGHT_ICON = symbol('<path d="M5 12h14M19 12l-5-5M19 12l-5 5"/>');
export const CIRCLE_ICON = symbol('<circle cx="12" cy="12" r="8"/>');
export const ARROW_CIRCLE_ICON = symbol(
  '<circle cx="12" cy="12" r="8"/><path d="M8.5 12h7M13 9l3 3-3 3"/>',
);

/* Header icons. */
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

const menuIcon = (body: string) => outline24('header-menu-icon', body);

export const THEME_ICON_BODIES = {
  light: menuIcon(
    '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  ),
  dark: menuIcon('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>'),
  system: menuIcon(
    '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M7 20h10M12 16v4"/>',
  ),
} as const;

export const SIGN_OUT_ICON = menuIcon(
  '<path d="M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2"/><path d="M9 12h12l-3-3M18 15l3-3"/>',
);
