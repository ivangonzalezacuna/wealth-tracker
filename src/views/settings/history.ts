import type { ConfigHistoryEntry } from '../../db';
import { formatDate } from '../../dateFormat';
import {
  formatSetting,
  renderChange,
  settingArea,
  settingName,
  UNLOGGED_SETTINGS,
  type ChangeArea,
  type ConfigChange,
} from '../../model/configChanges';
import { esc } from '../../utils';
import { t } from '../../i18n';
import { settingsCardHeader } from './shared';

const LATEST_COUNT = 3;

export interface HistoryItem extends ConfigChange {
  date: Date | null;
}

/** Rows written before old and new values were stored hold plain text. */
function parsePlainSummary(entity: string, summary: string): ConfigChange | null {
  if (summary === 'restored from backup') return { area: 'Backup', label: t.changes.restored };

  const assignment = /^(\w+) =(?: ([\s\S]*))?$/.exec(summary);
  if (assignment) {
    const [, key, value = ''] = assignment;
    if (UNLOGGED_SETTINGS.has(key)) return null;
    if (key === 'last_backup_at') return { area: 'Backup', label: t.changes.backupDownloaded };
    const structured = value.startsWith('{') || value.startsWith('[');
    return {
      area: settingArea(key),
      label: settingName(key),
      after: structured ? undefined : formatSetting(key, value),
    };
  }

  const area: ChangeArea = entity === 'Accounts' || entity === 'Holdings' ? entity : 'Other';
  if (area !== 'Other') {
    const [, count, noun] = /^updated (\d+) (accounts|holdings)$/.exec(summary) ?? [];
    if (noun === 'accounts') return { area, label: t.changes.accountsSaved(count) };
    if (noun === 'holdings') return { area, label: t.changes.holdingsSaved(count) };
    return { area, label: t.changes.areaSaved(t.settings.history.areas[area]) };
  }

  const keys = /^updated ([\w, ]+)$/.exec(summary)?.[1].split(', ');
  if (!keys) return { area, label: summary };
  const logged = keys.filter((key) => !UNLOGGED_SETTINGS.has(key));
  if (!logged.length) return null;
  const names = logged.map(settingName).join(', ');
  return { area: settingArea(logged[0]), label: t.changes.namesSaved(names) };
}

function parseSummary(entity: string, summary: string): ConfigChange | null {
  if (summary.startsWith('{')) {
    try {
      const change = JSON.parse(summary);
      const area = entity as ChangeArea;
      if (Array.isArray(change.text)) return renderChange({ ...change, area });
      // Rows written before keys were stored carry their English text.
      if (typeof change.label === 'string') return { ...change, area };
    } catch {
      // Shown as plain text below.
    }
  }
  return parsePlainSummary(entity, summary);
}

export function historyItems(entries: ConfigHistoryEntry[]): HistoryItem[] {
  return entries.flatMap((entry) => {
    const change = parseSummary(entry.entity, entry.summary.trim());
    if (!change) return [];
    const date = new Date(entry.timestamp);
    return [{ ...change, date: isNaN(date.getTime()) ? null : date }];
  });
}

const timeOf = (date: Date): string => formatDate(date, { hour: '2-digit', minute: '2-digit' });

function whenText(date: Date | null): string {
  if (!date) return '';
  const thisYear = date.getFullYear() === new Date().getFullYear();
  const day = formatDate(date, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
  return `${day}, ${timeOf(date)}`;
}

function rowHtml(item: HistoryItem): string {
  const before = item.before
    ? `<span class="history-was">${t.settings.history.was}</span>${esc(item.before)}`
    : '';
  return `
    <li class="history-row">
      <span class="history-when">${esc(whenText(item.date))}</span>
      <span class="history-area">${esc(t.settings.history.areas[item.area] ?? item.area)}</span>
      <span class="history-label">${esc(item.label)}</span>
      <span class="history-before">${before}</span>
      <span class="history-after">${esc(item.after)}</span>
    </li>`;
}

export function historyTableHtml(items: HistoryItem[], byMonth: boolean): string {
  let month = '';
  const rows = items.map((item) => {
    const current =
      byMonth && item.date ? formatDate(item.date, { month: 'long', year: 'numeric' }) : '';
    const heading =
      current && current !== month ? `<li class="history-month">${esc(current)}</li>` : '';
    month = current || month;
    return heading + rowHtml(item);
  });
  return `
    <ul class="history-list">
      <li class="history-row history-head" aria-hidden="true">
        <span>${t.settings.history.when}</span><span>${t.settings.history.area}</span><span>${t.settings.history.change}</span>
        <span class="history-before">${t.settings.history.before}</span><span class="history-after">${t.settings.history.after}</span>
      </li>
      ${rows.join('')}
    </ul>`;
}

export function historySummary(items: HistoryItem[]): string {
  const date = items[0]?.date;
  if (!date) return t.settings.history.noneYet;
  if (date.toDateString() === new Date().toDateString())
    return t.settings.history.lastToday(timeOf(date));
  return t.settings.history.last(whenText(date));
}

export function historyBodyHtml(items: HistoryItem[]): string {
  if (!items.length) return `<p class="note u-mt-3">${t.settings.history.empty}</p>`;
  const latest = items.slice(0, LATEST_COUNT);
  return `
    ${historyTableHtml(latest, false)}
    <div class="history-foot">
      <p class="note">${t.settings.history.latest(latest.length, items.length)}</p>
      <button type="button" class="btn btn-sm btn-ghost" id="btn-view-history">${t.settings.history.viewAll}</button>
    </div>`;
}

export function renderConfigHistoryCard(entries: ConfigHistoryEntry[]): string {
  const items = historyItems(entries);
  return `
    <div class="card card-collapsible collapsed" id="settings-card-config-history" data-card-key="config-history">
      ${settingsCardHeader('config-history', t.settings.history.title, historySummary(items))}
      <div class="card-body">${historyBodyHtml(items)}</div>
    </div>`;
}
