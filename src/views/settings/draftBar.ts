import { connectForEdit, needsConnect } from '../../app/bridge';
import { isBusy } from '../../sync/lock';
import { isSyncing } from '../../sync/engine';
import { plural } from '../../utils';
import { refreshAttention } from '../../ui/attention';

const LIST_NOUNS: Record<string, [string, string?]> = {
  accounts: ['account'],
  holdings: ['holding'],
  properties: ['property', 'properties'],
  goal: ['goal'],
};

const dirtySaves = (): HTMLButtonElement[] =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      '#settings-content button[data-draft-dirty="true"]',
    ),
  );

function changes(save: HTMLButtonElement): { count: number; label: string } {
  const card = save.closest<HTMLElement>('[data-card-key]');
  const noun = LIST_NOUNS[card?.dataset.cardKey ?? ''];
  if (!noun) {
    const name = (save.getAttribute('aria-label') ?? '').replace(/^Save\s+/i, '');
    return { count: 1, label: name.charAt(0).toUpperCase() + name.slice(1) };
  }
  const count =
    card!.querySelectorAll('.settings-item-new, .settings-item-edited, .settings-item-removed')
      .length || 1;
  return { count, label: plural(count, ...noun) };
}

/** The Settings sub-tabs that hold a draft, for the attention dots. */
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

/** One summary of every card's unsaved draft, with Save and Discard for all of them. */
export function renderDraftBar(): void {
  const bar = document.getElementById('draft-bar');
  if (!bar) return;
  const drafts = dirtySaves().map(changes);
  bar.hidden = drafts.length === 0;
  const total = drafts.reduce((sum, d) => sum + d.count, 0);
  bar.querySelector('b')!.textContent = plural(total, 'unsaved change');
  const busy = isBusy() || isSyncing();
  bar.querySelector('.note')!.textContent = busy
    ? 'Syncing, one moment'
    : drafts.map((d) => d.label).join(' · ');
  bar.querySelectorAll('button').forEach((button) => (button.disabled = busy));
  const marked = draftChipIds().join();
  if (marked === _marked) return;
  _marked = marked;
  refreshAttention();
}

const settled = () => !isBusy() && !document.querySelector('.confirm-overlay');

/** Clicks a card's Save and waits. False when the draft is still there afterwards. */
export async function saveCard(save: HTMLButtonElement): Promise<boolean> {
  save.click();
  for (let waited = 0; waited < 30_000; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (settled()) break;
  }
  return !dirtySaves().some((b) => b.id === save.id);
}

/** Brings a card that could not be saved into view, on whichever Settings tab it is. */
function reveal(saveId: string): void {
  const card = document.getElementById(saveId)?.closest('.card');
  const tab = card?.closest('.settings-group')?.getAttribute('aria-labelledby');
  if (tab) document.getElementById(tab)?.click();
  card?.scrollIntoView({ block: 'nearest' });
}

/** Saves one card at a time and stops at the first that stays unsaved (invalid or cancelled). */
async function saveAll(): Promise<void> {
  // Sign in once up front: the connecting card would otherwise read as a cancelled save.
  if (
    needsConnect() &&
    !(await connectForEdit('settings-connect-msg', 'Saving your changes next.'))
  )
    return;
  const tried = new Set<string>();
  for (;;) {
    const save = dirtySaves().find((b) => !tried.has(b.id));
    if (!save) return;
    tried.add(save.id);
    if (!(await saveCard(save))) return reveal(save.id);
  }
}

export function initDraftBar(): void {
  document.getElementById('btn-draft-save-all')?.addEventListener('click', () => void saveAll());
  document.getElementById('btn-draft-discard-all')?.addEventListener('click', discardDrafts);
  window.addEventListener('beforeunload', (e) => {
    if (dirtySaves().length) e.preventDefault();
  });
}
