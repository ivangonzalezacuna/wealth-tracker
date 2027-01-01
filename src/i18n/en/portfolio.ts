import { num, plural } from '../plural';

export const portfolio = {
  subnavLabel: 'Portfolio views',
  holdingsTab: 'Holdings',
  contributionsTab: 'Contributions',
  dividendsTab: 'Dividends',
  noDataTitle: 'No transaction data imported',
  noDataBody:
    'Import your transaction export CSV to see exact purchase costs, shares, and dividends.',
  importCsv: 'Import CSV',
  totalReturnCard: 'How total return adds up',
  allocation: 'Allocation',
  allocationView: 'Allocation view',
  marketVsTarget: 'Market value vs target',
  costVsTarget: 'Cost vs target',
  purchaseCost: 'Purchase cost',
  costChartLabel: 'Purchase cost allocation chart',
  holding: 'Holding',
  shares: 'Shares',
  avgPrice: 'Avg price',
  realizedGain: 'Realized gain',
  unrealizedGain: 'Unrealized gain',
  unrealizedGainPositions: 'Unrealized gain (positions)',
  divNet: 'Div (net)',
  marketValue: 'Market value',
  totalReturn: 'Total return',
  costTip: 'What you paid for the shares you still own, from your imported transactions.',
  realizedTip: 'Profit or loss from shares you already sold, after fees.',
  realizedAria: (amount: string) => `Realized gain ${amount || 'none'}`,
  marketValueTip: 'Current market value from the latest snapshot holding breakdown.',
  addValueTitle:
    'Add this holding value to its account in your next snapshot to populate this field.',
  unrealizedColumnTip:
    'Market value minus purchase cost. Positive means the position is in profit.',
  noValuationTitle: 'No saved position valuation in the latest snapshot.',
  accountCount: (count: number, month: string) => `${count} accounts as of ${month}`,
  closedAccount: (name: string) => `${name} (closed)`,
  multipleAccounts: 'Multiple accounts',
  unavailableAccount: 'Unavailable account',
  showHoldings: 'Show holdings',
  all: 'All',
  held: 'Held',
  closed: 'Closed',
  typeFilterLabel: 'Filter holdings by type. Metrics and totals remain portfolio-wide.',
  allTypes: 'All types',
  accountFilterLabel: 'Filter holdings by account. Metrics and totals remain portfolio-wide.',
  allAccounts: 'All accounts',
  noMatchSearch: (query: string) => `No holdings match “${query}”.`,
  noMatchFilters: 'No holdings match these filters.',
  searchPlaceholder: 'Search ISIN or name',
  searchLabel: 'Search holdings by ISIN or name',
  noValuesNote:
    'To see market value and gain per holding, add holding values in your next monthly snapshot.',
  detail: {
    active: 'Active',
    inactive: 'Inactive',
    accumulating: 'Accumulating',
    distributing: 'Distributing',
    name: 'Name',
    position: 'Position',
    valuationOnlyTitle: 'No transaction data; only saved valuations are available.',
    valuationOnly: 'Valuation only',
    allocation: 'Allocation',
    type: 'Type',
    accountValues: (month: string) => `Account values · ${month}`,
    accountValuesNote: 'Values only; purchase cost and gains remain portfolio-wide.',
    selected: (name: string) => `${name} (selected)`,
    accountClosed: 'closed',
    subtotal: 'Recorded subtotal',
  },
  valuedOnly: 'valued holdings only',
  fromBalance: 'from account balance, may include cash',
  unrealizedTipHoldings:
    'Current value of your holdings minus their purchase cost. It only becomes real when you sell.',
  unrealizedTipBalance:
    'Account value minus purchase cost. May include cash. It only becomes real when you sell.',
  hiddenNote: (month: string | null, names: string) =>
    `Unrealized gain and total return are hidden. No purchase recorded up to ${month ?? 'now'} for: ${names}. Add the buy under Log data, or remove the value from the snapshot.`,
  balanceNote:
    'The latest snapshot has no holding values and the balance is more than twice your recorded purchases. The gain may include cash or buys that were never recorded.',
  positionValueNote: (month: string | null) =>
    `Position market value from latest snapshot holding breakdown (${month ?? 'none yet'}).`,
  accountValueNote: (month: string | null) =>
    `Market value from latest account snapshot (${month ?? 'none yet'}).`,
  snapshotOf: (month: string) => `${month} snapshot`,
  noPrimaryAccount: 'no primary investment account flagged',
  addSnapshot: 'add a snapshot',
  costKpiTip:
    'What you paid for the shares you still own, also called cost basis. Sold shares are not included.',
  stillOwned: 'shares still owned',
  totalReturnTip:
    'Unrealized gain + realized gain + dividends after tax withheld − other taxes − account fees. Savings interest is not included; see Dividends.',
  totalReturnLongTip:
    'Unrealized gain + realized gain + dividends after tax withheld − other taxes − account fees. Savings interest is not included. An amount over the whole history, not a yearly return.',
  inclIncome: 'incl. income and costs',
  feeDrag: 'Annual fee drag',
  feeDragTip:
    'What your funds charge per year (TER, for example 0,20%). Already reflected in their price. Holdings without a TER are left out.',
  feeDragEmptyTip:
    'What your funds charge per year (TER, for example 0,20%). Add TER values to your holdings in Settings to see it.',
  feeDragSub: (pct: string, partial: boolean) =>
    `${pct}/yr · in fund prices${partial ? ' (partial)' : ''}`,
  addTer: 'add TER in Settings',
  accountValueRow: 'Account value (snapshot)',
  notInHoldings: 'Not in recorded holdings',
  notInHoldingsTip:
    'Account total minus recorded holding values. This may be cash, pending settlement, rounding or missing holding values; it is not confirmed cash.',
  dividendsGross: 'Dividends (gross)',
  feesAndTaxes: 'Fees and taxes',
  feesAndTaxesTip:
    'Tax on trades, dividends and separate tax entries, plus account fees. Trading fees are already in purchase cost and realized gain. A tax refund adds to your return, so this can be positive. Tax refunds on cash interest count with interest.',
  noOpenPositions: 'No open positions with a purchase cost yet.',
  amount: 'Amount',
  share: 'Share',
  showInHoldings: 'show it in Holdings',
};

export const drift = {
  status: { ok: 'On target', moderate: 'Moderate drift', high: 'High drift' },
  intervalSuffix: { weekly: '/wk', biweekly: '/2wk', monthly: '/mo', quarterly: '/qtr' } as Record<
    string,
    string
  >,
  sourceMarket: (month: string) =>
    `Actual from market values (snapshot: ${month}). Legacy = inactive positions still held.`,
  sourcePartial:
    'Actual from purchase cost (partial holding snapshot coverage). Legacy = inactive positions still held.',
  sourceCost:
    'Actual from cost basis (no holding values in latest snapshot). Legacy = inactive positions still held.',
  leftOut: (names: string) => `Not counted, no holding values in this snapshot: ${names}.`,
  scaled: (sum: string) => `Your targets add up to ${sum}%, so each one is scaled to make 100%.`,
  costMode:
    'Allocation is based on purchase cost, not current market value. Enter holding values in your next snapshot for market-based drift.',
  oneYear: '1 year',
  months: (n: number) => `${num(n)} ${plural(n, 'month', 'months')}`,
  shortHorizon: (months: number) => (months === 12 ? '1 yr' : `${months} mo`),
  legacyScope: 'Projection covers active-target holdings only; legacy positions are unchanged.',
  state: {
    overweight: 'Overweight',
    'on-target': 'On target',
    underweight: 'Underweight',
  } as Record<string, string>,
  usual: (amount: string) => `usual ${amount}`,
  zeroRows: (n: number, zero: string) =>
    `${num(n)} ${plural(n, 'holding gets', 'holdings get')} ${zero} this period`,
  disclaimer: (period: string, budget: string) =>
    `What-if for new contributions only: routing the suggested amounts for ${period} with a ${budget}/mo budget. It assumes no selling and no market movement, so actual results will vary. It is not buy or sell advice.`,
  stayAbove: 'Some holdings stay above target after 12 months at this',
  stayAboveLastWord: 'budget.',
  sellTip:
    'A partial sell could rebalance faster. Account for taxes and trading fees before acting; this is not buy or sell advice.',
  rebalance: 'Rebalance with contributions',
  suggestedHigh: 'Suggested · high drift',
  notNeeded: 'Drift is moderate or low',
  over: 'Over',
  timeline: 'Rebalance timeline',
  monthsAfterPicker: 'months',
  cadence: 'Contribution cadence',
  maxDriftLabel: 'Max drift',
  after: (n: number) => `after ${num(n)} ${plural(n, 'month', 'months')}`,
  budget: (amount: string) => `${amount}/mo budget`,
  planLabel: 'Contribution rebalance plan',
  suggested: 'Suggested',
  afterColumn: (horizon: string) => `After ${horizon}`,
  estimateNote: 'Estimate for new contributions only: no selling, no market moves.',
  setContribution:
    'Set your contribution amount and cadence in Settings to see the rebalance plan.',
  tip: (source: string, threshold: string) =>
    `${source} Drift = actual minus target share, in percentage points. Your alert threshold is ±${threshold}, set in Settings. Hover or tap a bar for target, actual and the euro gap; click it to open the holding.`,
  max: (pct: string) => `max ${pct}`,
  legendMarket: 'Bar = share of market value, tick = target',
  legendCost: 'Bar = share of purchase cost, tick = target',
  chartLabel: (status: string, pct: string) =>
    `Allocation drift per holding: ${status}, max ${pct}`,
  target: 'Target',
  legacyTarget: 'Legacy (0%)',
  actual: 'Actual',
  atCost: '(cost)',
  drift: 'Drift',
  aboveTarget: 'Above target',
  belowTarget: 'Below target',
  legacy: 'legacy',
  of: (actual: string, target: string) => `${actual} of ${target}`,
};

export const contributions = {
  includesAfter: (month: string) => `includes purchases after ${month}`,
  costTip: 'What you paid for the shares you still own, also called cost basis.',
  latestMonth: 'Latest month',
  purchasesIn: (month: string) => `purchases in ${month}`,
  monthlyPlan: 'Monthly plan',
  perMonth: (amount: string) => `${amount} / month`,
  fromSettings: 'from Settings',
  perMonthFromSettings: (amount: string) => `${amount}/mo (from Settings → Contributions)`,
  noBudget: 'no monthly budget configured',
  extra: (amount: string) => `${amount} extra`,
  none: 'no contributions',
  account: 'Account',
  cumulative: 'Cumulative contributions:',
  forecastLabel: 'Cumulative contributions forecast chart',
  projectedHeading: 'Projected monthly contributions (Settings → Accounts):',
  footnote:
    'Shows cash moved into investments & pensions. Returns are reflected in the Net Worth forecast.',
  actual: 'Actual',
  projected: 'Projected',
  total: 'Total',
  drillHint: {
    month: "see this month's purchases",
    quarter: "see this quarter's purchases",
    year: "see this year's purchases",
  },
  purchases: 'Purchases',
  groupBy: 'Group purchases by',
  barChartLabel: 'Purchases bar chart',
};

export const dividends = {
  emptyNoIncomeTitle: 'No dividend or interest income recorded yet',
  emptyNoIncomeBody:
    'Income appears after importing transactions that include dividend or interest rows.',
  emptyNoDataBody: 'Import your broker CSV to unlock dividend and interest tracking.',
  netReceived: 'Net income received',
  allTime: 'all time',
  dividendsNet: 'Dividends, net',
  dividendsNetTip:
    'Gross dividends minus withholding tax on imported dividend rows. A cashflow signal, not tax reporting.',
  grossAndTax: (gross: string, tax: string, refunded: boolean) =>
    `${gross} gross · ${tax} ${refunded ? 'tax refunded' : 'tax'}`,
  interestNet: 'Interest, net',
  interestNetTip: 'Interest on cash savings after imported withholding and refunds.',
  grossThenTax: (gross: string, tax: string, refunded: boolean) =>
    `${gross} gross · ${refunded ? 'tax refunded' : 'tax'} ${tax}`,
  noYearly: 'No yearly income data available yet.',
  salesLoss: 'Sales loss',
  salesGain: 'Sales gain',
  dividends: 'Dividends',
  savings: 'Savings',
  taxWithheld: 'Tax withheld',
  annualLabel: 'Annual income summary',
  year: 'Year',
  yearTip:
    'Tax withheld is the dividend and savings tax imported during the year, a refund shows as a negative amount. A personal tracking signal, not tax filing guidance.',
  netIncome: 'Net income',
  netIncomeTip:
    'Net dividends + net savings interest for the year. Sales gains and losses, shown next to the year, are not counted. A personal tracking total, not a tax calculation.',
  net: 'Net',
  dividend: 'Dividend',
  interest: 'Interest',
  sourceDate: 'Source / date',
  grossShort: (amount: string) => `gross ${amount}`,
  taxShort: (amount: string) => `tax ${amount}`,
  type: 'Type',
  gross: 'Gross',
  tax: 'Tax',
  taxAria: (amount: string) => `Tax ${amount}`,
  noPayments:
    'No dividend or interest payments recorded yet. Import transactions with those rows to populate this table.',
  payments: 'Payments',
  paymentType: 'Payment type',
  all: 'All',
  interestFilter: 'Interest',
  historyLabel: 'Payment history',
  disclaimer:
    'Tax figures come from imported transactions. For personal tracking only, not tax filing guidance.',
  byYear: 'By year',
  byYearLabel: 'Net income by year',
};

export const returns = {
  months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
  partialAria: (count: number) => `${count} of 12 months`,
  soFar: 'so far',
  monthsShort: (count: number) => `${count} mo`,
  year: 'Year',
  noData: 'No data',
  return: 'Return',
  marketGain: 'Market gain',
  marketGainTip:
    'Change in investment value that is not explained by money put in or taken out: price moves, dividends and interest.',
  netAdded: 'Net added',
  netAddedTip:
    'Money put in minus money taken out during the year: purchases, sales and dividends, or deposits and withdrawals.',
  partialNote: (count: number) => `${count} of 12 months, not a full year.`,
  unlocks: (count: number) => `Heatmap unlocks after 24 recorded months. You have ${count}.`,
  addMore: 'Add more monthly investment snapshots to see the return heatmap.',
};
