import { getSettings, setSetting } from '../store/config';
import { getCollapseSnapshot, replaceCollapseState, isCollapseStateLoaded } from './collapseState';
import type { CollapseState } from '../cache/db';

const SETTINGS_KEY = 'ui_collapse_state';

export function restoreCollapseFromSettings(): boolean {
  if (!isCollapseStateLoaded()) return false;
  const current = getCollapseSnapshot();
  if (Object.keys(current).length > 0) return false;

  const settings = getSettings();
  const raw = settings[SETTINGS_KEY];
  if (!raw) return false;

  try {
    const parsed = JSON.parse(raw) as CollapseState;
    if (parsed && typeof parsed === 'object') {
      replaceCollapseState(parsed);
      return true;
    }
  } catch {}
  return false;
}

export async function backupCollapseToSettings(): Promise<void> {
  try {
    const snapshot = getCollapseSnapshot();
    const json = JSON.stringify(snapshot);
    const settings = getSettings();
    if (settings[SETTINGS_KEY] === json) return;
    await setSetting(SETTINGS_KEY, json);
  } catch {}
}
