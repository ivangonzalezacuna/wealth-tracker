import { ARROW_CIRCLE_ICON, CHECK_ICON, CIRCLE_ICON, X_ICON } from '../views/icons';
import { hasEverGranted, isSignedIn } from '../auth/google';
import { getHoldings, getAccounts } from '../store/config';
import { getSetupState } from '../model/setup';
import type { SetupStep } from '../model/setup';
import { state, isSyncBusy, isInitialLoad, showSection, connectAndSync } from '../main';

// ── Setup banner (onboarding checklist) ───────────────────
let _bannerDismissed = false;

export function renderSetupBanner(): void {
  const el = document.getElementById('setup-banner');
  if (!el) return;
  // A browser with no account and no data gets the sign-in screen instead of an empty app.
  if (!isInitialLoad()) {
    document.body.classList.toggle(
      'signed-out',
      !isSignedIn() && !hasEverGranted() && !state.cacheLoaded,
    );
  }
  if (isInitialLoad() || isSyncBusy()) {
    el.style.display = 'none';
    return;
  }
  if (_bannerDismissed) {
    el.style.display = 'none';
    return;
  }

  const step: SetupStep = getSetupState({
    signedIn: isSignedIn(),
    accountCount: getAccounts().length,
    snapshotCount: state.snaps.length,
    cacheLoaded: state.cacheLoaded,
  });

  if (step === 'done') {
    // Show optional next-step hints until the user has imported transactions
    // and configured at least one holding on an investment account. Both are
    // optional but unlock Portfolio / Dividends functionality.
    const hasTransactions = state.txs.length > 0;
    const hasHoldings = getHoldings().length > 0;
    if (hasTransactions && hasHoldings) {
      el.style.display = 'none';
      return;
    }

    const bonusSteps = [
      ...(!hasTransactions
        ? [
            {
              id: 'import-csv',
              label: 'Import transactions',
              note: 'enables cost-basis, P&L & dividends',
            },
          ]
        : []),
      ...(!hasHoldings
        ? [
            {
              id: 'configure-holdings',
              label: 'Configure holdings',
              note: 'enables Portfolio & drift view',
            },
          ]
        : []),
    ];

    const stepsHtml = bonusSteps
      .map(
        (s, i) => `
      <span class="setup-step ${i === 0 ? 'step-current' : ''}">
        <span class="step-check">${i === 0 ? ARROW_CIRCLE_ICON : CIRCLE_ICON}</span>
        ${s.label} <span class="u-color-ink-3 u-font-size-10px">(${s.note})</span>
      </span>
    `,
      )
      .join('');

    const firstStep = bonusSteps[0];
    const ctaLabel = firstStep.id === 'import-csv' ? 'Import CSV' : 'Configure in Settings';
    el.innerHTML = `
      <div class="card setup-card" style="margin-bottom:1rem;padding:.75rem 1rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
        <div class="u-font-weight-500 u-font-size-13px u-color-ink">Recommended next steps</div>
        <div class="setup-steps" style="display:flex;gap:.75rem;font-size:12px">${stepsHtml}</div>
        <div style="margin-left:auto;display:flex;gap:.5rem;align-items:center">
          <button class="btn btn-primary btn-sm" id="setup-cta">${ctaLabel}</button>
          <button class="btn btn-ghost btn-sm" id="setup-dismiss" title="Dismiss" aria-label="Dismiss">${X_ICON}</button>
        </div>
      </div>
    `;
    el.style.display = 'block';

    document.getElementById('setup-cta')?.addEventListener('click', () => {
      if (firstStep.id === 'import-csv') {
        showSection('log', document.querySelector('.nav button[data-section="log"]'));
      } else {
        showSection('settings', document.querySelector('.nav button[data-section="settings"]'));
      }
    });
    document.getElementById('setup-dismiss')?.addEventListener('click', () => {
      _bannerDismissed = true;
      el.style.display = 'none';
    });
    return;
  }

  const steps = [
    { id: 'signin', label: 'Sign in', done: step !== 'signin' },
    { id: 'accounts', label: 'Add accounts', done: step === 'first-update' },
    { id: 'first-update', label: 'First monthly update', done: false },
  ];

  const stepsHtml = steps
    .map(
      (s) => `
    <span class="setup-step ${s.done ? 'step-done' : ''} ${s.id === step ? 'step-current' : ''}">
      <span class="step-check">${s.done ? CHECK_ICON : s.id === step ? ARROW_CIRCLE_ICON : CIRCLE_ICON}</span>
      ${s.label}
    </span>
  `,
    )
    .join('');

  let ctaHtml = '';
  if (step === 'signin') {
    ctaHtml = '<button class="btn btn-primary btn-sm" id="setup-cta">Sign in to start</button>';
  } else if (step === 'accounts') {
    ctaHtml = '<button class="btn btn-primary btn-sm" id="setup-cta">Add your accounts</button>';
  } else if (step === 'first-update') {
    ctaHtml = '<button class="btn btn-primary btn-sm" id="setup-cta">Log your first month</button>';
  }

  el.innerHTML = `
    <div class="card setup-card" style="margin-bottom:1rem;padding:.75rem 1rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
      <div class="u-font-weight-500 u-font-size-13px u-color-ink">Get started</div>
      <div class="setup-steps" style="display:flex;gap:.75rem;font-size:12px">${stepsHtml}</div>
      <div style="margin-left:auto;display:flex;gap:.5rem;align-items:center">
        ${ctaHtml}
        <button class="btn btn-ghost btn-sm" id="setup-dismiss" title="Dismiss" aria-label="Dismiss">${X_ICON}</button>
      </div>
    </div>
  `;
  el.style.display = 'block';

  document.getElementById('setup-cta')?.addEventListener('click', () => {
    if (step === 'signin') void connectAndSync();
    else if (step === 'accounts') {
      showSection('settings', document.querySelector('.nav button[data-section="settings"]'));
    } else if (step === 'first-update') {
      showSection('log', document.querySelector('.nav button[data-section="log"]'));
    }
  });
  document.getElementById('setup-dismiss')?.addEventListener('click', () => {
    _bannerDismissed = true;
    el.style.display = 'none';
  });
}
