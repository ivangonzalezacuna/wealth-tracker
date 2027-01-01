export const TxType = {
  BUY: 'BUY',
  SELL: 'SELL',
  DIVIDEND: 'DIVIDEND',
  INTEREST: 'INTEREST',
  FEE: 'FEE',
  TAX: 'TAX',
  DEPOSIT: 'DEPOSIT',
  WITHDRAWAL: 'WITHDRAWAL',
  TRANSFER: 'TRANSFER',
  SPLIT: 'SPLIT',
} as const;

export type TxTypeValue = (typeof TxType)[keyof typeof TxType];

export interface Transaction {
  rowId?: bigint;
  id: string;
  date: string;
  source: string;
  category?: string;
  type: TxTypeValue;
  name: string;
  isin: string;
  shares: number;
  price: number;
  amount: number;
  fee: number;
  tax: number;
  currency: string;
  fxRate: number;
  note?: string;
}

interface AccountClosedPeriod {
  closedFromMonth: string;
  reopenedFromMonth?: string;
}

export interface Account {
  id?: string;
  key?: string;
  label: string;
  moneyType?: string;
  institution?: string;
  country?: string;
  group?: string;
  color?: string;
  isPrimaryInvestment?: boolean;
  order?: number;
  annualReturnPct?: number;
  contribAmount?: number;
  contribInterval?: ContribInterval;
  locked?: boolean; // not accessible until retirement
  lockedUntil?: string;
  extraContrib?: number;
  currency?: string;
  closedPeriods?: AccountClosedPeriod[];
}

export type ContribInterval = 'weekly' | 'biweekly' | 'monthly' | 'quarterly';

export type HoldingKind = 'fund' | 'etc' | 'stock' | 'crypto' | 'bond' | 'derivative' | 'other';

interface HoldingBase {
  isin: string; // ISIN, broker ID or ticker
  name: string;
  shortName: string;
  color: string;
  active: boolean;
  targetPct?: number;
  foldInto: string;
  order: number;
  notes?: string;
}

export type HoldingDetails =
  | { kind: 'fund'; ter?: number; acc: boolean; assetClass: string; region?: string }
  | { kind: 'etc'; ter?: number; underlying: string; backing?: string }
  | { kind: 'stock'; region?: string }
  | { kind: 'crypto' }
  | { kind: 'bond'; issuer: string; coupon: number; maturity: string; region?: string }
  | { kind: 'derivative'; product: string; underlying: string; direction: string; expiry?: string }
  | { kind: 'other'; assetClass: string; region?: string };

export type Holding = HoldingBase & HoldingDetails;

export interface Snapshot {
  date: string;
  notes?: string;
  [accountKey: string]: number | string | undefined;
}

export interface Settings {
  /** Informational only, never used in account calculations. */
  property_register?: string;
  snapshot_import_mappings?: string;
  costBasisMethod?: 'avgco' | 'fifo' | 'lifo' | 'hifo';
  contribution_interval?: ContribInterval;
  calibration_interval?: ContribInterval;
  monthly_contrib_budget?: string;
  goals?: string;
  alerts?: string;
  retired_account_ids?: string;
  /** Only '0' disables. */
  fx_integration_enabled?: string;
  [key: string]: string | null | undefined;
}

export interface GoalMilestone {
  label?: string;
  targetAmount: string;
  targetDate?: string;
}

export interface NamedGoal {
  label: string;
  targetNetWorth: string;
  targetDate: string;
  milestones?: GoalMilestone[];
  /** Month of the latest snapshot when the goal was added; older months never reach it. */
  since?: string;
  /** Absent: every account counts. */
  counts?: 'cash';
}

export interface FxRateRecord {
  base: string;
  target: string;
  date: string;
  rate: number;
  effectiveDate: string;
  fetchedAt: string;
}

export interface FxTelemetry {
  lastFetchAt: string;
  lastRequestUrl: string;
  lastErrorAt: string;
  lastError: string;
  fetchCount: number;
  cacheHitCount: number;
  prefetchAttemptCount: number;
  prefetchSuccessCount: number;
  prefetchFailureCount: number;
  normalizeAttemptCount: number;
  normalizeSuccessCount: number;
  normalizeFailureCount: number;
}

export interface FxTelemetryMonthly {
  month: string;
  fetchCount: number;
  cacheHitCount: number;
  errorCount: number;
}

export interface AlertSettings {
  driftThresholdPct?: number;
}

interface ImportProfileColumns {
  id?: string | number;
  date: string | number;
  type: string | number;
  category?: string | number;
  name?: string | number;
  isin?: string | number;
  shares?: string | number;
  price?: string | number;
  amount: string | number;
  fee?: string | number;
  tax?: string | number;
  currency?: string | number;
  fxRate?: string | number;
  [key: string]: string | number | undefined;
}

interface ImportProfileMatch {
  headerIncludes: string[];
}

export type DecimalMode = 'auto' | 'comma' | 'dot';
type DateFormat = 'YYYY-MM-DD' | 'DD.MM.YYYY' | 'DD/MM/YYYY' | 'MM/DD/YYYY';

export interface ImportProfile {
  id: string;
  label: string;
  description?: string;
  delimiter?: string;
  decimal: DecimalMode;
  dateFormat: DateFormat;
  defaultCurrency: string;
  columns: ImportProfileColumns;
  typeMap: Record<string, string>;
  match?: ImportProfileMatch;
  requiredColumns?: string[];
  skipUnmapped?: boolean;
  idColumns?: string[];
  taxNotInAmount?: boolean; // DIVIDEND and INTEREST amounts are before tax
  mergeTaxIntoInterest?: boolean;
}

export interface CostBasisResult {
  shares: number;
  costBasis: number;
  realizedPnL: number;
  totalFees: number;
  buys: number;
  exited: boolean;
}

export interface EtfPosition {
  isin: string;
  shortName: string;
  name: string;
  color: string;
  acc: boolean;
  active: boolean;
  shares: number;
  cost: number;
  divNet: number;
  taxPaid: number;
  buys: number;
  realizedPnL: number;
  totalFees: number;
  exited: boolean;
  marketValue?: number | null;
  unrealizedPnL?: number | null;
}

export interface DivHistEntry {
  date: string;
  isin: string;
  shortName: string;
  color: string;
  gross: number;
  tax: number;
  net: number;
}

export interface IntHistEntry {
  date: string;
  gross: number;
  tax: number;
  net: number;
  amount: number;
}

export interface PortfolioData {
  etfs: Record<string, EtfPosition>;
  divHist: DivHistEntry[];
  intHist: IntHistEntry[];
  monthly: Record<string, number>;
  monthlyBy: Record<string, Record<string, number>>;
  months: string[];
  totalInv: number;
  totalDivNet: number;
  totalTax: number;
  totalFees: number;
  /** Trade fees are already in cost and realized gain. */
  standaloneFees: number;
  totalInterest: number;
  totalIntGross: number;
  totalIntTax: number;
  /** Positive when paid; not in realized gain. */
  otherTax: number;
  realizedPnL: number;
  interestBySource: Record<string, number>;
  taxBySource: Record<string, number>;
}

export interface UnmappedType {
  type: string;
  count: number;
  example?: string;
}

interface DateErrorRow {
  raw: string;
  count: number;
}

interface NumberErrorRow {
  field: string;
  raw: string;
  count: number;
}

export interface ParseResult {
  transactions: Transaction[];
  unmapped: UnmappedType[];
  dateErrors: DateErrorRow[];
  numberErrors: NumberErrorRow[];
  errorLines: string[];
  headerLine: string;
  numberErrorRows?: ReadonlySet<Transaction>;
}

export interface PreviewSummary {
  total: number;
  byCounts: Record<string, number>;
  sample: Transaction[];
  unmapped: UnmappedType[];
  dateErrors: DateErrorRow[];
  numberErrors: NumberErrorRow[];
  errorLines: string[];
  headerLine: string;
}
