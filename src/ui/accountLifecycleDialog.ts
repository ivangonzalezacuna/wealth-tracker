import { t } from '../i18n';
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
      ? t.dialogs.lifecycle.correctTitle
      : closing
        ? t.dialogs.lifecycle.closeTitle
        : t.dialogs.lifecycle.reopenTitle;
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
    const contributions = t.dialogs.lifecycle.stopContributions(
      fmtEur2(account.contribAmount || 0),
      fmtEur2(account.extraContrib || 0),
    );
    const facts = [
      [
        t.dialogs.lifecycle.historyAndId,
        closing ? t.dialogs.lifecycle.kept : t.dialogs.lifecycle.keptForReplacement,
      ],
      ...(correcting
        ? []
        : [
            [
              t.dialogs.lifecycle.monthlyContributions,
              closing ? contributions : t.dialogs.lifecycle.stayZero,
            ],
          ]),
      [t.dialogs.lifecycle.saved, t.dialogs.lifecycle.whenYouSave],
    ];
    const hidden = (id: string, value: string, data = '') =>
      `<input type="hidden" id="${id}" value="${esc(value)}" ${data}>`;
    overlay.innerHTML = `<div class="dialog-card">
      <div class="dialog-header"><h2 class="dialog-title" id="lifecycle-title">${title}</h2><p class="note">${esc(account.label)}${account.institution ? ` · ${esc(account.institution)}` : ''}</p></div>
      <div class="dialog-fields">
        ${
          correcting
            ? `<p class="dialog-warning">${t.dialogs.lifecycle.correctWarning}</p>${periods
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
          <label class="form-label" for="lifecycle-primary">${opts.contributionBudget === undefined ? t.dialogs.lifecycle.moveBudgetUnknown : t.dialogs.lifecycle.moveBudget(fmtEur2(opts.contributionBudget))}</label>
          <select class="form-input" id="lifecycle-primary"><option value="">${t.dialogs.lifecycle.chooseExplicitly}</option>
            ${opts.accounts
              .filter(
                (a) => a !== account && a.id && a.moneyType === 'investment' && isAccountOpenNow(a),
              )
              .map((a) => `<option value="${esc(a.id!)}">${esc(a.label)}</option>`)
              .join('')}
            <option value="stop">${t.dialogs.lifecycle.stopBudget}</option>
          </select>`
            : ''
        }
        <table class="restore-table lifecycle-facts"><tbody>${facts.map(([name, value]) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`).join('')}</tbody></table>
        <label class="dialog-check"><input type="checkbox" id="lifecycle-confirm"> ${t.dialogs.lifecycle.reviewed}</label>
      </div>
      <div class="dialog-actions"><a href="#log/snapshots" class="btn btn-sm btn-ghost js-snapshots">${t.dialogs.lifecycle.openSnapshots}</a><button type="button" class="btn btn-sm btn-ghost js-cancel">${t.common.cancel}</button><button type="button" class="btn btn-sm btn-primary js-submit">${t.dialogs.lifecycle.stage}</button></div>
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
        return t.dialogs.lifecycle.completedMonth;
      if (proposed.some((period) => !savedMonths.includes(period.closedFromMonth)))
        return t.dialogs.lifecycle.chooseSaved;
      for (const period of proposed) {
        const boundary = opts.snapshots.find(
          (snap) => snap.date.slice(0, 7) === period.closedFromMonth,
        );
        const balance =
          boundary?.[account.id || account.key || ''] ??
          (account.key ? boundary?.[account.key] : undefined);
        if (typeof balance === 'number' && Number.isFinite(balance) && balance !== 0)
          return t.dialogs.lifecycle.stillHas(
            account.label,
            fmtMon(period.closedFromMonth),
            fmtEur2(balance),
          );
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
        ? t.dialogs.lifecycle.saveSnapshotFirst
        : t.dialogs.lifecycle.chooseReopenMonth;
    };
    const updateDates = () => {
      const error = checkDates();
      fail(error || '');
      overlay.querySelector('#lifecycle-blockers')!.textContent =
        closing && !error ? t.dialogs.lifecycle.zeroIn(fmtMon(get('#lifecycle-month'))) : '';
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
              label: t.dialogs.lifecycle.closedFrom,
              allowed: (m) => savedClosure(m) && (!reopen.value || m < reopen.value),
            },
            {
              input: reopen,
              label: t.dialogs.lifecycle.reopened,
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
        [
          {
            input: month,
            label: closing ? t.dialogs.lifecycle.closedFrom : t.dialogs.lifecycle.reopenedFrom,
            allowed,
          },
        ],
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
      onSubmit: () => {
        const dateError = checkDates();
        if (dateError) return fail(dateError);
        if (!overlay.querySelector<HTMLInputElement>('#lifecycle-confirm')!.checked)
          return fail(t.dialogs.lifecycle.confirmFirst);
        const nextPeriods = periods.map((period) => ({ ...period }));
        const next = { ...account, closedPeriods: nextPeriods };
        const settingsPatch: Record<string, string> = {};
        const accounts = opts.accounts.slice();
        if (correcting) {
          for (let i = 0; i < nextPeriods.length; i++) {
            const start = get(`[data-close="${i}"]`);
            const end = get(`[data-reopen="${i}"]`);
            if (!start || start > lastCompleted || (end && end > now))
              return fail(t.dialogs.lifecycle.closureCompleted);
            nextPeriods[i] = { closedFromMonth: start, ...(end ? { reopenedFromMonth: end } : {}) };
          }
        } else {
          const month = get('#lifecycle-month');
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > (closing ? lastCompleted : now))
            return fail(t.dialogs.lifecycle.validMonth);
          if (closing) {
            nextPeriods.push({ closedFromMonth: month });
            next.contribAmount = 0;
            next.extraContrib = 0;
            next.isPrimaryInvestment = false;
            if (account.isPrimaryInvestment) {
              const primary = get('#lifecycle-primary');
              if (!primary) return fail(t.dialogs.lifecycle.selectPrimary);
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
            if (!last || last.reopenedFromMonth) return fail(t.dialogs.lifecycle.nothingToReopen);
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
          return fail(t.dialogs.lifecycle.reviewMonth(error));
        }
        dialog.dismiss({ accounts, settingsPatch });
      },
    });
  });
}
