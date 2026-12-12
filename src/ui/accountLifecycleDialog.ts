import type { Account, Snapshot } from '../types';
import { isAccountOpenNow, validateAccountLifecycle } from '../model/accounts';
import { currentMonth, esc, fmtEur2, fmtMon } from '../utils';
import { drillToSnapshot } from '../views/drill';
import { createDialogController, openDialogShell } from './modalShell';
import { monthGrid } from './monthGrid';
import { whenOverlayHistorySettled } from './overlayHistory';

interface AccountLifecycleResult {
  accounts: Account[];
  settingsPatch: Record<string, string>;
}

export interface AccountLifecycleOptions {
  accounts: Account[];
  accountIndex: number;
  snapshots: Snapshot[];
  mode: 'close' | 'reopen' | 'correct';
  contributionBudget?: number;
}

const dialog = createDialogController<AccountLifecycleResult | null>(null);

export function accountLifecycleDialog(
  opts: AccountLifecycleOptions,
): Promise<AccountLifecycleResult | null> {
  return new Promise((resolve) => {
    dialog.begin(resolve);
    const account = opts.accounts[opts.accountIndex];
    const periods = account.closedPeriods || [];
    const closing = opts.mode === 'close';
    const correcting = opts.mode === 'correct';
    const title = correcting
      ? 'Correct lifecycle dates'
      : closing
        ? 'Close account'
        : 'Reopen account';
    const now = currentMonth();
    const previous = new Date(`${now}-01T12:00:00`);
    previous.setMonth(previous.getMonth() - 1);
    const lastCompleted = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
    const savedMonths = [...new Set(opts.snapshots.map((snap) => snap.date.slice(0, 7)))]
      .filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= lastCompleted)
      .sort();
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay settings-dialog-overlay lifecycle-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'lifecycle-title');
    const contributions = `Stop (now ${fmtEur2(account.contribAmount || 0)} + ${fmtEur2(account.extraContrib || 0)} extra)`;
    const facts = [
      ['History and ID', closing ? 'Kept' : 'Kept, even for a replacement account'],
      ...(correcting
        ? []
        : [['Monthly contributions', closing ? contributions : 'Stay at zero until resumed']]),
      ['Saved', 'When you Save in Accounts'],
    ];
    const hidden = (id: string, value: string, data = '') =>
      `<input type="hidden" id="${id}" value="${esc(value)}" ${data}>`;
    overlay.innerHTML = `<div class="dialog-card">
      <div class="dialog-header"><h2 class="dialog-title" id="lifecycle-title">${title}</h2><p class="note">${esc(account.label)}${account.institution ? ` · ${esc(account.institution)}` : ''}</p></div>
      <div class="dialog-fields">
        ${
          correcting
            ? `<p class="dialog-warning">Changes what counts as open in past months.</p>${periods
                .map(
                  (period, i) =>
                    `<div class="lifecycle-months" data-period="${i}"></div>${hidden(`lifecycle-close-${i}`, period.closedFromMonth, `data-close="${i}"`)}${hidden(`lifecycle-reopen-${i}`, period.reopenedFromMonth || '', `data-reopen="${i}"`)}`,
                )
                .join('')}`
            : `<div class="lifecycle-months" data-period="0"></div>${hidden('lifecycle-month', '')}`
        }
        <p class="dialog-error" role="alert" id="lifecycle-error"></p>
        <p class="note" id="lifecycle-blockers"></p>
        ${
          closing && account.isPrimaryInvestment
            ? `
          <label class="dialog-label" for="lifecycle-primary">Move the ${opts.contributionBudget === undefined ? '' : `${fmtEur2(opts.contributionBudget)} `}monthly budget to</label>
          <select class="form-input" id="lifecycle-primary"><option value="">Choose explicitly…</option>
            ${opts.accounts
              .filter(
                (a) => a !== account && a.id && a.moneyType === 'investment' && isAccountOpenNow(a),
              )
              .map((a) => `<option value="${esc(a.id!)}">${esc(a.label)}</option>`)
              .join('')}
            <option value="stop">Stop global contribution budget</option>
          </select>`
            : ''
        }
        <table class="restore-table lifecycle-facts"><tbody>${facts.map(([name, value]) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`).join('')}</tbody></table>
        <label class="dialog-check"><input type="checkbox" id="lifecycle-confirm"> I reviewed these changes</label>
      </div>
      <div class="dialog-actions"><a href="#log/snapshots" class="btn btn-sm btn-ghost js-snapshots">Open snapshots</a><button type="button" class="btn btn-sm btn-ghost js-cancel">Cancel</button><button type="button" class="btn btn-sm btn-primary js-submit">Stage changes</button></div>
    </div>`;
    const get = (selector: string) => overlay.querySelector<HTMLInputElement>(selector)!.value;
    const fail = (message: string) => {
      overlay.querySelector('#lifecycle-error')!.textContent = message;
    };
    const readPeriods = () =>
      periods.map((period, i) =>
        correcting
          ? {
              closedFromMonth: get(`[data-close="${i}"]`),
              reopenedFromMonth: get(`[data-reopen="${i}"]`) || undefined,
            }
          : { ...period },
      );
    const withMonth = (month: string) => {
      const proposed = readPeriods();
      if (closing) proposed.push({ closedFromMonth: month });
      else if (proposed.length) proposed[proposed.length - 1].reopenedFromMonth = month;
      return proposed;
    };
    const periodError = (proposed: ReturnType<typeof readPeriods>) => {
      if (
        proposed.some(
          (period) =>
            period.closedFromMonth > lastCompleted || (period.reopenedFromMonth || '') > now,
        )
      )
        return 'Closure must be a completed saved month; reopening cannot be in the future.';
      if (proposed.some((period) => !savedMonths.includes(period.closedFromMonth)))
        return 'Choose a saved closure month. Save its zero balance in Monthly snapshots first.';
      for (const period of proposed) {
        const boundary = opts.snapshots.find(
          (snap) => snap.date.slice(0, 7) === period.closedFromMonth,
        );
        const balance =
          boundary?.[account.id || account.key || ''] ??
          (account.key ? boundary?.[account.key] : undefined);
        if (typeof balance === 'number' && Number.isFinite(balance) && balance !== 0)
          return `${account.label}: ${fmtMon(period.closedFromMonth)} still has ${fmtEur2(balance)}. Save an explicit zero balance before closing.`;
      }
      const candidate = {
        ...account,
        closedPeriods: proposed,
        contribAmount: 0,
        extraContrib: 0,
        isPrimaryInvestment: false,
      };
      return validateAccountLifecycle([candidate], opts.snapshots);
    };
    const checkDates = () => {
      if (correcting) return periodError(readPeriods());
      const month = get('#lifecycle-month');
      if (month) return periodError(withMonth(month));
      return closing
        ? 'Save a completed-month snapshot before closing.'
        : 'Choose a reopening month.';
    };
    const updateDates = () => {
      const error = checkDates();
      fail(error || '');
      overlay.querySelector('#lifecycle-blockers')!.textContent =
        closing && !error
          ? `Zero balance and no ETF value in ${fmtMon(get('#lifecycle-month'))}.`
          : '';
    };

    const firstYear = Number(
      [savedMonths[0], ...periods.map((p) => p.closedFromMonth), now]
        .filter(Boolean)
        .sort()[0]
        .slice(0, 4),
    );
    const years: [number, number] = [firstYear, Number(now.slice(0, 4))];
    const host = (i: number) => overlay.querySelector<HTMLElement>(`[data-period="${i}"]`)!;
    const input = (selector: string) => overlay.querySelector<HTMLInputElement>(selector)!;
    const savedClosure = (month: string) => month <= lastCompleted && savedMonths.includes(month);
    if (correcting) {
      periods.forEach((_, i) => {
        const close = input(`[data-close="${i}"]`);
        const reopen = input(`[data-reopen="${i}"]`);
        monthGrid(
          host(i),
          [
            {
              input: close,
              label: 'Closed from',
              allowed: (m) => savedClosure(m) && (!reopen.value || m < reopen.value),
            },
            {
              input: reopen,
              label: 'Reopened',
              allowed: (m) => m > close.value && m <= now,
              optional: true,
            },
          ],
          years,
        );
      });
    } else {
      const month = input('#lifecycle-month');
      const closedFrom = periods.at(-1)?.closedFromMonth || '';
      const allowed = (m: string) =>
        (closing || (m > closedFrom && m <= now)) && !periodError(withMonth(m));
      const latest = closing ? savedMonths.filter(allowed).at(-1) : now;
      month.value = latest ?? savedMonths.at(-1) ?? '';
      monthGrid(
        host(0),
        [{ input: month, label: closing ? 'Closed from' : 'Reopened from', allowed }],
        years,
      );
      overlay.querySelector<HTMLButtonElement>('.js-submit')!.disabled = latest === undefined;
    }
    let picked = correcting ? periods.at(-1)?.closedFromMonth : get('#lifecycle-month');
    overlay.querySelectorAll<HTMLInputElement>('input[type="hidden"]').forEach((field) => {
      field.addEventListener('input', () => {
        picked = field.value || picked;
        updateDates();
      });
    });
    updateDates();
    overlay.querySelector('.js-snapshots')!.addEventListener('click', (event) => {
      event.preventDefault();
      dialog.dismiss(null);
      const date = opts.snapshots.find((snap) => snap.date.slice(0, 7) === picked)?.date ?? '';
      // Closing steps history back, which would undo a navigation made any earlier.
      void whenOverlayHistorySettled().then(() => drillToSnapshot(date));
    });
    openDialogShell(dialog, {
      overlay,
      onDismiss: () => dialog.dismiss(null),
      onCancel: () => dialog.dismiss(null),
      cancelSelector: '.js-cancel',
      submitSelector: '.js-submit',
      initialFocusSelector: '.month-cell[aria-pressed="true"]',
      focusablesSelector:
        'a[href], button:not([disabled]), select, input:not([disabled]):not([type="hidden"])',
      onSubmit: () => {
        const dateError = checkDates();
        if (dateError) return fail(dateError);
        if (!overlay.querySelector<HTMLInputElement>('#lifecycle-confirm')!.checked)
          return fail('Confirm your review before staging.');
        const nextPeriods = periods.map((period) => ({ ...period }));
        const next = { ...account, closedPeriods: nextPeriods };
        const settingsPatch: Record<string, string> = {};
        const accounts = opts.accounts.slice();
        if (correcting) {
          for (let i = 0; i < nextPeriods.length; i++) {
            const start = get(`[data-close="${i}"]`);
            const end = get(`[data-reopen="${i}"]`);
            if (!start || start > lastCompleted || (end && end > now))
              return fail('Closure must be a completed month; reopening cannot be in the future.');
            nextPeriods[i] = { closedFromMonth: start, ...(end ? { reopenedFromMonth: end } : {}) };
          }
        } else {
          const month = get('#lifecycle-month');
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > (closing ? lastCompleted : now))
            return fail(
              'Choose a valid completed closure month or a reopening month no later than today.',
            );
          if (closing) {
            nextPeriods.push({ closedFromMonth: month });
            next.contribAmount = 0;
            next.extraContrib = 0;
            next.isPrimaryInvestment = false;
            if (account.isPrimaryInvestment) {
              const primary = get('#lifecycle-primary');
              if (!primary)
                return fail('Select a replacement primary or explicitly stop the budget.');
              if (primary === 'stop') settingsPatch.monthly_contrib_budget = '0';
              else
                for (let i = 0; i < accounts.length; i++) {
                  if (i !== opts.accountIndex)
                    accounts[i] = {
                      ...accounts[i],
                      isPrimaryInvestment: accounts[i].id === primary,
                    };
                }
            }
          } else {
            const last = nextPeriods.at(-1);
            if (!last || last.reopenedFromMonth)
              return fail('There is no active closed period to reopen.');
            last.reopenedFromMonth = month;
            next.contribAmount = 0;
            next.extraContrib = 0;
            next.isPrimaryInvestment = false;
          }
        }
        accounts[opts.accountIndex] = next;
        const error = validateAccountLifecycle(accounts, opts.snapshots);
        if (error) {
          const aliases = new Set(
            [account.id, account.key].filter(Boolean).map((id) => id!.toLowerCase()),
          );
          overlay.querySelector('#lifecycle-blockers')!.textContent = opts.snapshots
            .flatMap((snap) => {
              const month = snap.date.slice(0, 7);
              if (
                !nextPeriods.some(
                  (period) =>
                    month >= period.closedFromMonth &&
                    (!period.reopenedFromMonth || month < period.reopenedFromMonth),
                )
              )
                return [];
              return Object.entries(snap)
                .filter(
                  ([key, value]) =>
                    value !== 0 &&
                    (aliases.has(key.toLowerCase()) ||
                      (key.startsWith('position:') &&
                        aliases.has(key.split(':')[1].toLowerCase()))),
                )
                .map(
                  ([key, value]) =>
                    `${fmtMon(month)} · ${key}: ${typeof value === 'number' ? fmtEur2(value) : String(value)}`,
                );
            })
            .join('; ');
          return fail(`${error} Review the corresponding month in Monthly snapshots.`);
        }
        dialog.dismiss({ accounts, settingsPatch });
      },
    });
  });
}
