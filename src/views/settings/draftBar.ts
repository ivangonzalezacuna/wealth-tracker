import { connectForEdit, needsConnect } from '../../app/bridge';
import { isBusy } from '../../sync/lock';
import { isSyncing } from '../../sync/engine';
import { t } from '../../i18n';
import { muteSuccessToasts, notify } from '../../ui/toast';
import { refreshAttention } from '../../ui/attention';

const dirtySaves = (): HTMLButtonElement[] =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      '#settings-content button[data-draft-dirty="true"]',
    ),
  );

type ListCard = 'accounts' | 'holdings' | 'properties' | 'goal';

function changes(save: HTMLButtonElement): { count: number; label: string } {
  const card = save.closest<HTMLElement>('[data-card-key]');
  const key = card?.dataset.cardKey as ListCard;
  if (!['accounts', 'holdings', 'properties', 'goal'].includes(key)) {
    return { count: 1, label: t.settings.drafts[save.id].name };
  }
  const count =
    card!.querySelectorAll('.settings-item-new, .settings-item-edited, .settings-item-removed')
      .length || 1;
  return { count, label: t.settings.draftBar[key](count) };
}

export const draftChipIds = (): string[] => [
  ...new Set(
    dirtySaves().flatMap(
      (save) => save.closest('.settings-group')?.getAttribute('aria-labelledby') ?? [],
    ),
  ),
];

export const hasDrafts = (): boolean => dirtySaves().length > 0;

export function discardDrafts(): void {
  for (const save of dirtySaves()) {
    document.querySelector<HTMLButtonElement>(`[data-discard-for="${save.id}"]`)?.click();
  }
}

let _marked = '';

export function renderDraftBar(): void {
  const bar = document.getElementById('draft-bar');
  if (!bar) return;
  const drafts = dirtySaves().map(changes);
  bar.hidden = drafts.length === 0;
  const total = drafts.reduce((sum, d) => sum + d.count, 0);
  bar.querySelector('b')!.textContent = t.settings.draftBar.count(total);
  const busy = isBusy() || isSyncing();
  bar.querySelector('.note')!.textContent = busy
    ? t.settings.draftBar.syncing
    : drafts.map((d) => d.label).join(' · ');
  bar.querySelectorAll('button').forEach((button) => (button.disabled = busy));
  const marked = draftChipIds().join();
  if (marked === _marked) return;
  _marked = marked;
  refreshAttention();
}

const asking = () => !!document.querySelector('.confirm-overlay, .review-overlay');
const settled = () => !isBusy() && !asking();

export async function saveCard(save: HTMLButtonElement): Promise<boolean> {
  save.click();
  // Time spent answering a dialog does not count against the save.
  for (let waited = 0; waited < 30_000; waited += asking() ? 0 : 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (settled()) break;
  }
  return !dirtySaves().some((b) => b.id === save.id);
}

function reveal(saveId: string): void {
  const save = document.getElementById(saveId);
  const tab = save?.closest('.settings-group')?.getAttribute('aria-labelledby');
  if (tab) document.getElementById(tab)?.click();
  // Centred, so the reason beside Save is not left under the draft bar.
  save?.parentElement?.scrollIntoView({ block: 'center' });
}

async function saveAll(): Promise<void> {
  // Sign in up front, or the connecting card reads as a cancelled save.
  if (needsConnect() && !(await connectForEdit('settings-connect-msg', t.settings.savingNext)))
    return;
  let saved = 0;
  const failed = await muteSuccessToasts(async () => {
    const tried = new Set<string>();
    for (;;) {
      const save = dirtySaves().find((b) => !tried.has(b.id));
      if (!save) return undefined;
      tried.add(save.id);
      const { count } = changes(save);
      if (!(await saveCard(save))) return save;
      saved += count;
    }
  });
  if (!failed) {
    notify(t.settings.draftBar.saved(saved), { variant: 'success' });
    return;
  }
  const { name } = t.settings.drafts[failed.id];
  notify(t.settings.draftBar.stopped(name, saved), { variant: 'error' });
  reveal(failed.id);
}

export function initDraftBar(): void {
  document.getElementById('btn-draft-save-all')?.addEventListener('click', () => void saveAll());
  document.getElementById('btn-draft-discard-all')?.addEventListener('click', discardDrafts);
  window.addEventListener('beforeunload', (e) => {
    if (dirtySaves().length) e.preventDefault();
  });
}
