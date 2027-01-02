import { combineList } from '../../app/combineDraft';
import { listRows } from '../../sync/entryRows';
import { t } from '../../i18n';
import { setSettings, getGoals } from '../../store/config';
import { goalStartMonth, parseGoalAmount, validateGoalLabels } from '../../model/goals';
import { loadSnapshots } from '../../db';
import { fmtEur } from '../../utils';
import type { Settings, NamedGoal } from '../../types';
import { formatMonth } from '../../dateFormat';
import { goalDialog } from '../../ui/goalDialog';
import { ss } from './state';
import {
  settingsCardHeader,
  setListDraftState,
  bindDraftActions,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
} from './shared';
import type { EditableListController } from './editableList';
import {
  keptItems,
  clearDraftMarks,
  blockInvalidRows,
  createEditableListController,
} from './editableList';
import { listHeaderHtml, listRowHtml } from './listRow';

function _fmtGoalNW(raw: string): string {
  const n = parseGoalAmount(raw);
  return isFinite(n) ? fmtEur(n) : `\u20AC${raw}`;
}

function renderGoalRow(goal: NamedGoal, idx: number): string {
  const target = goal.targetNetWorth ? _fmtGoalNW(goal.targetNetWorth) : '';
  const title = goal.label || target || t.settings.goals.fallbackName(idx + 1);
  const date = goal.targetDate ? formatMonth(goal.targetDate) : '';
  const count = goal.milestones?.length ?? 0;
  const milestones = count ? t.settings.goals.milestones(count) : '';
  return listRowHtml(
    {
      name: title,
      sub: [date, milestones].filter(Boolean).join(' \u00B7 '),
      cols: [date, milestones, ''],
      primary: title !== target ? target : '',
      note: goal.counts === 'cash' ? t.accountTypes.cash : '',
    },
    goal,
    idx,
    'goal',
    'goal',
    'settings-goal-row',
  );
}

function goalRows(goals: NamedGoal[]): string {
  return goals.length
    ? listHeaderHtml([
        t.settings.columns.name,
        t.settings.columns.date,
        t.settings.columns.milestones,
        '',
        t.settings.columns.target,
      ]) + goals.map(renderGoalRow).join('')
    : '';
}

export function renderGoalCard(_settings: Settings): string {
  const goals = getGoals();
  ss._goals = goals.slice();
  return `
    <div class="card card-collapsible" id="settings-card-goal" data-card-key="goal">
      ${settingsCardHeader('goal', t.settings.goals.title, t.settings.goals.count(goals.length))}
      <div class="card-body">
        <p class="note u-mb-3 js-list-intro" ${goals.length ? 'hidden' : ''}>${t.settings.goals.intro}</p>
        <div id="settings-goals-tbl" class="settings-items settings-list settings-grid">
          ${goalRows(goals)}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-goal">${t.settings.goals.add}</button>
          <button class="btn btn-primary btn-sm" id="btn-save-goal" data-save-for="goal-msg" data-dirty="false" title="${t.settings.noChangesTitle}" disabled>${t.settings.goals.save}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="goal-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

export function rerenderGoalsTable(root: HTMLElement, goals: NamedGoal[]): void {
  ss._goals = goals.slice();
  const summary = root.querySelector('#settings-heading-goal .settings-card-summary');
  if (summary) summary.textContent = t.settings.goals.count(goals.length);
  root.querySelector('.js-list-intro')?.toggleAttribute('hidden', goals.length > 0);
  const tbl = root.querySelector('#settings-goals-tbl') as HTMLElement | null;
  if (!tbl) return;
  tbl.innerHTML = goalRows(goals);
}

function toggleGoalRemoval(controller: EditableListController<NamedGoal>, idx: number): void {
  if (isCardBusy('goal')) return;
  controller.toggleRemoval(idx);
}

export function attachGoalListeners(root: HTMLElement): void {
  bindDraftActions(root.querySelector('#btn-save-goal'), () => {
    clearDraftMarks(ss._goals ?? []);
    rerenderGoalsTable(root, getGoals().slice());
    setListDraftState('goal-msg', false);
  });
  const controller = createEditableListController<NamedGoal>({
    getItems: () => ss._goals ?? [],
    apply: (updated) => rerenderGoalsTable(root, updated),
    msgId: 'goal-msg',
    stored: getGoals,
  });
  root.querySelector('#btn-add-goal')?.addEventListener('click', async () => {
    const draft = await goalDialog({
      existingLabels: controller.items().map((goal) => goal.label),
    });
    if (!draft) return;
    controller.previewAdd({ ...draft, since: goalStartMonth(await loadSnapshots()) });
  });

  root.querySelector('#settings-goals-tbl')?.addEventListener('click', async (e) => {
    const editBtn = (e.target as Element).closest('.js-edit-goal') as HTMLButtonElement | null;
    if (editBtn) {
      const idx = parseInt(editBtn.dataset.idx ?? '');
      if (!isNaN(idx)) {
        const goals = controller.items();
        const existing = goals[idx];
        if (!existing) return;
        controller.begin();
        const draft = await goalDialog({
          existing,
          existingLabels: goals.filter((_, i) => i !== idx).map((goal) => goal.label),
          onRemove: () => {
            if (controller.stillAt(idx, existing)) toggleGoalRemoval(controller, idx);
          },
        });
        if (!draft) return;
        controller.previewUpdate(idx, { ...draft, since: existing.since }, existing);
      }
      return;
    }

    const delBtn = (e.target as Element).closest('.js-del-goal') as HTMLButtonElement | null;
    if (!delBtn) return;
    const idx = parseInt(delBtn.dataset.idx ?? '');
    if (!isNaN(idx)) toggleGoalRemoval(controller, idx);
  });

  root.querySelector('#btn-save-goal')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-goal') as HTMLButtonElement;
    const all = ss._goals ?? [];
    let goals = keptItems(all).filter((g) => g.targetNetWorth);
    const blocked = blockInvalidRows({
      msgId: 'goal-msg',
      noun: 'goal',
      items: goals,
      check: validateGoalLabels,
      rerender: () => rerenderGoalsTable(root, all),
    });
    if (blocked) return;
    try {
      const saved = await withCardGuard(
        'goal',
        btn,
        async () => {
          const opened = controller.openedIfChanged();
          const { toRows, fromRows } = listRows<NamedGoal>(
            [opened ?? [], goals, getGoals()],
            'goal',
            'goals',
            'label',
          );
          const list = await combineList(opened, goals, getGoals, toRows, fromRows);
          if (!list) return false;
          const problem = validateGoalLabels(list);
          if (problem) throw new Error(problem);
          await setSettings({ goals: JSON.stringify(list) });
          goals = list;
          return true;
        },
        { busyText: t.settings.saving },
      );
      if (!saved) return;
      clearDraftMarks(all);
      rerenderGoalsTable(root, goals);
      setListDraftState('goal-msg', false);
      toastResult('goal-msg', t.settings.goals.saved, 'success');
    } catch (err) {
      toastResult('goal-msg', t.settings.goals.saveFailed(errorText(err)), 'error');
    }
  });
}
