import { mergeTransactions, selectNewTransactions, saveImportMeta } from '../db';
import { pushToCloud, markLocalChange } from '../sync/engine';
import { detectProfile } from '../import/parse';
import { builtInProfiles } from '../import/profiles/index';
import { nothingNewNotice, openCsvImportPreview, type CsvImportResult } from '../ui/csvImportPanel';
import { setImportPanelOpen } from '../views/log';
import { showMsg } from '../utils';
import { notify } from '../ui/toast';
import { setCachedImportMeta } from '../cache/db';
import type { PortfolioData } from '../types';
import {
  state,
  setSyncing,
  isSyncBusy,
  canEdit,
  ensureWriteAccess,
  handleSyncConflict,
  isReadOnly,
  computePdOrThrow,
  persistTransactionsState,
  syncNote,
  renderAll,
  showCacheWriteWarning,
} from '../main';

export function initCSVDrop() {
  const zone = document.getElementById('drop-zone');
  const inp = document.getElementById('csv-file-input') as HTMLInputElement | null;

  if (!zone || !inp) return;

  inp.addEventListener('change', () => {
    if (inp.files?.[0]) handleCSVFile(inp.files[0]);
  });
  // Dragging a file anywhere over the ledger card reveals the (collapsed) drop
  // zone, and a drop anywhere on the card is accepted.
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types?.includes('Files');
  const targets = [
    document.getElementById('csv-import-card'),
    document.getElementById('csv-import-modal'),
  ];
  for (const card of targets) {
    if (!card) continue;
    card.addEventListener('dragenter', (e) => {
      if (hasFiles(e)) setImportPanelOpen(true);
    });
    card.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      zone.classList.toggle('over', zone.contains(e.target as Node));
    });
    card.addEventListener('dragleave', (e) => {
      if (!card.contains(e.relatedTarget as Node | null)) zone.classList.remove('over');
    });
    card.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      zone.classList.remove('over');
      const f = e.dataTransfer?.files[0];
      if (f?.name.toLowerCase().endsWith('.csv')) handleCSVFile(f);
      else showMsg('import-msg', 'Please drop a .csv file', false);
    });
  }
}

async function handleCSVFile(file: File) {
  if (!canEdit()) {
    showMsg('import-msg', 'Please sign in before importing.', false);
    return;
  }
  if (isSyncBusy()) {
    showMsg('import-msg', 'A sync is already in progress.', false);
    return;
  }
  const container = document.getElementById('import-preview');
  if (!container) return;
  let csvText: string;
  try {
    csvText = await file.text();
  } catch (err) {
    showMsg('import-msg', `Could not read ${file.name}: ${(err as Error).message}`, false);
    return;
  }
  showMsg('import-msg', '', true);
  const headerLine = csvText.trim().split('\n')[0] || '';
  const source = { csvText, fileName: file.name, profile: detectProfile(headerLine) ?? null };
  const notice = nothingNewNotice(source, state.txs);
  if (notice) {
    const input = document.getElementById('csv-file-input') as HTMLInputElement | null;
    if (input) input.value = '';
    // The message sits on the ledger, behind the import dialog.
    setImportPanelOpen(false);
    notify(notice);
    return;
  }
  openCsvImportPreview(container, source, {
    profiles: builtInProfiles,
    existing: () => state.txs,
    blocked: () =>
      isReadOnly()
        ? 'Sign in to enable editing'
        : isSyncBusy()
          ? 'Sync in progress - try again in a moment'
          : '',
    confirm: confirmCsvImport,
    onOpenChange: (open) => {
      // The review replaces the drop zone inside the same dialog; closing it closes the dialog.
      const panel = document.getElementById('csv-import-panel');
      if (open) {
        setImportPanelOpen(true);
        if (panel) panel.hidden = true;
      } else {
        setImportPanelOpen(false);
      }
      const input = document.getElementById('csv-file-input') as HTMLInputElement | null;
      if (input) input.value = '';
    },
    onCancel: () => notify('Import cancelled. Nothing was saved.'),
  });
}

/** Store the reviewed rows. Validates the merged ledger before writing anything. */
async function confirmCsvImport(result: CsvImportResult): Promise<boolean> {
  if (!(await ensureWriteAccess('import-msg', 'Importing your file next.'))) return false;
  const newTxs = selectNewTransactions(state.txs, result.rows);
  if (!newTxs.length) {
    notify('Nothing new to import.');
    return false;
  }
  let nextPd: PortfolioData | null;
  try {
    nextPd = computePdOrThrow([...state.txs, ...newTxs]);
  } catch (err) {
    showMsg('import-msg', `Not imported: ${(err as Error).message}`, false);
    return false;
  }
  const before = state.txs.length;
  setSyncing(true);
  try {
    await mergeTransactions(state.txs, newTxs);
    const today = new Date().toISOString().slice(0, 10);
    await saveImportMeta(today);
    state.importMeta = { last_import: today };
    const metaCached = await setCachedImportMeta({ last_import: today });
    await persistTransactionsState(nextPd);
    if (!metaCached) showCacheWriteWarning();
    renderAll();
    const added = state.txs.length - before;
    const count = (n: number) => n.toLocaleString('de-DE');
    const was = (n: number) => `${count(n)} ${n === 1 ? 'was' : 'were'}`;
    const parts = [`${count(added)} transaction${added === 1 ? '' : 's'} imported.`];
    if (result.duplicateCount) parts.push(`${was(result.duplicateCount)} already there.`);
    if (result.excludedCount) parts.push(`${was(result.excludedCount)} left out.`);
    notify(parts.join(' ') + syncNote(), { variant: 'success' });
    // Push now so a reload can't pull the older cloud DB over the new rows;
    // if that's not possible they go up on the next sync.
    markLocalChange();
    try {
      await pushToCloud();
    } catch (err) {
      if (!handleSyncConflict(err))
        showMsg('import-msg', `Saved locally, but sync failed: ${(err as Error).message}`, false);
    }
    return true;
  } catch (err) {
    showMsg('import-msg', 'Error: ' + (err as Error).message, false);
    return false;
  } finally {
    setSyncing(false);
  }
}
