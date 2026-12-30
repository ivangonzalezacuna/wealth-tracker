import { connectForEdit, needsConnect, restoreFromPoint } from '../../app/bridge';
import { formatDate } from '../../dateFormat';
import { t } from '../../i18n';
import {
  listPoints,
  pointChanges,
  onPointsChanged,
  pointName,
  prefetchPoints,
  type DataShape,
  type PointChange,
  type PointList,
  type RestorePoint,
} from '../../sync/restorePoints';
import { isCollapsed } from '../../ui/collapseState';
import { whenOverlayHistorySettled } from '../../ui/overlayHistory';
import { restorePointsDialog } from '../../ui/restorePointsDialog';
import { esc } from '../../utils';
import { errorText, restoreResultToast, toastResult, withCardGuard } from './shared';

const IN_CARD = 2;

function changeLabel({ area, delta }: PointChange): string {
  const text = t.settings.points;
  if (area === 'settings' || !delta) return text.edited[area];
  return `${delta > 0 ? '+' : '-'}${text.more[area](Math.abs(delta))}`;
}

function changeText(point: RestorePoint, now: DataShape | null): string {
  if (!now) return '';
  const changes = pointChanges(point, now);
  const text = t.settings.points;
  return changes.length ? changes.map(changeLabel).join(' · ') : text.sameAsNow;
}

function when(at: string): string {
  const date = new Date(at);
  return formatDate(date, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function pointListHtml(points: RestorePoint[], now: DataShape | null): string {
  const rows = points.map(
    (point) => `
    <button type="button" class="settings-item settings-item-compact point-row js-restore-point" data-point="${esc(point.id)}">
      <span class="settings-item-header"><span class="settings-item-label">${esc(pointName(point))}</span><span class="settings-item-value">${esc(when(point.at))}</span></span>
      <span class="point-change">${esc(changeText(point, now))}</span>
    </button>`,
  );
  return `<div class="settings-items settings-items-compact">${rows.join('')}</div>`;
}

function showOpening(row: HTMLElement): () => void {
  const value = row.querySelector('.settings-item-value')!;
  const before = value.textContent;
  value.textContent = t.settings.points.opening;
  row.setAttribute('aria-busy', 'true');
  const others = [...document.querySelectorAll<HTMLButtonElement>('.js-restore-point')];
  others.forEach((button) => (button.disabled = true));
  return () => {
    value.textContent = before;
    row.removeAttribute('aria-busy');
    others.forEach((button) => (button.disabled = false));
  };
}

async function restore(
  point: RestorePoint,
  row: HTMLElement,
  opened: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<void> {
  let done = () => {};
  try {
    if (needsConnect()) {
      // The list closes first, as connecting has its own dialog.
      await opened();
      if (!(await connectForEdit('backup-msg', t.settings.points.connectNext))) return;
      await whenOverlayHistorySettled();
    }
    done = showOpening(row);
    opening = true;
    const btn = document.querySelector('#btn-restore-backup') as HTMLButtonElement;
    const result = await restoreFromPoint(
      point,
      (apply) => withCardGuard('backup', btn, apply, { busyText: t.settings.backup.restoring }),
      opened,
    );
    restoreResultToast(result);
  } catch (err) {
    await opened();
    toastResult('backup-msg', t.settings.backup.restoreFailed(errorText(err)), 'error');
  } finally {
    done();
    opening = false;
    void render();
  }
}

// What was last drawn outlives a redraw of the settings view, so it does not blink.
let shown = '';
let listed: PointList = { points: [], missing: null, now: null };
let opening = false;

export function restorePointsHtml(): string {
  return `<div id="restore-points">${shown}</div>`;
}

function draw(box: HTMLElement, html: string): void {
  // A redraw would unlock the rows; it follows once the point is closed.
  if (box.innerHTML && (opening || html === shown)) return;
  shown = html;
  box.innerHTML = html;
}

async function render(): Promise<void> {
  const box = document.getElementById('restore-points');
  // Listing costs a Drive request, so only an open card asks.
  if (!box || isCollapsed('card:backup')) return;
  const text = t.settings.points;
  const title = `<p class="note">${text.title}</p>`;
  if (!shown) box.innerHTML = `${title}<p class="note">${text.loading}</p>`;
  try {
    listed = await listPoints();
    const { points, missing, now } = listed;
    const latest = points.slice(0, IN_CARD);
    prefetchPoints(latest);
    const note =
      missing === 'offline'
        ? text.notConnected
        : missing
          ? text.loadFailed(missing.message)
          : points.length
            ? ''
            : text.none;
    const foot =
      points.length > IN_CARD
        ? `<div class="history-foot">
            <p class="note">${text.latest(latest.length, points.length)}</p>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-view-points">${text.viewAll}</button>
          </div>`
        : '';
    draw(
      box,
      `${title}${latest.length ? pointListHtml(latest, now) : ''}${note ? `<p class="note">${esc(note)}</p>` : ''}${foot}`,
    );
  } catch (err) {
    draw(box, `${title}<p class="note">${esc(text.loadFailed(errorText(err)))}</p>`);
  }
}

function onClick(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.closest('#btn-view-points')) {
    restorePointsDialog(pointListHtml(listed.points, listed.now), (id, row, opened) => {
      const point = listed.points.find((p) => p.id === id);
      if (point) void restore(point, row, opened);
    });
    return;
  }
  const row = target.closest<HTMLElement>('.js-restore-point');
  const point = listed.points.find((p) => p.id === row?.dataset.point);
  if (row && point) void restore(point, row);
}

export function attachRestorePoints(root: HTMLElement): void {
  onPointsChanged(() => void render());
  root.querySelector('#restore-points')?.addEventListener('click', onClick);
  root
    .querySelector('#settings-heading-backup')
    ?.addEventListener('click', () => window.setTimeout(() => void render()));
  void render();
}
