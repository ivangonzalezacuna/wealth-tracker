import { num, plural } from '../plural';

const strategies = {
  fixed: 'Fixed €',
  'four-pct': 'Inflation-linked €',
  pct: '% of balance',
};

export const networth = {
  emptyTitle: 'Log your first month',
  emptyBody: 'One snapshot of your balances starts the net worth history. About 2 minutes a month.',
  addFirst: 'Add first snapshot',
  restore: 'Restore a backup',
  addSnapshot: '+ Add snapshot',
  byAccount: 'Net worth by account',
  overTimeChart: 'Net worth over time chart',
  accounts: 'Accounts',
  optimistic: 'Optimistic',
  pessimistic: 'Pessimistic',
  onTheMonth: 'on the month',
  years: (n: number) => `${n} yr`,
  months: (n: number) => `${n} mo`,
  early: (duration: string) => `${duration} early`,
  late: (duration: string) => `${duration} late`,
  eta: (month: string, duration: string) => `ETA ${month} · in ${duration}`,
  noEta: 'No ETA',
  reached: 'Reached',
  milestones: 'Milestones',
  goal: 'Goal',
  numberedGoal: (n: number) => `Goal ${n}`,
  goals: 'Goals',
  cashOnly: 'Cash and savings only',
  goalReached: (target: string, met: string, now: string) =>
    `${target} goal${met ? ` · first met ${met}` : ' · already met when added'} · now ${now}`,
  onTrack: (month: string) => `On track for ${month}`,
  etaBoth: (duration: string, month: string) => `(ETA ${duration}, ${month})`,
  behind: 'Behind schedule',
  behindDetail: (duration: string, month: string, target: string, past: boolean) =>
    `(ETA ${duration}, ${month}; target ${past ? 'was ' : ''}${target})`,
  etaText: (duration: string, month: string) => `ETA ${duration} (${month})`,
  unreachable:
    'Target not reachable within the 100-year forecast horizon. Consider increasing contributions or return rate.',
  unableToEstimate: 'Unable to estimate (set contributions or return rate)',
  complete: 'complete',
  progress: (now: string, target: string, remaining: string) =>
    `${now} of ${target} · ${remaining} to go`,
  assumePlanned: (monthly: string) =>
    `Estimates assume your planned ${monthly} a month and expected returns.`,
  assumeNone: 'Estimates assume your expected returns and no monthly contributions.',
  ignoreInflation: 'Dates ignore inflation.',
  lockedNotCounted: (amount: string) =>
    `Locked accounts (${amount}) are not counted until their unlock year.`,
  netWorth: 'Net worth',
  versus: (change: string, month: string) => `${change} vs ${month}`,
  unlocks: (years: string) => `unlocks ${years}`,
  ofTotal: (pct: string) => `${pct} of total`,
  liquid: 'Liquid',
  liquidTip:
    'Accounts not marked as locked in Settings → Accounts. Investments can still take time to sell and their value can change, so this is not the same as cash ready to spend.',
  locked: 'Locked',
  lockedTip:
    'Accounts marked as locked in Settings → Accounts, such as pensions. Goals start counting them after their configured unlock year.',
  lockedUntil: (year: string) => `Locked to ${year}`,
  breakdownTitle: (month: string) =>
    `Account breakdown: ${month} (add more snapshots to see growth over time)`,
  overTime: 'Net worth over time',
  inCurrency: (currency: string) => `in ${currency}`,
  change12: (change: string) => `${change} in 12 mo`,
  detailTitle: (month: string) => `Accounts · ${month} snapshot`,
  detailTip:
    'Change in each balance since the same month a year earlier. It includes money you added or took out, so it is not your investment return.',
  monthSpan: (from: string, to: string) => `${from} to ${to}`,
  gapNote: (count: number, names: string) =>
    `${num(count)} ${plural(count, 'month has', 'months have')} no snapshot${names}, so the line skips ${plural(count, 'it', 'them')}. Add ${plural(count, 'it', 'them')} in Log data, under Snapshots.`,
  value: 'Value',
  total: 'Total net worth',
  openSnapshot: 'open this snapshot',
  closedThisMonth: (names: string) => `Closed this month: ${names}`,
  atZeroNamed: (names: string) => `${names} at 0 €`,
  atZeroCount: (count: number) => `${count} accounts at 0 €`,
};

export const planning = {
  title: 'Projection',
  tabsLabel: 'Projections',
  forecast: 'Forecast',
  retirement: 'Retirement',
  inflation: 'Inflation adjustment',
  inflationLabel: 'Annual inflation rate for real-return projection',
  perYear: '%/yr',
  perMonth: '€/mo',
  pointsPerYear: 'pp/yr',
  amountPerMonth: (amount: string) => `${amount}/mo`,
  inflationShown: 'Inflation-adjusted projection shown as dashed line on charts.',
  inflationHint: 'Set above 0 to overlay an inflation-adjusted projection on all charts.',
  appliesTo: 'Applies to Forecast and Retirement withdrawals.',
  groupSummary: (horizon: string) => `Grouped forecast summary (current → ${horizon})`,
  group: 'Group',
  now: 'Now',
  projected: 'Projected',
  configure: 'Configure return rates or contributions in Settings → Accounts to see a forecast.',
  closedPaused: 'closed, contributions paused',
  fromHoldings: (amount: string, interval: string) => `${amount} ${interval} (from Holdings)`,
  noneConfigured: 'no contributions configured',
  none: 'no contributions',
  extra: (amount: string) => `${amount} extra`,
  yearlyReturn: (pct: string) => `${pct}%/yr`,
  account: 'Account',
  scenarioDelta: (pp: string, amount: string) => `${pp} pp/yr, ${amount}/mo`,
  by: (amount: string, month: string) => `${amount} by ${month}`,
  todaysEuros: (amount: string) => `${amount} in today's euros`,
  compare: 'Compare scenarios',
  whatIf: 'What-if',
  whatIfTip:
    "Editable what-if assumptions, not probabilities or guaranteed best/worst cases. The return change is added to every account's yearly return (percentage points). The monthly contribution change is applied to your main investment account.",
  returnChange: 'Return change',
  monthlyChange: 'Monthly change',
  returnChangeLabel: (name: string) => `${name} return change, percentage points per year`,
  contribChangeLabel: (name: string) => `${name} monthly contribution change, euros`,
  forecastChartLabel: 'Net worth forecast chart',
  caveat: 'Illustration only: fixed yearly returns, before taxes, fees and FX.',
  howItWorks: 'How this forecast works',
  perAccount: 'Per account (Settings → Accounts)',
  return: 'Return',
  contributions: 'Contributions',
  limits: [
    'Each account grows at one fixed yearly return. Real markets can end far below this line, so try a lower return too.',
    'Contributions are added as often as you set them, counted by month.',
    'Trading costs and taxes are not included.',
  ],
  goalTarget: (name: string, amount: string) => `${name}: target ${amount}`,
  goalBy: (name: string, amount: string, month: string) => `${name}: ${amount} by ${month}`,
  retirementStarts: 'Retirement starts',
  actual: 'Actual',
  today: 'Today',
  baseline: 'Baseline (nominal)',
  real: (rate: number) => `Real (${rate}% inflation)`,
  duration: (years: number, months: number) =>
    years === 0 ? `${months}m` : months === 0 ? `${years}y` : `${years}y ${months}m`,
};

export const retirement = {
  strategies,
  balance: 'Portfolio balance',
  worthToday: (amount: string) => `worth ${amount} today`,
  depleted: 'Depleted',
  startingBalance: (amount: string) => `Starting balance ${amount}`,
  monthlyWithdrawal: 'Monthly withdrawal',
  lastsTip:
    'When the projected liquid balance reaches zero. "40+ years" means it does not run out within the 40-year model, which is not a guarantee that it never will.',
  runsOut: (month: string) => `Runs out ${month}`,
  afterRetiringIn: (years: number, months: number, month: string) =>
    `${years}y ${months}m after retiring in ${month}`,
  afterRetiring: (years: number, months: number) => `${years}y ${months}m after retiring`,
  moreUnlocks: (month: string) => `More money unlocks in ${month}, after this gap.`,
  lasts: 'Lasts 40+ years',
  retiredSinceMonth: (month: string) => `retired since ${month}`,
  afterRetiringMonth: (month: string) => `after retiring in ${month}`,
  pctCaptionRetired: 'next 12 months; shrinks as balance falls',
  pctCaption: 'first year; shrinks as balance falls',
  rises: (rate: number) => `rises ${rate}% each year`,
  setInflation: 'set inflation above to index it',
  sameAmount: 'same amount every month',
  lockedTip:
    'Money still locked at retirement (e.g. pensions) joins the withdrawal simulation in January of its unlock year, grown at its own return and without further contributions.',
  lockedUntil: (amount: string, year: string) => `${amount} locked until ${year}`,
  lockedExcluded: 'Break-even and the suggestion leave locked money out.',
  availableToday: (month: string) => `available today (${month})`,
  availableIn: (month: string) => `available in ${month}`,
  rate: 'Withdrawal rate',
  status: 'Status',
  working: 'Still working',
  retired: 'Already retired',
  plannedReached: (month: string) =>
    `Your planned start, ${month}, has been reached. If you have retired, switch to Already retired. If not, choose a later start.`,
  next: 'Next withdrawal',
  first: 'First withdrawal',
  breakEven: 'Break-even',
  breakEvenTip:
    'Model estimate of the monthly amount where projected growth exactly offsets withdrawals. Above it the balance declines; below it, the balance grows. For an inflation-linked withdrawal it is the starting amount that growth can also raise every year. It is not a safe-spending limit, and results are very sensitive near this threshold.',
  none: 'None',
  belowInflation: 'return does not beat inflation',
  more: 'you withdraw more',
  less: 'you withdraw less',
  retiredSince: 'Retired since',
  start: 'Start',
  startDate: 'Retirement start date',
  strategy: 'Strategy',
  strategyTip:
    'Fixed €: the same amount every month. Inflation-linked €: a starting amount raised each year by the inflation rate (the classic “4% rule”). % of balance: a fixed share of whatever is left, so income falls with the balance but never runs out.',
  resetPlan: "Reset to your plan's rate",
  resetSuggested: 'Reset to suggested (4% of balance)',
  returnLabel: 'Return',
  returnAria: 'Expected annual return in retirement (%/yr)',
  resetReturn: 'Reset to the value-weighted return of your accounts',
  useValue: (value: string) => `Use ${value}`,
  amountTip: 'Suggested: 4% a year of the money available at your start month, divided by 12.',
  rateTip: 'Suggested: 4% of the balance a year, a common rule of thumb.',
  rateTipRetired: 'Suggested: your “Still working” rate, or 4% if you set none.',
  returnTip:
    'Suggested: the expected returns of your accounts, averaged by their latest balances. Locked accounts count too. 4% if none is set.',
  nearBreakEven: 'Close to break-even: small changes here make a big difference over 40 years.',
  chartLabel: 'Retirement drawdown chart',
  noMoney: 'No money is available yet to withdraw from.',
  laterDate:
    'Set a retirement date that is after your latest snapshot to project the starting balance.',
  enterAmount: 'Enter a withdrawal amount to see the retirement withdrawal projection.',
  preTax: 'Pre-tax amounts with a fixed yearly return.',
  preTaxReal: (rate: number) =>
    `Pre-tax amounts with a fixed yearly return. Tap the chart to see what an amount is worth today (${rate}% inflation).`,
  limitsTitle: 'Model limitations',
  limitPreTax:
    'Withdrawals are pre-tax, so spendable income will be lower depending on your tax situation.',
  limitSequence:
    'One fixed return every year: no sequence-of-returns risk. A market fall early in retirement would deplete the balance faster than shown.',
  limitRetired:
    'The monthly withdrawal is what you take out now. Update it when your spending changes.',
  limitLocked:
    'Locked accounts join in January of their unlock year; without an unlock year they never join. The return defaults to the value-weighted average of your configured account returns.',
};

export const property = {
  uses: {
    Home: 'Home',
    'Inherited property': 'Inherited property',
    'Under construction': 'Under construction',
    'Rented property': 'Rented property',
    Other: 'Other',
  },
  owned: (pct: string) => `${pct}% owned`,
  shareValue: 'Value of your share',
  mortgage: 'Your remaining mortgage',
  notKnown: 'Not known yet',
  equity: 'Your equity',
  notCalculated: 'Not calculated yet',
  exceeds: 'Your debt exceeds the value of your share.',
  whole: (value: string, date: string) => `Whole property: ${value} · Estimated ${date}`,
  mortgageAsOf: (date: string) => `Mortgage as of ${date}`,
  payoff: (month: string) => `Estimated payoff: ${month} if rate and payment stay the same.`,
  noPayoff: 'No payoff estimate. Check the rate and monthly payment.',
  overview: 'Property overview',
  overviewCount: (count: number) => `Property overview (${count})`,
  missing: 'Mortgage details missing',
  equityAmount: (amount: string) => `${amount} equity`,
  informational:
    "Informational only. Equity is your share's value minus your mortgage, before selling costs and taxes. Financial totals are unchanged.",
  unchanged: 'Financial accounts and calculations are unchanged.',
  unreadable:
    'The property register cannot be read. Restore a valid backup before editing properties.',
  invalid:
    'The property register is invalid or uses an unsupported version. Update the app or restore a valid backup.',
};

export const goalError = {
  duplicate: (name: string) => `Duplicate goal name "${name}". Goal names must be unique.`,
  milestone: (n: number, message: string) => `Milestone ${n}: ${message}`,
  positive: (n: number) => `Milestone ${n}: amount must be a positive number.`,
  belowTarget: (n: number, target: string) =>
    `Milestone ${n}: amount must be less than the goal target (${target}).`,
  duplicateAmount: (n: number) =>
    `Milestone ${n}: duplicate amount. Each milestone must have a unique amount.`,
  dateWithoutGoalDate: (n: number) =>
    `Milestone ${n}: cannot have a date when the goal has no target date.`,
  dateTooLate: (n: number, date: string) =>
    `Milestone ${n}: date must not be later than the goal target date (${date}).`,
};
