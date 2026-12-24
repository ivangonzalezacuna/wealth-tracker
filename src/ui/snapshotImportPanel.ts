import { t } from '../i18n';
import { extractSnapshotPdf } from '../import/snapshotPdf';
import {
  proposeMappedStatement,
  validateStatementMonth,
  type SnapshotProposal,
} from '../import/snapshotDraft';
import type { SnapshotStatement } from '../import/snapshotStatement';
import { getSnapshotParser } from '../import/snapshotParsers';
import { validateSnapshotMapping, type SnapshotMapping } from '../import/snapshotMapping';
import {
  snapshotMappingFields,
  readSnapshotMappingFields,
  wireSnapshotMappingFields,
} from './snapshotMappingFields';
import { currentMonth, fmtEur2 } from '../utils';
import type { Account } from '../types';

interface SnapshotImportHost {
  accounts(): Account[];
  month(): string;
  selectMonth(month: string): void;
  mapping(type: string): SnapshotMapping | undefined;
  saveMapping(type: string, mapping: SnapshotMapping): Promise<void>;
  apply(values: SnapshotProposal[], statement: SnapshotStatement, mapping: SnapshotMapping): void;
  undo(): string;
  busy(value: boolean): void;
}

export function mountSnapshotImport(panel: HTMLElement, host: SnapshotImportHost): () => void {
  let controller: AbortController | undefined;
  let statement: SnapshotStatement | undefined;
  let sequence = 0;
  let disposed = false;
  let applied = false;
  let saving = false;
  panel.innerHTML = `
    <div class="snapd-actions">
      <button type="button" class="btn btn-sm btn-outline snap-pdf-choose">${t.statement.importPdf}</button>
    </div>
    <input id="snapd-pdf-file" type="file" accept=".pdf,application/pdf" hidden aria-label="${t.statement.fileLabel}">
    <div class="snap-pdf-panel" hidden>
      <div class="form-actions">
        <button type="button" class="btn btn-sm btn-ghost snap-pdf-cancel" hidden>${t.statement.cancelImport}</button>
        <button type="button" class="btn btn-sm btn-ghost snap-pdf-undo" hidden>${t.statement.undoImport}</button>
        <button type="button" class="btn btn-sm btn-ghost snap-pdf-change" hidden>${t.statement.changeMapping}</button>
      </div>
      <p class="note">${t.statement.intro}</p>
      <p class="note snap-pdf-status" role="status" aria-live="polite"></p>
      <p class="snap-pdf-source note"></p>
      <div class="snap-pdf-error dialog-error" role="alert"></div>
      <button type="button" class="btn btn-sm btn-outline snap-pdf-month" hidden>${t.statement.selectDocumentMonth}</button>
      <div class="snap-pdf-setup" hidden>
        <div class="section-label">${t.statement.whereBalances}</div>
        <div class="snap-pdf-mapping-fields"></div>
        <p class="note">${t.statement.remembered}</p>
        <button type="button" class="btn btn-sm btn-primary snap-pdf-save">${t.statement.saveAndFill}</button>
      </div>
    </div>`;
  const get = <T extends HTMLElement>(selector: string) => panel.querySelector<T>(selector)!;
  const file = get<HTMLInputElement>('#snapd-pdf-file');
  const status = get('.snap-pdf-status');
  const error = get('.snap-pdf-error');
  const setup = get('.snap-pdf-setup');
  const fields = get('.snap-pdf-mapping-fields');
  const cancel = get<HTMLButtonElement>('.snap-pdf-cancel');
  const undo = get<HTMLButtonElement>('.snap-pdf-undo');
  const change = get<HTMLButtonElement>('.snap-pdf-change');
  const month = get<HTMLButtonElement>('.snap-pdf-month');
  const save = get<HTMLButtonElement>('.snap-pdf-save');
  const choose = get<HTMLButtonElement>('.snap-pdf-choose');
  const setBusy = (busy: boolean) => {
    host.busy(busy);
    choose.disabled = saving;
    save.disabled = saving;
    undo.disabled = saving;
    change.disabled = saving;
    month.disabled = saving;
    fields.querySelectorAll<HTMLSelectElement>('select').forEach((field) => {
      field.disabled = saving;
    });
  };
  const showSetup = (mapping?: SnapshotMapping) => {
    if (!statement) return;
    fields.innerHTML = snapshotMappingFields(
      host.accounts(),
      'snapd-pdf',
      mapping,
      statement.documentType,
      statement.date.slice(0, 7),
    );
    wireSnapshotMappingFields(fields);
    setup.hidden = false;
  };
  const fill = (mapping: SnapshotMapping) => {
    if (!statement || applied) return;
    mapping = validateSnapshotMapping(
      mapping,
      host.accounts(),
      statement.documentType,
      statement.date.slice(0, 7),
    );
    const issue = validateStatementMonth(statement.date, host.month(), currentMonth());
    month.hidden = !issue;
    if (issue) {
      error.textContent = issue;
      return;
    }
    const investment = getSnapshotParser(statement.documentType).mapping.kind === 'investment';
    const partial =
      investment &&
      (statement.securities === undefined ||
        statement.cash === undefined ||
        statement.total === undefined);
    const values = proposeMappedStatement(statement, host.accounts(), mapping);
    host.apply(values, statement, mapping);
    applied = true;
    setup.hidden = true;
    cancel.hidden = true;
    undo.hidden = false;
    change.hidden = false;
    error.textContent = '';
    const count = investment ? statement.positions.length : values.length;
    const balances = partial
      ? t.statement.incomplete
      : mapping.mode === 'positions'
        ? t.statement.balancesKept
        : t.statement.balancesFilled;
    status.textContent = `${t.statement.filled(investment, count)} ${balances} ${t.statement.nothingSaved}`;
  };
  const resolveMapping = () => {
    if (!statement) return;
    let mapping: SnapshotMapping | undefined;
    try {
      const saved = host.mapping(statement.documentType);
      mapping = saved
        ? validateSnapshotMapping(
            saved,
            host.accounts(),
            statement.documentType,
            statement.date.slice(0, 7),
          )
        : undefined;
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : t.statement.needsRepair;
      showSetup();
      return;
    }
    if (!mapping) {
      showSetup();
      return;
    }
    try {
      fill(mapping);
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : t.statement.notFilled;
      status.textContent = t.statement.noValues;
      showSetup(mapping);
    }
  };
  const stop = () => {
    sequence++;
    controller?.abort();
    controller = undefined;
    cancel.hidden = true;
    setBusy(false);
  };
  choose.addEventListener('click', () => file.click());
  cancel.addEventListener('click', () => {
    stop();
    statement = undefined;
    setup.hidden = true;
    change.hidden = true;
    month.hidden = true;
    status.textContent = t.statement.cancelled;
    get('.snap-pdf-source').textContent = '';
    error.textContent = '';
    choose.focus();
  });
  file.addEventListener('change', () => {
    get('.snap-pdf-panel').hidden = false;
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    stop();
    statement = undefined;
    applied = false;
    setup.hidden = true;
    month.hidden = true;
    change.hidden = true;
    error.textContent = '';
    get('.snap-pdf-source').textContent = '';
    controller = new AbortController();
    const request = sequence;
    setBusy(true);
    status.textContent = t.statement.reading;
    cancel.hidden = false;
    void extractSnapshotPdf(selected, controller.signal)
      .then((result) => {
        if (disposed || request !== sequence) return;
        statement = result;
        get('.snap-pdf-source').textContent =
          `${getSnapshotParser(result.documentType).label} · ${result.date}${getSnapshotParser(result.documentType).mapping.kind === 'investment' ? ` · ${t.statement.securities(result.securities === undefined ? t.statement.unverified : fmtEur2(result.securities))} · ${t.statement.cash(result.cash === undefined ? t.statement.unverified : fmtEur2(result.cash))}` : ''}. ${result.warnings.join(' ')}`;
        status.textContent =
          getSnapshotParser(result.documentType).mapping.kind === 'investment'
            ? t.statement.positionsRecognized(result.positions.length)
            : t.statement.balancesRecognized(Object.keys(result.balances || {}).length);
        change.hidden = false;
        const issue = validateStatementMonth(result.date, host.month(), currentMonth());
        if (issue) {
          error.textContent = issue;
          month.hidden = false;
          return;
        }
        resolveMapping();
      })
      .catch((reason: unknown) => {
        if (disposed || request !== sequence) return;
        status.textContent = t.statement.manualAvailable;
        error.textContent = reason instanceof Error ? reason.message : t.statement.unreadable;
        cancel.hidden = true;
      })
      .finally(() => {
        if (!disposed && request === sequence) setBusy(false);
      });
  });
  month.addEventListener('click', () => {
    if (!statement) return;
    host.selectMonth(statement.date.slice(0, 7));
    resolveMapping();
  });
  change.addEventListener('click', () => {
    if (!statement || saving) return;
    try {
      showSetup(host.mapping(statement.documentType));
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : t.statement.needsRepair;
      showSetup();
    }
  });
  save.addEventListener('click', () => {
    if (!statement || saving) return;
    const current = statement;
    const issue = validateStatementMonth(current.date, host.month(), currentMonth());
    if (issue) {
      error.textContent = issue;
      month.hidden = false;
      return;
    }
    const request = sequence;
    let mapping: SnapshotMapping;
    try {
      mapping = readSnapshotMappingFields(
        fields,
        host.accounts(),
        current.documentType,
        current.date.slice(0, 7),
      );
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : t.statement.invalidMapping;
      return;
    }
    saving = true;
    setBusy(true);
    let persisted = false;
    void host
      .saveMapping(current.documentType, mapping)
      .then(() => {
        persisted = true;
        if (disposed || request !== sequence) return;
        if (applied) host.undo();
        applied = false;
        fill(mapping);
      })
      .catch((reason: unknown) => {
        if (!disposed && request === sequence)
          error.textContent = (
            persisted ? t.statement.mappingSavedNotFilled : t.statement.mappingNotSaved
          )(reason instanceof Error ? reason.message : t.statement.retryInSettings);
      })
      .finally(() => {
        saving = false;
        if (!disposed) setBusy(false);
      });
  });
  undo.addEventListener('click', () => {
    if (saving) return;
    stop();
    status.textContent = host.undo();
    undo.hidden = true;
    applied = false;
    statement = undefined;
    change.hidden = true;
    setup.hidden = true;
    month.hidden = true;
    error.textContent = '';
    get('.snap-pdf-source').textContent = '';
  });
  return () => {
    disposed = true;
    stop();
    statement = undefined;
  };
}
