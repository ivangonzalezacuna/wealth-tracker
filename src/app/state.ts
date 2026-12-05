import { type LogView } from '../nav';
import { type HeaderMenu } from '../ui/headerMenu';
import { type SyncStatus } from '../ui/headerStatus';

/** Mutable state shared by the modules split out of main.ts. */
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
  _autoConnectDeclined: false,
  _initialLoad: false,
  _connecting: false,
  _renderedSignature: null as string | null,
};
