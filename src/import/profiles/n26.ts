import { TxType } from '../../types';
import type { ImportProfile } from '../../types';

/** Import profile for N26 CSV exports (savings export so far). */
export const n26Profile: ImportProfile = {
  id: 'n26',
  label: 'N26',
  description: 'Savings interest and tax',
  delimiter: 'auto',
  decimal: 'dot',
  dateFormat: 'YYYY-MM-DD',
  defaultCurrency: 'EUR',
  columns: {
    date: 'Booking Date',
    type: 'Type',
    name: 'Payment Reference',
    amount: 'Amount (EUR)',
  },
  typeMap: {
    INTEREST: TxType.INTEREST,
    TAX: TxType.TAX,
  },
  skipUnmapped: true,
  mergeTaxIntoInterest: true,
  idColumns: ['Booking Date', 'Type', 'Amount (EUR)'],
  requiredColumns: ['Booking Date', 'Type', 'Amount (EUR)'],
  match: {
    headerIncludes: ['Booking Date', 'Account Name', 'Amount (EUR)'],
  },
};
