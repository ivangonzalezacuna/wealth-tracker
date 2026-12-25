import { t } from '../i18n';
import type { Account } from '../types';
import type { SnapshotStatement } from './snapshotStatement';
import { getSnapshotParser } from './snapshotParsers';
import { validateSnapshotMapping, type SnapshotMapping } from './snapshotMapping';
import { positionKey } from '../model/snapshotPositions';
import { isAccountClosedInMonth } from '../model/accounts';

export interface SnapshotProposal {
  key: string;
  label: string;
  value: number;
  isin?: string;
  accountId?: string;
}

export function validateStatementMonth(
  date: string,
  month: string,
  current: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return t.statementError.needDate;
  const [year, mm, day] = date.split('-').map(Number);
  if (mm < 1 || mm > 12 || day !== new Date(Date.UTC(year, mm, 0)).getUTCDate())
    return t.statementError.monthEndOnly;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month >= current)
    return t.statementError.completedMonth;
  if (date.slice(0, 7) !== month) return t.statementError.monthMismatch;
  return null;
}

export function proposeStatement(
  statement: SnapshotStatement,
  accounts: Account[],
  mode: 'positions' | 'combined' | 'split',
  primaryKey: string,
  cashKey: string,
): SnapshotProposal[] {
  const primary = accounts.find((a) => (a.id || a.key) === primaryKey);
  if (!primary || primary.moneyType?.toLowerCase() !== 'investment')
    throw new Error(t.statementError.selectInvestment);
  if (isAccountClosedInMonth(primary, statement.date.slice(0, 7)))
    throw new Error(t.statementError.securitiesClosed);
  const proposals: SnapshotProposal[] = statement.positions.map((p) => {
    const key = positionKey(primaryKey, p.isin);
    return {
      key,
      isin: p.isin,
      label: p.name,
      value: p.value,
      accountId: primaryKey,
    };
  });
  if (mode === 'positions') return proposals;
  if (mode === 'combined') {
    if (statement.total === undefined) throw new Error(t.statementError.noCombined);
    proposals.unshift({
      key: primaryKey,
      label: t.statement.securitiesAndCash(primary.label),
      value: statement.total,
    });
  } else {
    const cash = accounts.find((a) => (a.id || a.key) === cashKey);
    if (
      !cash ||
      isAccountClosedInMonth(cash, statement.date.slice(0, 7)) ||
      cashKey === primaryKey ||
      !['cash', 'savings'].includes((cash.moneyType || '').toLowerCase())
    )
      throw new Error(t.statementError.selectCash);
    if (statement.securities === undefined || statement.cash === undefined)
      throw new Error(t.statementError.noTotals);
    proposals.unshift(
      {
        key: primaryKey,
        label: t.statement.securitiesOnly(primary.label),
        value: statement.securities,
      },
      { key: cashKey, label: t.statement.cashOnly(cash.label), value: statement.cash },
    );
  }

  return proposals;
}

export function proposeMappedStatement(
  statement: SnapshotStatement,
  accounts: Account[],
  mapping: SnapshotMapping,
): SnapshotProposal[] {
  mapping = validateSnapshotMapping(
    mapping,
    accounts,
    statement.documentType,
    statement.date.slice(0, 7),
  );
  if (mapping.mode !== 'balances') {
    const partial =
      statement.securities === undefined ||
      statement.cash === undefined ||
      statement.total === undefined;
    return proposeStatement(
      statement,
      accounts,
      partial ? 'positions' : mapping.mode,
      mapping.securitiesAccount,
      mapping.cashAccount || '',
    );
  }
  const schema = getSnapshotParser(statement.documentType).mapping;
  if (schema.kind !== 'balances') throw new Error(t.statementError.needsInvestmentMapping);
  return schema.slots.map((slot) => {
    const value = statement.balances?.[slot.key];
    if (value === undefined || !Number.isFinite(value))
      throw new Error(t.statementError.noSlotBalance(slot.label));
    return { key: mapping.balanceAccounts[slot.key], label: slot.label, value };
  });
}
