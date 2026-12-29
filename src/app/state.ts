import { type LogView } from '../nav';
import { type HeaderMenu } from '../ui/headerMenu';
import { type SyncStatus } from '../ui/headerStatus';

export const app = {
  _activeSection: 'networth',
  _portfolioSubview: 'holdings' as 'holdings' | 'contributions' | 'dividends',
  _logView: 'transactions' as LogView,
  _analyticsRenderTimer: undefined as ReturnType<typeof setTimeout> | undefined | undefined,
  _lastSyncAt: 0,
  _syncStatus: '' as SyncStatus,
  _syncStatusMsg: '',
  _lastSyncOkAt: null as number | null,
  _headerMenu: null as HeaderMenu | null,
  _navScrollHint: null as (() => void) | null,
  _initialLoad: false,
  _connecting: false,
  _renderedSignature: null as string | null,
};

/** Views showing sync state listen for this; importing them here would be circular. */
export const SYNC_CHANGED = 'wt:sync-changed';
