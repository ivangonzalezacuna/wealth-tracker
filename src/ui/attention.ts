/** Attention trail: a dot on the tab and sub-tab chip, and a warning state on the affected card. */
import { driftStatus } from '../model/drift';
import { isBackupStale } from '../backup/exportImport';
import { fmtMon, fmtPctVal } from '../utils';
import { dueMonths } from '../model/monthCalendar';
import { attachInfoTips, hideInfoTip } from './infoTip';

type AttentionLevel = 'warn' | 'alert';

interface AttentionItem {
  id: 'drift' | 'backup' | 'snapshot' | 'drafts';
  level: AttentionLevel;
  /** Main navigation tab that leads to the item. */
  tabId: string;
  /** Sub-tab chip inside that section. */
  chipId: string;
  /** Card that shows the warning state. */
  cardId: string;
  /** Header badge, for cards with no status of their own. */
  badge?: string;
  text: string;
}

export interface AttentionInput {
  maxDrift: number | null;
  driftThresholdPct?: number;
  /** Omit when backup state is unknown (signed out or settings not loaded). */
  backup?: { lastBackupAt?: string; hasData: boolean };
  /** Snapshot dates; omit when the user cannot edit. */
  snapshotDates?: string[];
  now?: Date;
  /** Settings sub-tab chips that hold unsaved changes. */
  draftChipIds?: string[];
}

function driftAttention(
  maxDrift: number,
  thresholdPct?: number,
): { level: AttentionLevel; text: string } | null {
  const status = driftStatus(maxDrift, thresholdPct);
  if (status.level === 'ok') return null;
  const high = status.level === 'high';
  const limit = high
    ? `over ${fmtPctVal(status.highThreshold, 'auto')} (high threshold)`
    : `over ${fmtPctVal(status.threshold, 'auto')} (threshold)`;
  return {
    level: high ? 'alert' : 'warn',
    text: `${status.label}: max allocation drift is ${fmtPctVal(maxDrift)}, ${limit}`,
  };
}

function dueLabel(due: string[]): string {
  const first = due[0];
  const last = due[due.length - 1];
  if (due.length === 1) return `${fmtMon(first)} snapshot`;
  const from = first.slice(0, 4) === last.slice(0, 4) ? fmtMon(first).slice(0, 3) : fmtMon(first);
  return `${from} to ${fmtMon(last)} snapshots`;
}

export function collectAttention(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const drift =
    input.maxDrift === null ? null : driftAttention(input.maxDrift, input.driftThresholdPct);
  if (drift)
    items.push({
      id: 'drift',
      ...drift,
      tabId: 'tab-portfolio',
      chipId: 'tab-holdings',
      cardId: 'port-alloc-card',
    });
  const backup = input.backup;
  if (backup?.hasData && isBackupStale(backup.lastBackupAt, input.now)) {
    items.push({
      id: 'backup',
      level: 'warn',
      tabId: 'tab-settings',
      chipId: 'settings-tab-advanced',
      cardId: 'settings-card-backup',
      badge: 'Backup due',
      text: backup.lastBackupAt ? 'Last backup is over 30 days old' : 'No backup yet',
    });
  }
  const due = input.snapshotDates ? dueMonths(input.snapshotDates, input.now) : [];
  if (due.length > 0) {
    items.push({
      id: 'snapshot',
      level: 'warn',
      tabId: 'tab-log',
      chipId: 'log-tab-snapshots',
      cardId: 'snap-strip',
      text: `${dueLabel(due)} not logged yet`,
    });
  }
  for (const chipId of input.draftChipIds ?? []) {
    items.push({
      id: 'drafts',
      level: 'warn',
      tabId: 'tab-settings',
      chipId,
      cardId: '',
      text: 'Unsaved changes',
    });
  }
  return items;
}

let _source: (() => AttentionInput) | null = null;
let _items: AttentionItem[] = [];

/** Registers how the current attention state is computed. */
export function setAttentionSource(source: () => AttentionInput): void {
  _source = source;
}

/** Recomputes the attention items and redraws the trail. */
export function refreshAttention(): void {
  if (_source) _items = collectAttention(_source());
  applyAttention();
}

const NO_LABEL = '\u0000';
const CARD_CLASSES = ['attn-card', 'attn-card--warn', 'attn-card--alert'];

function clear(root: Document): void {
  root.querySelectorAll<HTMLElement>('.attn-dot, .attn-badge').forEach((el) => {
    hideInfoTip(el);
    el.remove();
  });
  root.querySelectorAll('.attn-card').forEach((el) => el.classList.remove(...CARD_CLASSES));
  root.querySelectorAll<HTMLElement>('[data-attn-label]').forEach((el) => {
    const original = el.dataset.attnLabel!;
    if (original === NO_LABEL) el.removeAttribute('aria-label');
    else el.setAttribute('aria-label', original);
    delete el.dataset.attnLabel;
  });
}

function markWithDot(el: HTMLElement, items: AttentionItem[]): void {
  const level: AttentionLevel = items.some((i) => i.level === 'alert') ? 'alert' : 'warn';
  const text = [...new Set(items.map((i) => i.text))].join('. ');
  const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '';
  el.dataset.attnLabel = el.getAttribute('aria-label') ?? NO_LABEL;
  el.setAttribute('aria-label', `${name}, needs attention: ${text}`);
  const dot = tipTrigger(`attn-dot attn-dot--${level}`, text, level);
  // Navigation dots explain on hover but never intercept selection.
  dot.dataset.tipClick = 'navigate';
  dot.setAttribute('aria-hidden', 'true');
  el.append(dot);
}

function tipTrigger(className: string, text: string, level: AttentionLevel): HTMLElement {
  const el = document.createElement('span');
  el.className = className;
  el.dataset.tipTrigger = '';
  el.dataset.tip = text;
  el.dataset.tipVariant = level;
  return el;
}

function group(items: AttentionItem[], key: 'tabId' | 'chipId'): Map<string, AttentionItem[]> {
  const map = new Map<string, AttentionItem[]>();
  for (const item of items) map.set(item[key], [...(map.get(item[key]) ?? []), item]);
  return map;
}

/** Draws the current trail on whatever part of the page is mounted. */
export function applyAttention(root: Document = document): void {
  clear(root);
  for (const key of ['tabId', 'chipId'] as const) {
    for (const [id, items] of group(_items, key)) {
      const el = root.getElementById(id);
      if (el) markWithDot(el, items);
    }
  }
  for (const item of _items) {
    const card = root.getElementById(item.cardId);
    if (!card) continue;
    card.classList.add('attn-card', `attn-card--${item.level}`);
    const title = card.querySelector('.card-title');
    if (!item.badge || !title) continue;
    const badge = tipTrigger(`badge attn-badge attn-badge--${item.level}`, item.text, item.level);
    badge.textContent = item.badge;
    title.append(badge);
  }
  const note = root.getElementById('settings-attn-note');
  if (note) {
    const backup = _items.find((i) => i.id === 'backup');
    note.hidden = !backup;
    note.textContent = backup ? `${backup.text}.` : '';
    if (backup) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'btn btn-sm btn-outline';
      open.textContent = 'Go to backup';
      open.addEventListener('click', () => {
        root.getElementById('settings-tab-advanced')?.click();
        const header = root.getElementById('settings-heading-backup');
        if (header?.getAttribute('aria-expanded') === 'false') header.click();
        header?.scrollIntoView({ block: 'start' });
      });
      note.append(open);
    }
  }
  attachInfoTips(root);
}

/** Test helper. */
export function resetAttentionForTests(): void {
  _source = null;
  _items = [];
}
