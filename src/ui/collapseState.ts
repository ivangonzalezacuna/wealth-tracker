import { getCollapseState, setCollapseState } from '../cache/db';
import type { CollapseState } from '../cache/db';

let _state: CollapseState = {};
let _loaded = false;
let _debounceTimer: ReturnType<typeof setTimeout> | null = null;
const DEBOUNCE_MS = 300;

export async function loadCollapseState(): Promise<void> {
  try {
    const stored = await getCollapseState();
    if (stored) _state = stored;
  } catch {}
  _loaded = true;
}

export function isCollapseStateLoaded(): boolean {
  return _loaded;
}

export function isCollapsed(key: string): boolean {
  return !!_state[key];
}

export function setCollapsed(key: string, collapsed: boolean): void {
  if (collapsed) {
    _state[key] = true;
  } else {
    delete _state[key];
  }
  _schedulePersist();
}

export function toggleCollapsed(key: string): boolean {
  const next = !_state[key];
  setCollapsed(key, next);
  return next;
}

export function getCollapseSnapshot(): CollapseState {
  return { ..._state };
}

export function replaceCollapseState(state: CollapseState): void {
  _state = { ...state };
  _schedulePersist();
}

function _schedulePersist(): void {
  if (_debounceTimer !== null) clearTimeout(_debounceTimer);
  _debounceTimer = setTimeout(() => {
    _debounceTimer = null;
    setCollapseState(_state);
  }, DEBOUNCE_MS);
}
