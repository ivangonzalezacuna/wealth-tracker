import { t } from '../i18n';
import { describeConflicts } from '../sync/describe';
import { mergeRows, type Rows } from '../sync/merge';
import { conflictReviewDialog } from '../ui/reviewDialog';
import { exportBackup } from './bridge';

const stamp = (rows: Rows): string =>
  JSON.stringify([...rows].sort(([a], [b]) => a.localeCompare(b)));

/**
 * Adds what was typed since `opened` to the data as it is now, asking only where both changed the
 * same value. Null when the person cancels.
 */
export async function combineDraft(
  opened: Rows,
  typed: Rows,
  readCurrent: () => Rows,
): Promise<Rows | null> {
  for (;;) {
    const current = readCurrent();
    const merged = mergeRows(opened, typed, current);
    if (!merged.conflicts.length) return merged.rows;
    const choices = await conflictReviewDialog(
      describeConflicts(merged.conflicts, { base: opened, local: typed, cloud: current }),
      {
        onExport: exportBackup,
        notice: t.compare.draftNotice,
        applyLabel: t.compare.applySave,
        laterLabel: t.common.cancel,
      },
    );
    if (!choices) return null;
    // A sync behind the dialog would make the answers stale.
    if (stamp(current) === stamp(readCurrent())) {
      return mergeRows(opened, typed, current, choices).rows;
    }
  }
}

/** A settings list on Save. Without `opened` nothing changed elsewhere, so the draft stands. */
export async function combineList<T>(
  opened: T[] | undefined,
  draft: T[],
  stored: () => T[],
  toRows: (list: T[]) => Rows,
  fromRows: (rows: Rows) => T[],
): Promise<T[] | null> {
  if (!opened) return draft;
  const rows = await combineDraft(toRows(opened), toRows(draft), () => toRows(stored()));
  return rows && fromRows(rows);
}
