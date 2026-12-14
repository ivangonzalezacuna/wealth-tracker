import { describe, expect, it } from 'vitest';
import { computePD } from '../portfolio';
import { TxType, type Transaction } from '../types';
import { ledgerErrorText } from './ledgerError';

const sell: Transaction = {
  id: 's',
  date: '2025-03-01',
  source: 'manual',
  category: '',
  type: TxType.SELL,
  name: 'World ETF',
  isin: 'IE00B4L5Y983',
  shares: 5,
  price: 0,
  amount: 500,
  fee: 0,
  tax: 0,
  currency: 'EUR',
  fxRate: 1,
  note: '',
};

describe('ledgerErrorText', () => {
  it.each(['avgco', 'fifo', 'lifo'] as const)('explains an oversell (%s)', (method) => {
    let message = '';
    try {
      computePD([sell], { method });
    } catch (error) {
      message = ledgerErrorText(error);
    }
    expect(message).toMatch(/^Not enough shares: selling 5 of World ETF on .*only 0 held then\.$/);
  });

  it('keeps other messages', () => {
    expect(ledgerErrorText(new Error('boom'))).toBe('boom');
  });
});
