import { ARROW_CIRCLE_ICON, CHECK_ICON, CIRCLE_ICON, X_ICON } from '../views/icons';
import { hasEverGranted, isSignedIn } from '../auth/google';
import { getHoldings, getAccounts } from '../store/config';
import { t } from '../i18n';
import { getSetupState } from '../model/setup';
import type { SetupStep } from '../model/setup';
import { state, isSyncBusy, isInitialLoad, showSection, connectAndSync } from '../main';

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
              label: t.shell.setup.importTransactions,
              note: t.shell.setup.importNote,
            },
          ]
        : []),
      ...(!hasHoldings
        ? [
            {
              id: 'configure-holdings',
              label: t.shell.setup.configureHoldings,
              note: t.shell.setup.configureNote,
            },
          ]
        : []),
    ];

    const stepsHtml = bonusSteps
      .map(
        (s, i) => `
      <span class="setup-step ${i === 0 ? 'step-current' : ''}">
        <span class="step-check">${i === 0 ? ARROW_CIRCLE_ICON : CIRCLE_ICON}</span>
        <span>${s.label} <span class="u-ink-3 u-fs-9">(${s.note})</span></span>
      </span>
    `,
      )
      .join('');

    const firstStep = bonusSteps[0];
    const ctaLabel =
      firstStep.id === 'import-csv' ? t.shell.setup.importCsv : t.shell.setup.configureInSettings;
    el.innerHTML = `
      <div class="card setup-card">
        <div class="u-medium u-fs-6 u-ink">${t.shell.setup.recommended}</div>
        <div class="setup-steps">${stepsHtml}</div>
        <div class="setup-actions">
          <button class="btn btn-primary btn-sm" id="setup-cta">${ctaLabel}</button>
          <button class="btn btn-ghost btn-sm" id="setup-dismiss" title="${t.common.dismiss}" aria-label="${t.common.dismiss}">${X_ICON}</button>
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
    { id: 'signin', label: t.shell.setup.signIn, done: step !== 'signin' },
    { id: 'accounts', label: t.shell.setup.addAccounts, done: step === 'first-update' },
    { id: 'first-update', label: t.shell.setup.firstUpdate, done: false },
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
    ctaHtml = `<button class="btn btn-primary btn-sm" id="setup-cta">${t.shell.setup.signInToStart}</button>`;
  } else if (step === 'accounts') {
    ctaHtml = `<button class="btn btn-primary btn-sm" id="setup-cta">${t.shell.setup.addYourAccounts}</button>`;
  } else if (step === 'first-update') {
    ctaHtml = `<button class="btn btn-primary btn-sm" id="setup-cta">${t.shell.setup.logFirstMonth}</button>`;
  }

  el.innerHTML = `
    <div class="card setup-card">
      <div class="u-medium u-fs-6 u-ink">${t.shell.setup.getStarted}</div>
      <div class="setup-steps">${stepsHtml}</div>
      <div class="setup-actions">
        ${ctaHtml}
        <button class="btn btn-ghost btn-sm" id="setup-dismiss" title="${t.common.dismiss}" aria-label="${t.common.dismiss}">${X_ICON}</button>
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
