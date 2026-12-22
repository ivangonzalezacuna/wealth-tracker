import type { ConfigHistoryEntry } from '../../db';
import { formatEnglishDate } from '../../dateFormat';
import {
  formatSetting,
  settingArea,
  settingName,
  UNLOGGED_SETTINGS,
  type ChangeArea,
  type ConfigChange,
} from '../../model/configChanges';
import { esc, plural } from '../../utils';
import { settingsCardHeader } from './shared';

const LATEST_COUNT = 3;

export interface HistoryItem extends ConfigChange {
  date: Date | null;
}

/** Rows written before old and new values were stored hold plain text. */
function parsePlainSummary(entity: string, summary: string): ConfigChange | null {
  if (summary === 'restored from backup') return { area: 'Backup', label: 'Restored from backup' };

  const assignment = /^(\w+) = ([\s\S]*)$/.exec(summary);
  if (assignment) {
    const [, key, value] = assignment;
    if (UNLOGGED_SETTINGS.has(key)) return null;
    if (key === 'last_backup_at') return { area: 'Backup', label: 'Backup downloaded' };
    const structured = value.startsWith('{') || value.startsWith('[');
    return {
      area: settingArea(key),
      label: settingName(key),
      after: structured ? undefined : formatSetting(key, value),
    };
  }

  const area: ChangeArea =
    entity === 'Accounts' || entity === 'Holdings' ? entity : ('Other' as const);
  if (area !== 'Other') {
    const count = /^updated (\d+ \w+)$/.exec(summary)?.[1];
    return { area, label: count ? `${count} saved` : `${area} saved` };
  }

  const keys = /^updated ([\w, ]+)$/.exec(summary)?.[1].split(', ');
  if (!keys) return { area, label: summary };
  const logged = keys.filter((key) => !UNLOGGED_SETTINGS.has(key));
  if (!logged.length) return null;
  return { area: settingArea(logged[0]), label: `${logged.map(settingName).join(', ')} saved` };
}

function parseSummary(entity: string, summary: string): ConfigChange | null {
  if (summary.startsWith('{')) {
    try {
      const change = JSON.parse(summary);
      if (typeof change.label === 'string') return { ...change, area: entity as ChangeArea };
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

const timeOf = (date: Date): string =>
  formatEnglishDate(date, { hour: '2-digit', minute: '2-digit' });

function whenText(date: Date | null): string {
  if (!date) return '';
  const thisYear = date.getFullYear() === new Date().getFullYear();
  const day = formatEnglishDate(date, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
  return `${day}, ${timeOf(date)}`;
}

function rowHtml(item: HistoryItem): string {
  const before = item.before ? `<span class="history-was">was </span>${esc(item.before)}` : '';
  return `
    <li class="history-row">
      <span class="history-when">${esc(whenText(item.date))}</span>
      <span class="history-area">${esc(item.area)}</span>
      <span class="history-label">${esc(item.label)}</span>
      <span class="history-before">${before}</span>
      <span class="history-after">${esc(item.after)}</span>
    </li>`;
}

/** Column headings plus rows, under a heading per month when `byMonth` is set. */
export function historyTableHtml(items: HistoryItem[], byMonth: boolean): string {
  let month = '';
  const rows = items.map((item) => {
    const current =
      byMonth && item.date ? formatEnglishDate(item.date, { month: 'long', year: 'numeric' }) : '';
    const heading =
      current && current !== month ? `<li class="history-month">${esc(current)}</li>` : '';
    month = current || month;
    return heading + rowHtml(item);
  });
  return `
    <ul class="history-list">
      <li class="history-row history-head" aria-hidden="true">
        <span>When</span><span>Area</span><span>Change</span>
        <span class="history-before">Before</span><span class="history-after">After</span>
      </li>
      ${rows.join('')}
    </ul>`;
}

export function historySummary(items: HistoryItem[]): string {
  const date = items[0]?.date;
  if (!date) return 'No changes yet';
  if (date.toDateString() === new Date().toDateString())
    return `Last change today, ${timeOf(date)}`;
  return `Last change ${whenText(date)}`;
}

function bodyHtml(items: HistoryItem[]): string {
  if (!items.length) return '<p class="note u-mt-3">No changes recorded yet.</p>';
  const latest = items.slice(0, LATEST_COUNT);
  return `
    ${historyTableHtml(latest, false)}
    <div class="history-foot">
      <p class="note">Latest ${latest.length} of ${plural(items.length, 'change')}</p>
      <button type="button" class="btn btn-sm btn-ghost" id="btn-view-history">View all</button>
    </div>`;
}

export function renderConfigHistoryCard(entries: ConfigHistoryEntry[]): string {
  const items = historyItems(entries);
  return `
    <div class="card card-collapsible collapsed" id="settings-card-config-history" data-card-key="config-history">
      ${settingsCardHeader('config-history', 'Change history', historySummary(items))}
      <div class="card-body">${bodyHtml(items)}</div>
    </div>`;
}
