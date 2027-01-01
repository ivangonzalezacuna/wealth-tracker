import { t } from '../i18n';
import { numberError, UNCLEAR_NUMBER } from '../number';
import { bindDialogTabs, dialogHeaderHtml, dialogTabsHtml, suffixed } from './dialogParts';
import { esc } from '../utils';
import type { GoalMilestone, NamedGoal } from '../types';
import {
  normalizeGoalAmount,
  parseGoalAmount,
  normalizeGoalLabel,
  validateMilestones,
} from '../model/goals';
import { groupThousands } from '../number';
import {
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';
import { infoTip, attachInfoTips } from './infoTip';
import { validateMonthInput, wireMonthInputs } from './monthInput';
import { DELETE_ICON, X_ICON } from '../views/icons';

interface GoalDialogOptions {
  existing?: NamedGoal;
  existingLabels?: string[];
  onRemove?: () => void;
}

let _activeExistingLabels: string[] = [];
let _milestones: GoalMilestone[] = [];
const _dialog = createDialogController<NamedGoal | null>(null, {
  overlaySelector: '.goal-dialog-overlay',
  reset: () => {
    _activeExistingLabels = [];
    _milestones = [];
  },
});

function _renderMilestoneRows(container: HTMLElement, goalDate?: string): void {
  const hasGoalDate = Boolean(goalDate?.trim());
  container.innerHTML = _milestones
    .map((m, i) => {
      const dateVal = hasGoalDate ? m.targetDate || '' : '';
      return `
    <div class="goal-milestone-row" data-ms-idx="${i}" data-ms-stored-date="${esc(m.targetDate || '')}">
      <div class="ms-header">
        <span class="ms-title">${t.dialogs.goal.milestone(i + 1)}</span>
        <button type="button" class="btn btn-sm btn-ghost btn-icon js-ms-del" data-ms-idx="${i}"
          aria-label="${t.dialogs.goal.removeMilestoneN(i + 1)}" title="${t.dialogs.goal.removeMilestone}">${DELETE_ICON}</button>
      </div>
      <div class="ms-body">
        <div class="ms-row">
          <div class="ms-field">
            <span class="form-label">${t.dialogs.goal.amount}</span>
            ${suffixed(
              `<input class="form-input ms-amount" data-number="money" type="text" inputmode="decimal"
              value="${esc(groupThousands(normalizeGoalAmount(m.targetAmount)))}" placeholder="${t.dialogs.goal.amountPlaceholder}"
              aria-label="${t.dialogs.goal.amountLabel(i + 1)}" aria-describedby="goald-ms-err">`,
              '€',
            )}
          </div>
          <div class="ms-field ms-date-field">
            <span class="form-label">${t.dialogs.goal.deadline} <span class="ms-opt">${t.dialogs.optional}</span></span>
            <div class="ms-date-wrap ${dateVal ? 'has-clear' : ''}" data-month-host>
              <span class="ms-date-control">
              <input id="goald-ms-date-${i}" class="form-input ms-date" type="month" value="${esc(dateVal)}" data-month-input
                max="${esc(hasGoalDate ? (goalDate ?? '') : '')}"
                ${!hasGoalDate ? `disabled title="${t.dialogs.goal.needsGoalDate}"` : ''}
                aria-label="${t.dialogs.goal.deadlineLabel(i + 1)}" aria-describedby="goald-ms-err">
              <button type="button" class="btn btn-sm btn-ghost btn-icon ms-date-clear-btn js-ms-date-clear"
                ${dateVal ? '' : 'hidden'} data-ms-idx="${i}" aria-label="${t.dialogs.goal.clearDeadlineN(i + 1)}" title="${t.dialogs.goal.clearDeadline}">${X_ICON}</button>
              </span>
            </div>
          </div>
        </div>
        <div class="ms-row">
          <div class="ms-field ms-label-field">
            <span class="form-label">${t.dialogs.goal.milestoneName} <span class="ms-opt">${t.dialogs.optional}</span></span>
            <input class="form-input ms-label" type="text"
              value="${esc(m.label || '')}" placeholder="${t.dialogs.goal.milestoneNamePlaceholder}"
              aria-label="${t.dialogs.goal.milestoneNameLabel(i + 1)}">
          </div>
        </div>
      </div>
    </div>`;
    })
    .join('');
  wireMonthInputs(container);
}

function _syncMilestonesFromDom(container: HTMLElement): void {
  _milestones = Array.from(container.querySelectorAll<HTMLElement>('.goal-milestone-row')).map(
    (row) => ({
      targetAmount: (row.querySelector<HTMLInputElement>('.ms-amount')?.value || '').trim(),
      label: (row.querySelector<HTMLInputElement>('.ms-label')?.value || '').trim(),
      targetDate: (row.querySelector<HTMLInputElement>('.ms-date')?.disabled
        ? row.dataset.msStoredDate
        : row.querySelector<HTMLInputElement>('.ms-date')?.value
      )?.trim(),
    }),
  );
}

export function goalDialog(opts: GoalDialogOptions = {}): Promise<NamedGoal | null> {
  return new Promise<NamedGoal | null>((resolve) => {
    _dialog.begin(resolve);
    _activeExistingLabels = opts.existingLabels ?? [];
    _milestones = (opts.existing?.milestones ?? []).map((m) => ({ ...m }));
    const existing = opts.existing;
    const title = existing ? t.dialogs.goal.editTitle : t.dialogs.goal.addTitle;

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay goal-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'goal-dialog-title');

    const existingDate = existing?.targetDate || '';

    overlay.innerHTML = `
      <div class="dialog-card">
        ${dialogHeaderHtml({ titleId: 'goal-dialog-title', title })}
        ${dialogTabsHtml(
          [
            { value: 'goal', label: t.dialogs.goal.tabs.goal },
            { value: 'milestones', label: t.dialogs.goal.tabs.milestones },
          ],
          'goal',
        )}
        <div class="dialog-fields">
          <div class="dialog-panel" data-panel="goal">
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="form-label" for="goald-label">${t.dialogs.goal.label}</label>
              <input id="goald-label" class="form-input" type="text" value="${esc(existing?.label || '')}" placeholder="${t.dialogs.goal.labelPlaceholder}" aria-describedby="goald-label-err">
              <span class="dialog-error dialog-error-compact" id="goald-label-err"></span>
            </div>
          </div>
          <div class="dialog-row goal-dialog-row-compact">
            <div class="dialog-field">
              <label class="form-label" for="goald-target">
                ${t.dialogs.goal.target}${infoTip(t.dialogs.goal.targetTip)}
              </label>
              ${suffixed(`<input id="goald-target" data-number="money" class="form-input" type="text" inputmode="decimal" value="${esc(groupThousands(normalizeGoalAmount(existing?.targetNetWorth || '')))}" placeholder="${t.dialogs.goal.targetPlaceholder}" aria-describedby="goald-target-err">`, '€')}
              <span class="dialog-error dialog-error-compact" id="goald-target-err"></span>
            </div>
            <div class="dialog-field goal-date-field">
              <label class="form-label" for="goald-date">
                ${t.dialogs.goal.date}${infoTip(t.dialogs.goal.dateTip)}
              </label>
              <div class="ms-date-wrap ${existingDate ? 'has-clear' : ''}" data-month-host>
                <span class="ms-date-control">
                <input id="goald-date" class="form-input ms-date" type="month" value="${esc(existingDate)}"
                  data-month-input aria-label="${t.dialogs.goal.dateLabel}">
                <button type="button" class="btn btn-sm btn-ghost btn-icon ms-date-clear-btn js-goal-date-clear"
                  ${existingDate ? '' : 'hidden'} aria-label="${t.dialogs.goal.clearDate}" title="${t.dialogs.goal.clearDate}">${X_ICON}</button>
                </span>
              </div>
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="form-label" for="goald-counts">
                ${t.dialogs.goal.counts}${infoTip(t.dialogs.goal.countsTip)}
              </label>
              <select id="goald-counts" class="form-input">
                <option value="">${t.dialogs.goal.countsAll}</option>
                <option value="cash" ${existing?.counts === 'cash' ? 'selected' : ''}>${t.dialogs.goal.countsCash}</option>
              </select>
            </div>
          </div>
          </div>
          <div class="dialog-panel" data-panel="milestones" hidden>
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="form-label">
                ${t.dialogs.goal.tabs.milestones}${infoTip(t.dialogs.goal.milestonesTip)}
              </label>
              <span class="dialog-error dialog-error-compact" id="goald-ms-err" role="alert"></span>
              <div id="goald-ms-list"></div>
              <button type="button" class="u-mt-1 btn btn-sm btn-outline js-ms-add">${t.dialogs.goal.addMilestone}</button>
            </div>
          </div>
          </div>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-goald-cancel">${t.common.cancel}</button>
          <button class="btn btn-sm btn-primary js-goald-submit">${existing ? t.dialogs.updateDraft : t.dialogs.addToDraft}</button>
        </div>
      </div>`;

    const msList = overlay.querySelector<HTMLElement>('#goald-ms-list')!;
    const dateInput = overlay.querySelector<HTMLInputElement>('#goald-date')!;
    const goalDateClearBtn = overlay.querySelector<HTMLButtonElement>('.js-goal-date-clear')!;
    const goalDateWrap = dateInput.closest('.ms-date-wrap') as HTMLElement;
    const getGoalDate = () => dateInput.value.trim();

    const updateGoalDateBtn = () => {
      const val = dateInput.value;
      goalDateClearBtn.hidden = !val;
      goalDateWrap.classList.toggle('has-clear', Boolean(val));
    };

    _renderMilestoneRows(msList, getGoalDate());

    overlay.addEventListener('click', (e) => {
      const target = e.target as Element;
      if (target.closest('.js-goal-date-clear')) {
        dateInput.value = '';
        validateMonthInput(dateInput);
        updateGoalDateBtn();
        _syncMilestonesFromDom(msList);
        _renderMilestoneRows(msList, getGoalDate());
        dateInput.focus();
        return;
      }
    });

    wireMonthInputs(overlay);
    dateInput.addEventListener('change', () => {
      updateGoalDateBtn();
      _syncMilestonesFromDom(msList);
      _renderMilestoneRows(msList, getGoalDate());
    });

    msList.addEventListener('click', (e) => {
      const target = e.target as Element;
      const clearBtn = target.closest('.js-ms-date-clear') as HTMLElement | null;
      if (clearBtn) {
        _syncMilestonesFromDom(msList);
        const idx = parseInt(clearBtn.dataset.msIdx ?? '0', 10);
        if (_milestones[idx]) _milestones[idx].targetDate = '';
        _renderMilestoneRows(msList, getGoalDate());
        msList.querySelector<HTMLInputElement>(`#goald-ms-date-${idx}`)?.focus();
        return;
      }
      const delBtn = target.closest('.js-ms-del') as HTMLElement | null;
      if (!delBtn) return;
      _syncMilestonesFromDom(msList);
      const index = parseInt(delBtn.dataset.msIdx!, 10);
      _milestones.splice(index, 1);
      _renderMilestoneRows(msList, getGoalDate());
      const amounts = msList.querySelectorAll<HTMLInputElement>('.ms-amount');
      (
        amounts[Math.min(index, amounts.length - 1)] ??
        overlay.querySelector<HTMLButtonElement>('.js-ms-add')
      )?.focus();
    });

    msList.addEventListener('change', (e) => {
      if ((e.target as Element).classList.contains('ms-date')) {
        const input = e.target as HTMLInputElement;
        const wrap = input.closest('.ms-date-wrap')!;
        wrap.classList.toggle('has-clear', Boolean(input.value));
        const clear = wrap.querySelector<HTMLButtonElement>('.js-ms-date-clear');
        if (clear) clear.hidden = !input.value;
        _syncMilestonesFromDom(msList);
      }
    });

    overlay.querySelector('.js-ms-add')?.addEventListener('click', () => {
      _syncMilestonesFromDom(msList);
      _milestones.push({ targetAmount: '', label: '', targetDate: '' });
      _renderMilestoneRows(msList, getGoalDate());
      msList.querySelectorAll<HTMLInputElement>('.ms-amount')[_milestones.length - 1]?.focus();
    });

    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(null),
      onSubmit: () => _submit(msList),
      cancelSelector: '.js-goald-cancel',
      confirmDiscard,
      submitSelector: '.js-goald-submit',
      initialFocusSelector: '#goald-label',
      onRemove: opts.existing ? opts.onRemove : undefined,
    });
    attachInfoTips(overlay);
    bindDialogTabs(overlay);
  });
}

function _submit(msList: HTMLElement): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;
  const { get, setErr } = makeDialogHelpers(overlay);

  setErr('goald-label', '');
  setErr('goald-target', '');
  const msErr = overlay.querySelector<HTMLElement>('#goald-ms-err');
  if (msErr) {
    msErr.textContent = '';
    msErr.removeAttribute('aria-invalid');
  }
  msList
    .querySelectorAll('[aria-invalid]')
    .forEach((input) => input.removeAttribute('aria-invalid'));
  const datesValid = Array.from(
    overlay.querySelectorAll<HTMLInputElement>('input[data-month-input]'),
  )
    .map(validateMonthInput)
    .every(Boolean);

  const label = get('goald-label');
  const targetNetWorth = get('goald-target');
  const normalizedLabel = normalizeGoalLabel(label);
  if (
    normalizedLabel &&
    _activeExistingLabels.some((l) => normalizeGoalLabel(l) === normalizedLabel)
  ) {
    setErr('goald-label', t.dialogs.goal.nameTaken);
  }
  if (!targetNetWorth) {
    setErr('goald-target', t.dialogs.goal.targetRequired);
  } else if (!(parseGoalAmount(targetNetWorth) > 0)) {
    setErr(
      'goald-target',
      numberError(targetNetWorth) === UNCLEAR_NUMBER
        ? UNCLEAR_NUMBER
        : t.dialogs.goal.targetPositive,
    );
  }

  _syncMilestonesFromDom(msList);
  const filledRows = Array.from(msList.querySelectorAll<HTMLElement>('.goal-milestone-row')).filter(
    (row) => row.querySelector<HTMLInputElement>('.ms-amount')?.value.trim(),
  );
  const targetDate = get('goald-date');
  const filledMilestones = _milestones
    .filter((m) => m.targetAmount.trim() !== '')
    .map((m) => (targetDate ? m : { ...m, targetDate: '' }));
  const msErrMsg = validateMilestones(filledMilestones, targetNetWorth, targetDate);
  if (datesValid && msErrMsg && msErr) {
    msErr.textContent = msErrMsg;
    const index = Number(/^\D*(\d+):/.exec(msErrMsg)?.[1] ?? 1) - 1;
    filledRows[index]
      ?.querySelector<HTMLInputElement>('.ms-amount')
      ?.setAttribute('aria-invalid', 'true');
  }

  if (overlay.querySelector('[aria-invalid="true"]')) {
    focusFirstInvalid(overlay);
    return;
  }

  _dismiss({
    label,
    targetNetWorth: normalizeGoalAmount(targetNetWorth),
    targetDate,
    ...(get('goald-counts') === 'cash' ? { counts: 'cash' as const } : {}),
    milestones:
      filledMilestones.length > 0
        ? filledMilestones.map((m) => ({
            ...m,
            targetAmount: normalizeGoalAmount(m.targetAmount),
          }))
        : undefined,
  });
}

function _dismiss(result: NamedGoal | null): void {
  _dialog.dismiss(result);
}
