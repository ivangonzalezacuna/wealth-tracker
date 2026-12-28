import { describe, it, expect } from 'vitest';
import { TxType } from '../types';
import type { TxTypeValue } from '../types';
import {
  missingColumns,
  parseWithProfile,
  detectProfile,
  previewSummary,
  parseNumber,
  parseDate,
  isValidIsoDate,
} from './parse';
import { tradeRepublicProfile } from './profiles/trade_republic';
import { classifyPreviewRows } from './previewRows';
import { n26Profile } from './profiles/n26';
import { builtInProfiles } from './profiles/index';
import { parseCSV } from '../csv';
import type { ImportProfile } from '../types';

const TR_CSV_SEMI = [
  'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
  'tx-001;2024-01-15;BUY;TRADING;iShares MSCI World;IE00B4L5Y983;10;75,50;-755,00;-1,50;0;EUR;',
  'tx-002;2024-02-01;BUY;TRADING;iShares EM;IE00BKM4GZ66;5;42,20;-211,00;0;0;EUR;',
  'tx-003;2024-03-01;SELL;TRADING;iShares EM;IE00BKM4GZ66;2;45,00;90,00;-0,50;0;EUR;',
  'tx-004;2024-03-15;DIVIDEND;;iShares MSCI World;IE00B4L5Y983;0;0;12,50;0;-2,00;EUR;',
  'tx-005;2024-04-01;INTEREST_PAYMENT;;Cash Interest;;0;0;3,75;0;0;EUR;',
  'tx-006;2024-04-15;FEE;;Platform Fee;;0;0;-1,00;0;0;EUR;',
  'tx-007;2024-05-01;TAX_OPTIMIZATION;;Tax Refund;;0;0;5,00;0;3,44;EUR;',
  'tx-008;2024-05-15;CUSTOMER_INPAYMENT;;Bank Transfer;;0;0;1000,00;0;0;EUR;',
  'tx-009;2024-06-01;CUSTOMER_OUTPAYMENT;;Cash Out;;0;0;-200,00;0;0;EUR;',
  'tx-010;2024-06-15;TRANSFER_INBOUND;;Portfolio Transfer;;0;0;500,00;0;0;EUR;',
].join('\n');

const TR_CSV_COMMA = [
  'transaction_id,date,type,category,name,symbol,shares,price,amount,fee,tax,currency,fx_rate',
  'tx-001,2024-01-15,BUY,TRADING,iShares MSCI World,IE00B4L5Y983,10,75.50,-755.00,-1.50,0,EUR,',
  'tx-002,2024-02-01,BUY,TRADING,iShares EM,IE00BKM4GZ66,5,42.20,-211.00,0,0,EUR,',
].join('\n');

const TR_CSV_WITH_UNMAPPED = [
  'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
  'tx-100;2024-01-01;BUY;TRADING;Test ETF;IE00TEST;1;100;-100;0;0;EUR;',
  'tx-101;2024-01-02;STOCK_SPLIT;CORPORATE_ACTION;Test ETF;IE00TEST;0;0;0;0;0;EUR;',
  'tx-102;2024-01-03;STOCK_SPLIT;CORPORATE_ACTION;Test ETF 2;IE00TEST2;0;0;0;0;0;EUR;',
  'tx-103;2024-01-04;REBATE;;Cash Rebate;;0;0;5;0;0;EUR;',
].join('\n');

describe('TR profile regression (parseWithProfile vs legacy parseCSV)', () => {
  it('semicolon-delimited German CSV produces identical results', () => {
    const legacy = parseCSV(TR_CSV_SEMI);
    const { transactions: engine } = parseWithProfile(TR_CSV_SEMI, tradeRepublicProfile);

    expect(engine).toHaveLength(legacy.length);
    for (let i = 0; i < legacy.length; i++) {
      expect(engine[i].id).toBe(legacy[i].id);
      expect(engine[i].date).toBe(legacy[i].date);
      expect(engine[i].source).toBe(legacy[i].source);
      expect(engine[i].type).toBe(legacy[i].type);
      expect(engine[i].name).toBe(legacy[i].name);
      expect(engine[i].isin).toBe(legacy[i].isin);
      expect(engine[i].shares).toBeCloseTo(legacy[i].shares);
      expect(engine[i].price).toBeCloseTo(legacy[i].price);
      expect(engine[i].amount).toBeCloseTo(legacy[i].amount);
      expect(engine[i].fee).toBeCloseTo(legacy[i].fee);
      expect(engine[i].tax).toBeCloseTo(legacy[i].tax);
      expect(engine[i].currency).toBe(legacy[i].currency);
      expect(engine[i].fxRate).toBeCloseTo(legacy[i].fxRate);
    }
  });

  it('comma-delimited dot-decimal CSV produces identical results', () => {
    const legacy = parseCSV(TR_CSV_COMMA);
    const { transactions: engine } = parseWithProfile(TR_CSV_COMMA, tradeRepublicProfile);

    expect(engine).toHaveLength(legacy.length);
    for (let i = 0; i < legacy.length; i++) {
      expect(engine[i].id).toBe(legacy[i].id);
      expect(engine[i].date).toBe(legacy[i].date);
      expect(engine[i].type).toBe(legacy[i].type);
      expect(engine[i].amount).toBeCloseTo(legacy[i].amount);
      expect(engine[i].shares).toBeCloseTo(legacy[i].shares);
    }
  });

  it('all canonical types are mapped correctly from TR', () => {
    const { transactions } = parseWithProfile(TR_CSV_SEMI, tradeRepublicProfile);
    const types = transactions.map((t) => t.type);

    expect(types).toContain(TxType.BUY);
    expect(types).toContain(TxType.SELL);
    expect(types).toContain(TxType.DIVIDEND);
    expect(types).toContain(TxType.INTEREST);
    expect(types).toContain(TxType.FEE);
    expect(types).toContain(TxType.TAX);
    expect(types).toContain(TxType.DEPOSIT);
    expect(types).toContain(TxType.WITHDRAWAL);
  });

  it('source is stamped as trade_republic', () => {
    const { transactions } = parseWithProfile(TR_CSV_SEMI, tradeRepublicProfile);
    for (const tx of transactions) {
      expect(tx.source).toBe('trade_republic');
    }
  });
});

describe('parseNumber', () => {
  it('handles German format 1.234,56', () => {
    expect(parseNumber('1.234,56', 'auto')).toBeCloseTo(1234.56);
    expect(parseNumber('1.234,56', 'comma')).toBeCloseTo(1234.56);
  });

  it('handles plain comma-decimal 12,34', () => {
    expect(parseNumber('12,34', 'auto')).toBeCloseTo(12.34);
    expect(parseNumber('12,34', 'comma')).toBeCloseTo(12.34);
  });

  it('handles dot-decimal 1234.56', () => {
    expect(parseNumber('1234.56', 'auto')).toBeCloseTo(1234.56);
    expect(parseNumber('1234.56', 'dot')).toBeCloseTo(1234.56);
  });

  it('handles negative German -1.234,56', () => {
    expect(parseNumber('-1.234,56', 'auto')).toBeCloseTo(-1234.56);
  });

  it('handles dot mode with thousands commas', () => {
    expect(parseNumber('1,234.56', 'dot')).toBeCloseTo(1234.56);
  });

  it('returns 0 for empty/null', () => {
    expect(parseNumber('', 'auto')).toBe(0);
    expect(parseNumber(null, 'auto')).toBe(0);
    expect(parseNumber(undefined, 'auto')).toBe(0);
  });

  it.each(['100EUR', '1,234abc', '12.3.4', '1,23,4', '1.23.456'])(
    'rejects malformed numeric token %s instead of parsing a numeric prefix',
    (value) => {
      expect(Number.isNaN(parseNumber(value, 'auto'))).toBe(true);
    },
  );

  it('rejects malformed grouping for explicit decimal modes', () => {
    expect(Number.isNaN(parseNumber('12,34,567', 'dot'))).toBe(true);
    expect(Number.isNaN(parseNumber('12.34.567', 'comma'))).toBe(true);
  });
});

describe('parseDate', () => {
  it('YYYY-MM-DD passthrough', () => {
    expect(parseDate('2024-01-15', 'YYYY-MM-DD')).toBe('2024-01-15');
  });

  describe('isValidIsoDate', () => {
    it('accepts valid iso date', () => {
      expect(isValidIsoDate('2024-02-29')).toBe(true);
    });

    it('rejects out-of-range month', () => {
      expect(isValidIsoDate('2024-13-01')).toBe(false);
    });

    it('rejects day zero', () => {
      expect(isValidIsoDate('2024-01-00')).toBe(false);
    });

    it('rejects day out of range', () => {
      expect(isValidIsoDate('2024-01-32')).toBe(false);
    });

    it('rejects wrong separator and empty', () => {
      expect(isValidIsoDate('2024/01/15')).toBe(false);
      expect(isValidIsoDate('')).toBe(false);
    });
  });

  describe('date errors handling', () => {
    it('collects invalid date values and skips those rows', () => {
      const csv = [
        'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
        'tx-1;2024-13-01;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;',
        'tx-2;2024-01-15;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;',
        'tx-3;2024/01/16;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;',
        'tx-4;;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;',
      ].join('\n');
      const { transactions, dateErrors } = parseWithProfile(csv, tradeRepublicProfile);
      expect(transactions).toHaveLength(1);
      expect(dateErrors.map((d) => d.raw)).toEqual(
        expect.arrayContaining(['2024-13-01', '2024/01/16', '(empty)']),
      );
    });

    it('collects raw error lines for date-error rows', () => {
      const header =
        'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate';
      const badRow1 = 'tx-1;2024-13-01;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;';
      const goodRow = 'tx-2;2024-01-15;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;';
      const badRow2 = 'tx-3;2024/01/16;BUY;TRADING;ETF;IE00TEST;1;100;-100;0;0;EUR;';
      const csv = [header, badRow1, goodRow, badRow2].join('\n');
      const { errorLines, headerLine } = parseWithProfile(csv, tradeRepublicProfile);
      expect(headerLine).toBe(header);
      expect(errorLines).toHaveLength(2);
      expect(errorLines).toContain(badRow1);
      expect(errorLines).toContain(badRow2);
      expect(errorLines).not.toContain(goodRow);
    });
  });

  describe('number errors handling', () => {
    it('collects raw error lines for rows with unparseable number cells', () => {
      const header =
        'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate';
      const badRow = 'tx-1;2024-01-15;BUY;TRADING;ETF;IE00TEST;1;100;N/A;0;0;EUR;';
      const goodRow = 'tx-2;2024-02-01;BUY;TRADING;ETF;IE00TEST;1;100;-211;0;0;EUR;';
      const csv = [header, badRow, goodRow].join('\n');
      const { errorLines, numberErrors } = parseWithProfile(csv, tradeRepublicProfile);
      expect(numberErrors.length).toBeGreaterThan(0);
      expect(errorLines).toHaveLength(1);
      expect(errorLines).toContain(badRow);
      expect(errorLines).not.toContain(goodRow);
    });
  });

  it('DD.MM.YYYY German format', () => {
    expect(parseDate('15.01.2024', 'DD.MM.YYYY')).toBe('2024-01-15');
  });

  it('DD/MM/YYYY European slash format', () => {
    expect(parseDate('15/01/2024', 'DD/MM/YYYY')).toBe('2024-01-15');
  });

  it('MM/DD/YYYY US format', () => {
    expect(parseDate('01/15/2024', 'MM/DD/YYYY')).toBe('2024-01-15');
  });

  it('ISO datetime strips time part', () => {
    expect(parseDate('2024-01-15T10:30:00Z', 'YYYY-MM-DD')).toBe('2024-01-15');
  });

  it('returns empty for empty input', () => {
    expect(parseDate('', 'YYYY-MM-DD')).toBe('');
  });

  it('pads single-digit day/month', () => {
    expect(parseDate('5.3.2024', 'DD.MM.YYYY')).toBe('2024-03-05');
  });
});

describe('detectProfile', () => {
  it('detects Trade Republic from real TR header (semicolon)', () => {
    const header =
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate';
    const profile = detectProfile(header);
    expect(profile).not.toBeNull();
    expect(profile!.id).toBe('trade_republic');
  });

  it('detects Trade Republic from comma-delimited header', () => {
    const header =
      'transaction_id,date,type,category,name,symbol,shares,price,amount,fee,tax,currency,fx_rate';
    const profile = detectProfile(header);
    expect(profile).not.toBeNull();
    expect(profile!.id).toBe('trade_republic');
  });

  it('returns null for unknown headers', () => {
    const header = 'Datum;Buchungstext;Betrag;Saldo';
    const profile = detectProfile(header);
    expect(profile).toBeNull();
  });

  it('is case-insensitive for header matching', () => {
    const header =
      'TRANSACTION_ID;DATE;TYPE;CATEGORY;NAME;SYMBOL;SHARES;PRICE;AMOUNT;FEE;TAX;CURRENCY;FX_RATE';
    const profile = detectProfile(header);
    expect(profile).not.toBeNull();
    expect(profile!.id).toBe('trade_republic');
  });

  it('returns null when mandatory detected-profile columns are missing', () => {
    const header = 'transaction_id;date;category;name;symbol;shares;price;fee;tax;currency;fx_rate';
    const profile = detectProfile(header);
    expect(profile).toBeNull();
  });
});

describe('parseWithProfile column matching', () => {
  it('resolves TR columns case-insensitively', () => {
    const csv = [
      'TRANSACTION_ID;DATE;TYPE;CATEGORY;NAME;SYMBOL;SHARES;PRICE;AMOUNT;FEE;TAX;CURRENCY;FX_RATE',
      'tx-up-1;2024-01-15;BUY;TRADING;Test ETF;IE00TEST;1;100;-100;0;0;EUR;',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, tradeRepublicProfile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].id).toBe('tx-up-1');
    expect(transactions[0].type).toBe(TxType.BUY);
    expect(transactions[0].amount).toBeCloseTo(-100);
  });
});

describe('unmapped types handling', () => {
  it('reports unmapped types without dropping rows', () => {
    const { transactions, unmapped } = parseWithProfile(TR_CSV_WITH_UNMAPPED, tradeRepublicProfile);

    expect(transactions).toHaveLength(4);

    expect(unmapped.length).toBeGreaterThanOrEqual(1);

    const stockSplit = unmapped.find((u) => u.type.includes('STOCK_SPLIT'));
    expect(stockSplit).toBeUndefined();

    const rebate = unmapped.find((u) => u.type === 'REBATE');
    expect(rebate).toBeDefined();
    expect(rebate!.count).toBe(1);
  });

  it('STOCK_SPLIT rows are mapped to TxType.SPLIT, not preserved as unknown', () => {
    const { transactions } = parseWithProfile(TR_CSV_WITH_UNMAPPED, tradeRepublicProfile);
    const stockSplits = transactions.filter((t) => t.type === 'SPLIT');
    expect(stockSplits).toHaveLength(2);
    const rawSplits = transactions.filter((t) => t.type === ('STOCK_SPLIT' as TxTypeValue));
    expect(rawSplits).toHaveLength(0);
  });
});

describe('previewSummary', () => {
  it('counts match actual parsed type tallies', () => {
    const parsed = parseWithProfile(TR_CSV_SEMI, tradeRepublicProfile);
    const summary = previewSummary(parsed);

    expect(summary.total).toBe(parsed.transactions.length);

    const actualCounts: Record<string, number> = {};
    for (const tx of parsed.transactions) {
      actualCounts[tx.type] = (actualCounts[tx.type] || 0) + 1;
    }
    expect(summary.byCounts).toEqual(actualCounts);
  });

  it('sample contains at most 10 rows', () => {
    const parsed = parseWithProfile(TR_CSV_SEMI, tradeRepublicProfile);
    const summary = previewSummary(parsed);
    expect(summary.sample.length).toBeLessThanOrEqual(10);
    expect(summary.sample.length).toBe(Math.min(10, parsed.transactions.length));
  });

  it('reports unmapped types in summary', () => {
    const parsed = parseWithProfile(TR_CSV_WITH_UNMAPPED, tradeRepublicProfile);
    const summary = previewSummary(parsed);
    expect(summary.unmapped.length).toBeGreaterThan(0);
  });
});

describe('adding a second bank requires only a profile object', () => {
  const fakeBankProfile: ImportProfile = {
    id: 'fake_bank',
    label: 'Fake Bank DE',
    delimiter: ';',
    decimal: 'comma',
    dateFormat: 'DD.MM.YYYY',
    defaultCurrency: 'EUR',
    columns: {
      id: 'Ref',
      date: 'Datum',
      type: 'Typ',
      name: 'Bezeichnung',
      amount: 'Betrag',
    },
    typeMap: {
      KAUF: TxType.BUY,
      VERKAUF: TxType.SELL,
      DIVIDENDE: TxType.DIVIDEND,
    },
    match: {
      headerIncludes: ['Ref', 'Datum', 'Typ', 'Bezeichnung', 'Betrag'],
    },
  };

  const FAKE_CSV = [
    'Ref;Datum;Typ;Bezeichnung;Betrag',
    'FB-001;15.01.2024;KAUF;iShares Core;-500,00',
    'FB-002;01.03.2024;VERKAUF;iShares Core;250,00',
    'FB-003;15.06.2024;DIVIDENDE;iShares Core;12,50',
    'FB-004;20.06.2024;ZINSEN;Sparkonto;3,75',
  ].join('\n');

  it('parses correctly with a different profile', () => {
    const { transactions, unmapped } = parseWithProfile(FAKE_CSV, fakeBankProfile);

    expect(transactions).toHaveLength(4);
    expect(transactions[0].type).toBe(TxType.BUY);
    expect(transactions[0].date).toBe('2024-01-15');
    expect(transactions[0].amount).toBeCloseTo(-500);
    expect(transactions[0].source).toBe('fake_bank');

    expect(transactions[1].type).toBe(TxType.SELL);
    expect(transactions[2].type).toBe(TxType.DIVIDEND);

    expect(unmapped).toHaveLength(1);
    expect(unmapped[0].type).toBe('ZINSEN');
    expect(transactions[3].type).toBe('ZINSEN');
  });

  it('auto-detects the fake bank profile by header', () => {
    const profiles: ImportProfile[] = [...builtInProfiles, fakeBankProfile];
    const header = 'Ref;Datum;Typ;Bezeichnung;Betrag';
    const detected = detectProfile(header, profiles);
    expect(detected).not.toBeNull();
    expect(detected!.id).toBe('fake_bank');
  });

  it('does not match TR profile for fake bank header', () => {
    const header = 'Ref;Datum;Typ;Bezeichnung;Betrag';
    const detected = detectProfile(header);
    expect(detected).toBeNull();
  });
});

describe('column mapping by numeric index', () => {
  const indexProfile: ImportProfile = {
    id: 'index_test',
    label: 'Index Test',
    delimiter: ',',
    decimal: 'dot',
    dateFormat: 'YYYY-MM-DD',
    defaultCurrency: 'USD',
    columns: {
      date: 0,
      type: 1,
      name: 2,
      amount: 3,
    },
    typeMap: { BUY: TxType.BUY },
  };

  it('resolves columns by numeric index', () => {
    const csv = 'Date,Type,Name,Amount\n2024-06-01,BUY,Test Stock,-100.50\n';
    const { transactions } = parseWithProfile(csv, indexProfile);

    expect(transactions).toHaveLength(1);
    expect(transactions[0].date).toBe('2024-06-01');
    expect(transactions[0].type).toBe(TxType.BUY);
    expect(transactions[0].name).toBe('Test Stock');
    expect(transactions[0].amount).toBeCloseTo(-100.5);
    expect(transactions[0].currency).toBe('USD');
  });
});

describe('edge cases', () => {
  it('skips rows with no date', () => {
    const csv = [
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
      'tx-001;2024-01-15;BUY;TRADING;Test;IE00TEST;1;100;-100;0;0;EUR;',
      'tx-002;;BUY;TRADING;No Date;IE00TEST;1;100;-100;0;0;EUR;',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, tradeRepublicProfile);
    expect(transactions).toHaveLength(1);
  });

  it('handles empty CSV gracefully', () => {
    const { transactions, unmapped } = parseWithProfile('', tradeRepublicProfile);
    expect(transactions).toHaveLength(0);
    expect(unmapped).toHaveLength(0);
  });

  it('handles header-only CSV', () => {
    const csv =
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate\n';
    const { transactions } = parseWithProfile(csv, tradeRepublicProfile);
    expect(transactions).toHaveLength(0);
  });

  it('fills defaultCurrency when column is missing', () => {
    const profile = {
      ...tradeRepublicProfile,
      id: 'test_no_currency',
      columns: { ...tradeRepublicProfile.columns },
    };
    delete profile.columns.currency;

    const csv = [
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;fx_rate',
      'tx-001;2024-01-15;BUY;TRADING;Test;IE00TEST;1;100;-100;0;0;',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, profile);
    expect(transactions[0].currency).toBe('EUR');
  });

  it('handles quoted fields with separator inside', () => {
    const csv = [
      'transaction_id,date,type,category,name,symbol,shares,price,amount,fee,tax,currency,fx_rate',
      'tx-001,2024-01-15,BUY,TRADING,"iShares MSCI World, Acc",IE00B4L5Y983,10,75.50,-755.00,-1.50,0,EUR,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, tradeRepublicProfile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].name).toBe('iShares MSCI World, Acc');
  });
});

describe('TR real deposit/tax/withdrawal type mappings', () => {
  const mkCsv = (type: string) =>
    [
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
      `tx-new;2024-07-01;${type};;Test Row;;0;0;100;0;0;EUR;`,
    ].join('\n');

  it('CUSTOMER_INPAYMENT maps to DEPOSIT (mapped, not unmapped)', () => {
    const { transactions, unmapped } = parseWithProfile(
      mkCsv('CUSTOMER_INPAYMENT'),
      tradeRepublicProfile,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.DEPOSIT);
    expect(unmapped).toHaveLength(0);
  });

  it('stores dividends and interest after the withheld tax', () => {
    const header =
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate';
    const { transactions } = parseWithProfile(
      [
        header,
        'd;2025-06-24;DIVIDEND;;Fund;IE00BGJWWW40;1;0;0,32;0;-0,08;EUR;',
        'i;2025-07-01;INTEREST_PAYMENT;;;;0;0;10,00;0;-2,50;EUR;',
        's;2025-07-02;SELL;TRADING;Fund;IE00BGJWWW40;1;100;100,00;-1;-5,00;EUR;',
      ].join('\n'),
      tradeRepublicProfile,
    );
    expect(transactions.map((t) => [t.amount, t.tax])).toEqual([
      [0.24, -0.08],
      [7.5, -2.5],
      [100, -5],
    ]);
  });

  it('TRANSFER_INBOUND maps to TRANSFER (mapped, not unmapped)', () => {
    const { transactions, unmapped } = parseWithProfile(
      mkCsv('TRANSFER_INBOUND'),
      tradeRepublicProfile,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.TRANSFER);
    expect(unmapped).toHaveLength(0);
  });

  it('TRANSFER_INSTANT_INBOUND maps to TRANSFER (mapped, not unmapped)', () => {
    const { transactions, unmapped } = parseWithProfile(
      mkCsv('TRANSFER_INSTANT_INBOUND'),
      tradeRepublicProfile,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.TRANSFER);
    expect(unmapped).toHaveLength(0);
  });

  it('TAX_OPTIMIZATION maps to TAX (mapped, not unmapped)', () => {
    const csv = [
      'transaction_id;date;type;category;name;symbol;shares;price;amount;fee;tax;currency;fx_rate',
      'tx-tax;2024-07-01;TAX_OPTIMIZATION;;Tax Refund;;0;0;5.00;0;3.44;EUR;',
    ].join('\n');
    const { transactions, unmapped } = parseWithProfile(csv, tradeRepublicProfile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.TAX);
    expect(transactions[0].tax).toBeCloseTo(3.44);
    expect(transactions[0].amount).toBeCloseTo(3.44);
    expect(unmapped).toHaveLength(0);
  });

  it('CUSTOMER_OUTPAYMENT maps to WITHDRAWAL', () => {
    const { transactions, unmapped } = parseWithProfile(
      mkCsv('CUSTOMER_OUTPAYMENT'),
      tradeRepublicProfile,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.WITHDRAWAL);
    expect(unmapped).toHaveLength(0);
  });

  it('TRANSFER_OUTBOUND maps to TRANSFER', () => {
    const { transactions, unmapped } = parseWithProfile(
      mkCsv('TRANSFER_OUTBOUND'),
      tradeRepublicProfile,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.TRANSFER);
    expect(unmapped).toHaveLength(0);
  });
});

describe('csvLine RFC 4180 edge cases (via parseWithProfile)', () => {
  const profile = tradeRepublicProfile;
  const hdr =
    'transaction_id,date,type,category,name,symbol,shares,price,amount,fee,tax,currency,fx_rate';

  it('unescapes a doubled quote inside a quoted field instead of dropping both quotes', () => {
    const csv = `${hdr}\ntx1,2026-01-01,BUY,TRADING,"Say ""Hi"" Fund",IE00B4L5Y983,1,10,-10,0,0,EUR,1`;
    const { transactions } = parseWithProfile(csv, profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].name).toBe('Say "Hi" Fund');
  });

  it('keeps a comma-containing quoted field as one column (does not shift later columns)', () => {
    const csv = `${hdr}\ntx1,2026-01-01,BUY,TRADING,"Fund, with comma",IE00B4L5Y983,1,10,-10,0,0,EUR,1`;
    const { transactions } = parseWithProfile(csv, profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].name).toBe('Fund, with comma');
    expect(transactions[0].isin).toBe('IE00B4L5Y983');
    expect(transactions[0].amount).toBe(-10);
  });

  it('preserves a literal newline embedded in a quoted field as one row, not two', () => {
    const csv = `${hdr}\ntx1,2026-01-01,BUY,TRADING,"Fund\nwith newline",IE00B4L5Y983,1,10,-10,0,0,EUR,1`;
    const { transactions } = parseWithProfile(csv, profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].name).toBe('Fund\nwith newline');
  });
});

describe('parseWithProfile – deterministic IDs', () => {
  it('idColumns IDs stay row-stable even if row order changes', () => {
    const profile: ImportProfile = {
      id: 'order_test',
      label: 'Order Test',
      delimiter: ',',
      decimal: 'dot',
      dateFormat: 'YYYY-MM-DD',
      defaultCurrency: 'EUR',
      columns: {
        date: 'date',
        type: 'type',
        name: 'name',
        amount: 'amount',
      },
      typeMap: { FEE: TxType.FEE },
      idColumns: ['date', 'type', 'amount'],
    };
    const csvAB = [
      'date,type,name,amount',
      '2026-01-01,FEE,Custody A,-2.00',
      '2026-01-01,FEE,Custody B,-2.00',
    ].join('\n');
    const csvBA = [
      'date,type,name,amount',
      '2026-01-01,FEE,Custody B,-2.00',
      '2026-01-01,FEE,Custody A,-2.00',
    ].join('\n');
    const a = parseWithProfile(csvAB, profile).transactions;
    const b = parseWithProfile(csvBA, profile).transactions;
    const idsA = new Map(a.map((t) => [t.name, t.id]));
    const idsB = new Map(b.map((t) => [t.name, t.id]));
    expect(idsA.get('Custody A')).toBe(idsB.get('Custody A'));
    expect(idsA.get('Custody B')).toBe(idsB.get('Custody B'));
    expect(idsA.get('Custody A')).not.toBe(idsA.get('Custody B'));
  });
});

describe('parseWithProfile – N26 deterministic IDs', () => {
  const N26_CSV = [
    'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR),Original Amount,Original Currency,Exchange Rate',
    '2024-01-01,2024-01-01,,,Interest,,Instant Savings,0.75,,,',
    '2024-01-01,2024-01-01,,,Tax,,Instant Savings,-0.19,,,',
    '2024-01-01,2024-01-01,,,Tax,,Instant Savings,-0.01,,,',
    '2024-02-01,2024-02-01,,,Interest,,Instant Savings,0.75,,,',
    '2024-02-01,2024-02-01,,,Tax,,Instant Savings,-0.19,,,',
    '2024-02-01,2024-02-01,,,Tax,,Instant Savings,-0.01,,,',
  ].join('\n');

  it('generates unique IDs for all N26 rows (no collisions)', () => {
    const { transactions } = parseWithProfile(N26_CSV, n26Profile);
    expect(transactions).toHaveLength(2);
    expect(new Set(transactions.map((t) => t.id)).size).toBe(2);
  });

  it('generates deterministic IDs (same CSV → same IDs)', () => {
    const r1 = parseWithProfile(N26_CSV, n26Profile);
    const r2 = parseWithProfile(N26_CSV, n26Profile);
    expect(r1.transactions.map((t) => t.id)).toEqual(r2.transactions.map((t) => t.id));
  });

  it('idColumns are resolved case-insensitively before merge', () => {
    const csv = [
      'booking date,value date,partner name,partner iban,type,payment reference,account name,amount (eur),original amount,original currency,exchange rate',
      '2024-01-01,2024-01-01,,,Interest,,Instant Savings,0.75,,,',
      '2024-01-01,2024-01-01,,,Tax,,Instant Savings,-0.20,,,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, n26Profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].id).toMatch(/^n26\|2024-01-01\|Interest\|0.75#[a-f0-9]{8}~d$/);
    expect(transactions[0].type).toBe(TxType.INTEREST);
    expect(transactions[0].amount).toBeCloseTo(0.55);
    expect(transactions[0].tax).toBeCloseTo(-0.2);
  });

  it('skipUnmapped excludes non-mapped types', () => {
    const csvWithDeposit =
      N26_CSV + '\n2024-03-01,2024-03-01,,,Credit Transfer,,Instant Savings,100.00,,,';
    const { transactions } = parseWithProfile(csvWithDeposit, n26Profile);
    expect(transactions).toHaveLength(2);
    expect(transactions.every((t) => t.type === 'INTEREST')).toBe(true);
  });

  it('keeps the unreadable-number warning on a merged row', () => {
    const header = 'Booking Date,Account Name,Type,Payment Reference,Amount (EUR)';
    for (const bad of [
      '2024-01-20,Savings,Interest,x,abc',
      '2024-01-20,Savings,Tax,x,abc',
      '2024-02-02,Savings,Tax,x,abc',
    ]) {
      const csv = [header, '2024-01-01,Savings,Interest,x,5.00', bad].join('\n');
      const { transactions, numberErrorRows } = parseWithProfile(csv, n26Profile);
      // Interest on another date is its own row; tax joins the interest it belongs to.
      expect(transactions).toHaveLength(bad.includes('Interest') ? 2 : 1);
      expect(numberErrorRows?.has(transactions.at(-1)!)).toBe(true);
    }
  });

  it('keeps each interest date as its own row, so a fuller file only adds rows', () => {
    const header = 'Booking Date,Account Name,Type,Payment Reference,Amount (EUR)';
    const first = ['2026-10-01,Savings,Interest,x,20.00', '2026-10-01,Savings,Tax,x,-5.28'];
    const later = ['2026-10-31,Savings,Interest,x,18.00', '2026-10-31,Savings,Tax,x,-4.75'];
    const parse = (rows: string[]) =>
      parseWithProfile([header, ...rows].join('\n'), n26Profile).transactions;
    const full = parse([...first, ...later]);
    expect(full.map((t) => t.amount.toFixed(2))).toEqual(['14.72', '13.25']);
    for (const part of [first, later]) {
      const statuses = classifyPreviewRows(parse(part), full).map((r) => r.status);
      expect(statuses.sort()).toEqual(['duplicate', 'new']);
    }
  });

  it('works out which rows an earlier monthly total holds, or asks', () => {
    const header = 'Booking Date,Account Name,Type,Payment Reference,Amount (EUR)';
    const parse = (...rows: [string, number][]) =>
      parseWithProfile(
        [header, ...rows.map(([d, a]) => `2026-10-${d},Savings,Interest,x,${a}`)].join('\n'),
        n26Profile,
      ).transactions;
    const full = parse(['05', 10], ['12', 5], ['20', 3]);
    const legacy = [{ ...full[0], id: full[0].id.replace('~d', ''), amount: 15 }];
    expect(classifyPreviewRows(legacy, full).map((r) => r.status)).toEqual([
      'duplicate',
      'duplicate',
      'new',
    ]);
    const later = classifyPreviewRows(legacy, parse(['12', 5], ['20', 3]));
    expect(later.map((r) => r.maybeStored)).toEqual([true, true]);
  });

  it('does not add rows for a month already stored as one total', () => {
    const header = 'Booking Date,Account Name,Type,Payment Reference,Amount (EUR)';
    const full = parseWithProfile(
      [header, '2026-10-01,Savings,Interest,x,20.00', '2026-10-31,Savings,Interest,x,18.00'].join(
        '\n',
      ),
      n26Profile,
    ).transactions;
    const stored = [{ ...full[0], id: full[0].id.replace('~d', ''), amount: 38 }];
    expect(classifyPreviewRows(stored, full).map((r) => r.status)).toEqual([
      'duplicate',
      'duplicate',
    ]);
  });

  it('mergeTaxIntoInterest folds tax into interest with correct amounts', () => {
    const { transactions } = parseWithProfile(N26_CSV, n26Profile);
    const jan = transactions.find((t) => t.date === '2024-01-01')!;
    expect(jan.type).toBe(TxType.INTEREST);
    expect(jan.amount).toBeCloseTo(0.55);
    expect(jan.tax).toBeCloseTo(-0.2);
  });

  it('mergeTaxIntoInterest joins tax booked later in the month to its interest', () => {
    const csv = [
      'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR),Original Amount,Original Currency,Exchange Rate',
      '2026-01-01,2026-01-01,,,Interest,,Instant Savings,5.00,,,',
      '2026-01-14,2026-01-14,,,Tax,,Instant Savings,-1.00,,,',
      '2026-01-14,2026-01-14,,,Tax,,Instant Savings,0.50,,,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, n26Profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.INTEREST);
    expect(transactions[0].amount).toBeCloseTo(4.5);
    expect(transactions[0].tax).toBeCloseTo(-0.5);
  });

  it('merges TAX into previous-month INTEREST when posted one month later', () => {
    const csv = [
      'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR),Original Amount,Original Currency,Exchange Rate',
      '2026-01-01,2026-01-01,,,Interest,,Instant Savings,5.00,,,',
      '2026-02-14,2026-02-14,,,Tax,,Instant Savings,-1.00,,,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, n26Profile);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe(TxType.INTEREST);
    expect(transactions[0].date).toBe('2026-01-01');
    expect(transactions[0].amount).toBeCloseTo(4);
    expect(transactions[0].tax).toBeCloseTo(-1);
  });

  it('joins tax booked just before its own month of interest to that interest', () => {
    const csv = [
      'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR),Original Amount,Original Currency,Exchange Rate',
      '2025-12-31,2025-12-31,,,Interest,,Instant Savings,5.00,,,',
      '2026-01-30,2026-01-30,,,Tax,,Instant Savings,-1.00,,,',
      '2026-01-31,2026-01-31,,,Interest,,Instant Savings,6.00,,,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, n26Profile);
    expect(transactions.map((t) => t.amount)).toEqual([5, 5]);
  });

  it('keeps TAX standalone when no INTEREST exists within ±1 month', () => {
    const csv = [
      'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR),Original Amount,Original Currency,Exchange Rate',
      '2026-01-01,2026-01-01,,,Interest,,Instant Savings,5.00,,,',
      '2026-03-14,2026-03-14,,,Tax,,Instant Savings,-1.00,,,',
    ].join('\n');
    const { transactions } = parseWithProfile(csv, n26Profile);
    expect(transactions).toHaveLength(2);
    expect(transactions.some((t) => t.type === TxType.INTEREST && t.date === '2026-01-01')).toBe(
      true,
    );
    expect(transactions.some((t) => t.type === TxType.TAX && t.date === '2026-03-14')).toBe(true);
  });
});

describe('missingColumns', () => {
  const header =
    'date,type,amount,shares,price,fee,tax,symbol,transaction_id,currency,fx_rate,category,name';
  const tradeRepublic = builtInProfiles.find((p) => p.id === 'trade_republic')!;

  it('accepts the required headers in any order and case', () => {
    expect(
      missingColumns(header.toUpperCase().split(',').reverse().join(','), tradeRepublic),
    ).toEqual([]);
  });

  it('names a renamed column', () => {
    expect(missingColumns(header.replace('shares', 'quantity'), tradeRepublic)).toEqual(['shares']);
  });
});
