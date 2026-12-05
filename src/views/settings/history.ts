import type { ConfigHistoryEntry } from '../../db';
import { esc } from '../../utils';
import { formatEnglishDate, formatEnglishDateTime } from '../../dateFormat';
import { settingsCardHeader } from '../settings';

// ── Config history (audit log) ──────────────────────────────────────────────

function fmtHistoryTimestamp(iso: string): string {
  if (!iso) return '';
  try {
    return formatEnglishDateTime(new Date(iso));
  } catch {
    return iso;
  }
}

function parseHistoryDate(iso: string): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return isNaN(date.getTime()) ? null : date;
}

function fmtHistoryGroupLabel(iso: string): string {
  const date = parseHistoryDate(iso);
  if (!date) return fmtHistoryTimestamp(iso) || 'Unknown date';
  return formatEnglishDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtHistoryTime(iso: string): string {
  const date = parseHistoryDate(iso);
  if (!date) return fmtHistoryTimestamp(iso);
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const HISTORY_ENTITY_LABELS: Record<string, string> = {
  accounts: 'Accounts',
  holdings: 'Holdings',
  settings: 'Settings',
  restore: 'Restore',
  migration: 'Migration',
};

function formatHistoryEntity(entity: string): string {
  const normalized = String(entity || '')
    .trim()
    .toLowerCase();
  return HISTORY_ENTITY_LABELS[normalized] || entity || 'Other';
}

interface ConfigHistoryGroup {
  key: string;
  label: string;
  entries: ConfigHistoryEntry[];
}

interface HistorySummaryDisplay {
  text: string;
  title: string;
  detail?: string;
}

function parseJsonHistorySummary(summary: string): HistorySummaryDisplay | null {
  const match = /^\s*([^=]+?)\s*=\s*(\{[\s\S]*\}|\[[\s\S]*\])\s*$/.exec(summary);
  if (!match) return null;
  const label = match[1].trim();
  const payload = match[2].trim();
  if (!label || !payload) return null;
  try {
    const parsed = JSON.parse(payload);
    const countLabel = Array.isArray(parsed)
      ? `${parsed.length} item${parsed.length === 1 ? '' : 's'}`
      : `${Object.keys(parsed).length} key${Object.keys(parsed).length === 1 ? '' : 's'}`;
    return {
      text: `${label} (${countLabel})`,
      title: summary,
      detail: JSON.stringify(parsed, null, 2),
    };
  } catch {
    return null;
  }
}

function groupConfigHistoryEntries(entries: ConfigHistoryEntry[]): ConfigHistoryGroup[] {
  const groups: ConfigHistoryGroup[] = [];
  entries.forEach((entry) => {
    const date = parseHistoryDate(entry.timestamp);
    const key = date
      ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
      : `raw:${entry.timestamp}`;
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.key === key) {
      lastGroup.entries.push(entry);
      return;
    }
    groups.push({
      key,
      label: fmtHistoryGroupLabel(entry.timestamp),
      entries: [entry],
    });
  });
  return groups;
}

function describeHistorySummary(summary: string): HistorySummaryDisplay {
  const trimmed = String(summary || '').trim();
  const maxInlineChars = 56;
  if (!trimmed) {
    return { text: '', title: '' };
  }
  const key = trimmed.split('=')[0].trim();
  const friendly: Record<string, string> = {
    ui_collapse_state: 'Section visibility changed',
    last_backup_at: 'Backup export recorded',
    monthly_contrib_budget: 'Contribution amount changed',
    contribution_interval: 'Contribution cadence changed',
    calibration_interval: 'Calibration interval changed',
    costBasisMethod: 'Cost-basis method changed',
    riskFreeRate: 'Risk-free rate changed',
    fx_integration_enabled: 'FX preference changed',
  };
  if (trimmed.includes('=') && friendly[key]) {
    return { text: friendly[key], title: trimmed, detail: trimmed };
  }
  const parsedJsonSummary = parseJsonHistorySummary(trimmed);
  if (parsedJsonSummary) return parsedJsonSummary;
  if (trimmed.length <= maxInlineChars) return { text: trimmed, title: trimmed };
  return {
    text: `${trimmed.slice(0, maxInlineChars - 1)}…`,
    title: trimmed,
    detail: trimmed,
  };
}

function renderConfigHistoryRow(entry: ConfigHistoryEntry): string {
  const kindLabel = formatHistoryEntity(entry.entity);
  const summary = describeHistorySummary(entry.summary);
  const rowMain = `
    <span class="config-history-kind" title="${esc(kindLabel)}">${esc(kindLabel)}</span>
    <span class="config-history-summary-text">${esc(summary.text)}</span>
    <span class="config-history-when">${esc(fmtHistoryTime(entry.timestamp))}</span>`;
  if (summary.detail) {
    return `
          <details class="config-history-row config-history-row-expandable">
            <summary class="config-history-row-main" title="${esc(summary.title)}">
              ${rowMain}
            </summary>
            <pre class="config-history-row-detail">${esc(summary.detail)}</pre>
          </details>`;
  }
  return `
          <div class="config-history-row">
            <div class="config-history-row-main" title="${esc(summary.title)}">
              ${rowMain}
            </div>
          </div>`;
}

export function renderConfigHistoryCard(entries: ConfigHistoryEntry[]): string {
  let body: string;
  if (entries.length === 0) {
    body = '<p class="note mt-2">No changes recorded yet.</p>';
  } else {
    const rows = groupConfigHistoryEntries(entries)
      .map((e, idx) => {
        const groupRows = e.entries.map((entry) => renderConfigHistoryRow(entry)).join('');
        const count = e.entries.length;
        return `
        <details class="config-history-group"${idx === 0 ? ' open' : ''}>
          <summary class="config-history-group-row">
            <span class="config-history-group-date">${esc(e.label)}</span>
            <span class="config-history-group-count">${count} change${count === 1 ? '' : 's'}</span>
          </summary>
          <div class="config-history-group-body">
            ${groupRows}
          </div>
        </details>`;
      })
      .join('');
    body = `
      <div class="config-history-wrap">
        ${rows}
      </div>
      <p class="note config-history-note">Showing the last ${entries.length} change${entries.length === 1 ? '' : 's'}.</p>`;
  }

  return `
    <div class="card card-collapsible collapsed" id="settings-card-config-history" data-card-key="config-history">
      ${settingsCardHeader('config-history', 'Config history', 'Recent configuration changes')}
      <div class="card-body">
        <p class="note mb-2">Read-only log of recent configuration changes (accounts, holdings, settings).</p>
        ${body}
      </div>
    </div>`;
}
