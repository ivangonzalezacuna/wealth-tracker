import { t } from './i18n';

import { parseWithProfile, detectProfile } from './import/parse';
import { parseNumber } from './import/parse';
import type { Transaction } from './types';

export function parseNum(s: string | null | undefined): number {
  return parseNumber(s, 'auto');
}

export function parseCSV(text: string): Transaction[] {
  const headerLine = text.trim().split('\n')[0] || '';
  const profile = detectProfile(headerLine);
  if (!profile) throw new Error(t.misc.unknownCsv);
  const { transactions } = parseWithProfile(text, profile);
  return transactions;
}
