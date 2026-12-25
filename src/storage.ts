import { t } from './i18n';
import { fmtFixed } from './utils';
import { X_ICON } from './views/icons';

const STORAGE_WARN_RATIO = 0.85;
const STORAGE_WARN_MIN_QUOTA = 50 * 1024 * 1024;

const STORAGE_BANNER_DISMISS_KEY = 'wt_storage_warn_dismissed';
const STORAGE_BANNER_ID = 'storage-warn-banner';

export async function checkStorageQuota(): Promise<void> {
  if (!navigator.storage || !navigator.storage.estimate) return;
  let estimate: StorageEstimate;
  try {
    estimate = await navigator.storage.estimate();
  } catch {
    return;
  }
  const { usage = 0, quota = 0 } = estimate;
  if (quota <= 0) return;

  const ratio = usage / quota;
  const isHighRisk = ratio >= STORAGE_WARN_RATIO || quota < STORAGE_WARN_MIN_QUOTA;
  if (!isHighRisk) return;

  if (sessionStorage.getItem(STORAGE_BANNER_DISMISS_KEY) === '1') return;

  _injectBanner(usage, quota, ratio);
}

function _injectBanner(usage: number, quota: number, ratio: number): void {
  if (document.getElementById(STORAGE_BANNER_ID)) return;

  const usedMB = fmtFixed(usage / 1024 / 1024, 1);
  const totalMB = (quota / 1024 / 1024).toFixed(0);
  const pct = Math.round(ratio * 100);

  const banner = document.createElement('div');
  banner.id = STORAGE_BANNER_ID;
  banner.setAttribute('role', 'alert');
  banner.innerHTML = `
    <span>${t.misc.storageFull(pct, usedMB, totalMB)}</span>
    <button id="storage-warn-dismiss" aria-label="${t.misc.storageDismiss}">${X_ICON}</button>
  `;
  document.body.prepend(banner);

  document.getElementById('storage-warn-dismiss')?.addEventListener('click', () => {
    banner.remove();
    try {
      sessionStorage.setItem(STORAGE_BANNER_DISMISS_KEY, '1');
    } catch {}
  });
}
