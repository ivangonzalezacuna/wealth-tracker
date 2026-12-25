import { t } from '../i18n';
import type { Account } from '../types';
import { validateSnapshotMapping, type SnapshotMapping } from '../import/snapshotMapping';
import { getSnapshotParser } from '../import/snapshotParsers';
import { esc } from '../utils';
import { isAccountClosedInMonth } from '../model/accounts';

export function snapshotMappingFields(
  accounts: Account[],
  prefix: string,
  mapping: SnapshotMapping | undefined,
  type: string,
  month?: string,
): string {
  accounts = accounts.filter((a) => !month || !isAccountClosedInMonth(a, month));
  const schema = getSnapshotParser(type).mapping;
  if (schema.kind === 'balances')
    return schema.slots
      .map(
        (slot, index) => `
      <div class="dialog-field">
        <label class="form-label" for="${prefix}-balance-${index}">${t.statement.slotAccount(esc(slot.label))}</label>
        <select id="${prefix}-balance-${index}" class="form-input" data-mapping-balance="${esc(slot.key)}">
          <option value="">${t.statement.chooseAccount}</option>
          ${accounts
            .filter((a) => slot.moneyTypes.includes((a.moneyType || '').toLowerCase()))
            .map((a) => {
              const key = a.id || a.key || '';
              return `<option value="${esc(key)}" ${mapping?.mode === 'balances' && mapping.balanceAccounts[slot.key] === key ? 'selected' : ''}>${esc(a.label)}</option>`;
            })
            .join('')}
        </select>
      </div>`,
      )
      .join('');
  const primary = accounts.find(
    (a) => a.isPrimaryInvestment && a.moneyType?.toLowerCase() === 'investment',
  );
  const key = mapping?.securitiesAccount || primary?.id || primary?.key || '';
  return `
    <div class="dialog-field"><label class="form-label" for="${prefix}-securities">${t.statement.securitiesAccount}</label><select id="${prefix}-securities" class="form-input" data-mapping-primary><option value="">${t.statement.chooseInvestment}</option>${accounts
      .filter((a) => a.moneyType?.toLowerCase() === 'investment')
      .map(
        (a) =>
          `<option value="${esc(a.id || a.key || '')}" ${(a.id || a.key) === key ? 'selected' : ''}>${esc(a.label)}</option>`,
      )
      .join('')}</select></div>
    <div class="dialog-field">
      <label class="form-label" for="${prefix}-mode">${t.statement.balanceMapping}</label>
      <select id="${prefix}-mode" class="form-input" data-mapping-mode>
        ${[
          ['combined', t.statement.combined],
          ['split', t.statement.split],
          ['positions', t.statement.positionsOnly],
        ]
          .map(
            ([value, label]) =>
              `<option value="${value}" ${value === (mapping?.mode || 'combined') ? 'selected' : ''}>${label}</option>`,
          )
          .join('')}
      </select>
    </div>
    <div class="dialog-field" data-mapping-cash-field ${mapping?.mode === 'split' ? '' : 'hidden'}>
      <label class="form-label" for="${prefix}-cash">${t.statement.cashAccount}</label>
      <select id="${prefix}-cash" class="form-input" data-mapping-cash>
        <option value="">${t.statement.chooseCash}</option>
        ${accounts
          .filter(
            (a) =>
              (a.id || a.key) !== key &&
              ['cash', 'savings'].includes((a.moneyType || '').toLowerCase()),
          )
          .map(
            (a) =>
              `<option value="${esc(a.id || a.key || '')}" ${(a.id || a.key) === mapping?.cashAccount ? 'selected' : ''}>${esc(a.label)}</option>`,
          )
          .join('')}
      </select>
    </div>`;
}

export function wireSnapshotMappingFields(root: HTMLElement): void {
  root.querySelector('[data-mapping-mode]')?.addEventListener('change', () => {
    root.querySelector<HTMLElement>('[data-mapping-cash-field]')!.hidden =
      root.querySelector<HTMLSelectElement>('[data-mapping-mode]')!.value !== 'split';
  });
}

export function readSnapshotMappingFields(
  root: HTMLElement,
  accounts: Account[],
  type: string,
  month?: string,
): SnapshotMapping {
  if (getSnapshotParser(type).mapping.kind === 'balances')
    return validateSnapshotMapping(
      {
        mode: 'balances',
        balanceAccounts: Object.fromEntries(
          Array.from(
            root.querySelectorAll<HTMLSelectElement>('[data-mapping-balance]'),
            (field) => [field.dataset.mappingBalance, field.value],
          ),
        ),
      },
      accounts,
      type,
      month,
    );
  return validateSnapshotMapping(
    {
      mode: root.querySelector<HTMLSelectElement>('[data-mapping-mode]')?.value,
      securitiesAccount: root.querySelector<HTMLInputElement>('[data-mapping-primary]')?.value,
      cashAccount: root.querySelector<HTMLSelectElement>('[data-mapping-cash]')?.value,
    },
    accounts,
    type,
    month,
  );
}
