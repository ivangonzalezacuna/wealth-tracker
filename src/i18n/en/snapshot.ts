import { num, plural } from '../plural';

export const accountTypes = {
  investment: 'Investment',
  savings: 'Savings',
  pension: 'Pension',
  avd: 'AVD (Altersvorsorgedepot)',
  cash: 'Cash',
};

export const snapshot = {
  selectMonth: 'Please select a month.',
  futureMonth: 'Cannot log a future month.',
  saving: 'Saving...',
  savingNext: (month: string) => `Saving ${month} next.`,
  saved: (month: string) => `Snapshot for ${month} saved.`,
  mappingNext: 'Saving the import mapping next.',
  mappingBlocked:
    'Resolve any pending sync conflict, sign in, and wait for the current sync/save before saving the mapping.',
  deletingNext: (month: string) => `Deleting ${month} next.`,
  deleteTitle: (month: string) => `Delete snapshot for ${month}?`,
  keptFirst: 'A restore point is saved first.',
  cannotUndo: 'This cannot be undone.',
  removing: 'Removing...',
  deleteFailed: 'Delete failed: ',
  deleted: (month: string) => `Snapshot for ${month} deleted.`,
  deletingManyNext: 'Deleting your snapshots next.',
  andMore: (count: number) => `and ${num(count)} more`,
  deleteManyTitle: (count: number) =>
    `Delete ${num(count)} ${plural(count, 'snapshot', 'snapshots')}?`,
  deletedMany: (count: number) =>
    `${num(count)} ${plural(count, 'snapshot', 'snapshots')} deleted.`,
};

export const txActions = {
  addingNext: 'Adding a transaction next.',
  updatingNext: 'Saving the transaction next.',
  added: 'Transaction added.',
  notFound: 'Transaction not found.',
  updated: 'Transaction updated.',
  deletingNext: 'Deleting the transaction next.',
  deleteTitle: {
    BUY: 'Delete buy?',
    SELL: 'Delete sale?',
    DIVIDEND: 'Delete dividend?',
    INTEREST: 'Delete interest?',
    FEE: 'Delete fee?',
    TAX: 'Delete tax?',
    DEPOSIT: 'Delete deposit?',
    WITHDRAWAL: 'Delete withdrawal?',
    TRANSFER: 'Delete transfer?',
    SPLIT: 'Delete split?',
  },
  notDeleted: (problem: string) => `Not deleted. ${problem}`,
  deleting: 'Deleting...',
  deleted: 'Transaction deleted.',
  deletingManyNext: 'Deleting your transactions next.',
  nothingDeleted: (problem: string) => `Nothing deleted. ${problem}`,
  deleteManyTitle: (count: number) =>
    `Delete ${num(count)} ${plural(count, 'transaction', 'transactions')}?`,
  deletedMany: (count: number) =>
    `${num(count)} ${plural(count, 'transaction', 'transactions')} deleted.`,
};

export const editor = {
  addTitle: 'Add snapshot',
  editTitle: 'Edit snapshot',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  previousMissing: 'Previous month, a month is missing this way',
  nextMissing: 'Next month, a month is missing this way',
  monthMissing: 'Month, no snapshot yet',
  month: 'Month',
  summaryLabel: 'Summary of this snapshot',
  notesOptional: 'Notes (optional)',
  notesPlaceholder: 'e.g. catch-up done, got raise...',
  backToEdit: 'Back to edit',
  review: 'Review',
  alsoIn: (accounts: string) => `Also recorded in: ${accounts}`,
  holdingCount: (count: number) => `${num(count)} ${plural(count, 'holding', 'holdings')}`,
  closedNonzero:
    'Closed for this month · balance and holding values must be zero. Clear or move any retained nonzero values explicitly.',
  closedSavedZero: (month: string) => `Closed ${month} · saved as 0`,
  fixToSeeTotal: (count: number) =>
    `Fix ${count} ${plural(count, 'field', 'fields')} to see the total`,
  netWorth: 'Net worth',
  convertedInReview: 'Converted to EUR in Review.',
  versus: (delta: string, month: string) => `${delta} vs ${month}`,
  reviewed: (filled: number, total: number) => `${filled} of ${total} reviewed`,
  copiedToCheck: (count: number) => `${count} copied ${plural(count, 'value', 'values')} to check`,
  savedUntil: (month: string, current: string, nextShort: string) =>
    `${month} is saved. ${current} can be added from 1 ${nextShort}.`,
  balancesAsOf: (day: string) => `Month-end balances as of ${day}.`,
  replacesNote: ' This month is already saved, saving replaces it.',
  saveOrClose: 'Save or close this month before choosing another.',
  monthChanged:
    'Month changed. Draft converted to explicit EUR using the previous month’s rates. Check balances or switch back to native currency after the new month’s rates load.',
  completedMonth: 'Choose a completed month.',
  fxUnavailable:
    'FX unavailable. Clear foreign values to enter explicitly converted EUR amounts, or retry Review / change month to fetch rates.',
  pickHolding: 'Pick a holding from the list or enter a full ISIN.',
  mappingUnavailable: 'Mapping persistence is unavailable. Use manual entry.',
  accountCurrency: 'Account currency',
  entryCurrency: 'Entry currency',
  currencyTip:
    'Account currency uses each account’s native currency. Stored values are EUR. Switching converts the draft only when FX rates are available.',
  noAccounts: 'No accounts configured yet. You can still save the month and note.',
  totalValue: 'total value',
  other: 'Other',
  notOpened: 'Not opened yet',
  closedAccounts: 'Closed accounts',
  holdingValueLabel: (context: string) => `${context} holding value`,
  value: 'Value',
  removeHoldingIsin: (isin: string) => `Remove holding ${isin}`,
  removeHolding: 'Remove holding',
  removeOther: 'Remove other holding',
  otherHoldings: 'Other holdings',
  addHolding: 'Add holding',
  searchHolding: 'Search name or enter ISIN',
  snapshotOnly: 'Snapshot only · blank omits; 0 records zero. Record transfers in Notes.',
  allocated: 'Allocated',
  cashOrOther: 'Cash or other',
  otherIsin: (account: string) => `${account}Other holding ISIN`,
  otherValue: (account: string) => `${account}Other holding value`,
  saving: 'Saving…',
  saveCancelled: 'Snapshot was not saved because connecting was cancelled. Your draft is kept.',
  saveNotDone:
    'Snapshot was not saved. Your draft is kept. Check the notification, wait for any sync to finish and retry.',
  saveError: (reason: string) => `Snapshot was not saved. Your draft is kept. ${reason}`,
  retrySaving: 'Retry saving.',
  saveSnapshot: 'Save snapshot',
  monthRequired: 'Required – use YYYY-MM format.',
  finiteBalance: 'Enter an explicit finite balance (0 is allowed).',
  closedBalance:
    'This account is closed in this month. Clear or move the nonzero balance explicitly.',
  closedHoldings:
    'This account is closed in this month. Clear or move nonzero holding values explicitly.',
  invalidHoldings:
    'Holding values must be finite non-negative numbers; use valid, unique ISINs (no duplicates).',
  overshoot: (account: string, allocated: string, total: string) =>
    `${account}: holding values (${allocated}) cannot exceed the account total (${total}). Reduce holding values or increase the account total.`,
  preparing: 'Preparing review…',
  prepareFailed: 'Unable to prepare review. Retry.',
  holdingName: (isin: string) => `Holding ${isin}`,
  retained: 'Retained · not verified by this statement',
  previously: (before: string) => `Previously ${before} → `,
  added: 'Added · ',
  importedEur: 'Imported EUR',
  editedAfterImport: 'Edited after import',
  reviewTitle: (month: string) => `Review snapshot: ${month}`,
  outlier: (label: string, value: string, higher: boolean, previous: string, month: string) =>
    `${label}: ${value} is over 10 times ${higher ? 'higher' : 'lower'} than ${previous} in ${month}. Check for a typo.`,
  copiedUnchanged: (month: string) =>
    `Copied from ${month}. Values are unchanged; check before saving.`,
  stillCopied: (month: string, names: string) => `Still copied from ${month}: ${names}.`,
  staleHoldings: (accounts: string) =>
    `${accounts}: the account total changed but its holding values did not. Update them, or the gain will be off.`,
  missingValues: (count: number) =>
    `${count} holding fields have no value and will be omitted, not recorded as zero. Back to edit to complete missing valuations.`,
  notes: 'Notes:',
  reviewFailed: 'Review failed. Your draft is kept. Retry.',
  closedMustBeZero: (account: string) =>
    `${account} is closed in this month; its balance must be zero.`,
  closedInStatement: (account: string) =>
    `${account} is closed in the statement month. Undo the import and choose an eligible account.`,
  account: 'Account',
  belowZero: 'Below zero. Check the sign.',
  mixedCurrencies: 'Mixed currencies',
  comparedInEur: 'Compared in EUR on Review',
  fetchingRates: 'Fetching rates…',
  fxDisabled: 'FX: integration disabled.',
  fxFailed: 'FX rate fetch failed.',
  fxFailedHint: 'Please enter values already converted to EUR before saving to ensure accuracy.',
  fxReady: 'FX: month-end rates ready.',
  monthEndRates: (day: string) => `Month-end rates · ${day}`,
};

export const fields = {
  missing: 'Missing',
  missingText: 'No current value entered. Blank holding values are omitted, not zero.',
  check: 'Check value',
  checkText: 'Enter a valid finite number before saving.',
  updated: 'Updated',
  updatedText:
    'Filled from a statement or edited after import. This field remains in EUR. Check the import details in Review.',
  new: 'New',
  newText: 'No value for this field in the starting snapshot.',
  copied: 'Copied',
  copiedText: (month: string) =>
    `Unchanged from the ${month} snapshot; check this month's valuation.`,
  unchanged: 'Unchanged',
  unchangedText: (month: string) =>
    month ? `Unchanged from the ${month} snapshot.` : 'Unchanged from the saved snapshot.',
  modified: 'Modified',
  modifiedText: (month: string) =>
    month
      ? `Different from the ${month} snapshot (value or currency).`
      : 'Different from the saved snapshot (value or currency).',
};

export const review = {
  new: 'new',
  noChange: 'no change',
  holdingCount: (count: number) => `${count} ${plural(count, 'holding', 'holdings')}`,
  cashOrOther: 'Cash or other',
  versus: (month: string) => `vs ${month}`,
  netWorthAfter: 'Net worth after saving',
  replaces: (month: string) => `Replaces saved ${month}`,
  closedAccounts: (count: number) => `Closed accounts · ${count}`,
  savedAsZero: 'saved as 0',
};

export const statement = {
  parsers: { 'trade-republic:valuation': 'Trade Republic valuation' } as Record<string, string>,
  importPdf: 'Import PDF',
  fileLabel: 'Statement PDF',
  cancelImport: 'Cancel import',
  undoImport: 'Undo import',
  changeMapping: 'Change mapping',
  intro: 'Local PDF import · Supported statement reports · Review before saving.',
  selectDocumentMonth: 'Select document month',
  whereBalances: 'Where should these balances go?',
  remembered:
    'Remembered in Settings → Integrations, including backups and sync. Only account mapping preferences are saved, not this snapshot or document.',
  saveAndFill: 'Save mapping and fill draft',
  filled: (investment: boolean, count: number) =>
    investment
      ? `${count} holding values filled automatically.`
      : `${count} account balances filled automatically.`,
  incomplete:
    'Incomplete statement: account balances were kept, not verified. Complete them manually.',
  balancesKept: 'Account balances kept; complete them manually.',
  balancesFilled: 'Mapped balances filled.',
  nothingSaved: 'Nothing saved; continue with Review.',
  needsRepair: 'Mapping needs repair.',
  notFilled: 'The draft could not be filled.',
  noValues: 'No values filled. Check the mapping or use manual entry.',
  cancelled: 'Import cancelled. Existing form values are unchanged.',
  reading: 'Reading PDF locally...',
  securities: (value: string) => `securities ${value}`,
  cash: (value: string) => `cash ${value}`,
  unverified: 'unverified',
  positionsRecognized: (count: number) => `${count} holding positions recognized.`,
  balancesRecognized: (count: number) => `${count} account balances recognized.`,
  manualAvailable: 'No values filled. Manual entry remains available.',
  unreadable: 'Unknown or unreadable statement.',
  invalidMapping: 'Invalid mapping.',
  mappingSavedNotFilled: (reason: string) =>
    `Mapping saved, but draft could not be filled: ${reason}`,
  mappingNotSaved: (reason: string) => `Mapping was not saved: ${reason}`,
  retryInSettings: 'retry in Settings',
  accountUnavailable: 'The mapped account is no longer available.',
  fieldUnavailable: 'The mapped field is unavailable.',
  balancesRetained:
    'Account balances were retained, not verified by this statement. Check or complete them manually.',
  holdingsRetained:
    'Other holding values were retained, not verified by this statement. Check the breakdown against your records.',
  importedValue: (date: string) =>
    `Imported EUR value as of ${date}. This field remains explicitly EUR.`,
  undone: (kept: number) =>
    `Import undone.${kept ? ` ${kept} later edited or removed fields were kept.` : ''} Nothing saved.`,
  summary: (destination: string, total: number, added: number, retained: number) =>
    `${destination} · ${total} imported fields (${added} added, ${total - added} replaced) · ${retained} retained fields (not verified by this statement).`,
  slotAccount: (slot: string) => `${slot} account`,
  chooseAccount: 'Choose account',
  securitiesAccount: 'Securities account',
  chooseInvestment: 'Choose investment account',
  balanceMapping: 'Balance mapping',
  combined: 'Combined: securities + cash',
  split: 'Separate securities and cash accounts',
  positionsOnly: 'Holding positions only',
  cashAccount: 'Cash account',
  chooseCash: 'Choose cash account',
  securitiesAndCash: (account: string) => `${account}: securities + cash`,
  securitiesOnly: (account: string) => `${account}: securities only`,
  cashOnly: (account: string) => `${account}: cash only`,
};

export const statementError = {
  needDate: 'A verified valuation date is required.',
  monthEndOnly: 'Only month-end statement valuations can be imported.',
  completedMonth: 'Choose a completed snapshot month.',
  monthMismatch:
    'Statement date does not match the snapshot month. Select the document month explicitly.',
  selectInvestment: 'Select an investment account for holding values.',
  securitiesClosed: 'The securities account is closed in the statement month.',
  noCombined: 'A verified combined total is unavailable. Choose positions only.',
  selectCash: 'Select a separate cash or savings account.',
  noTotals: 'Verified securities and cash totals are unavailable. Choose positions only.',
  needsInvestmentMapping: 'This report requires an investment mapping.',
  noSlotBalance: (slot: string) => `A verified ${slot} balance is unavailable. No values filled.`,
  invalidPreferences:
    'Statement import preferences are invalid or use an unsupported version. Reset this mapping in Settings.',
  setUpMapping: 'Set up the statement account mapping.',
  distinctAccount: (slot: string) => `Choose a distinct eligible account for ${slot}.`,
  notInvestment:
    'The saved securities account is no longer an investment account. Update the mapping.',
  securitiesClosedUpdate:
    'The securities account is closed in the statement month. Update the mapping.',
  separateCash: 'Choose a separate cash or savings account for the cash balance.',
  unreadablePreferences:
    'Statement import preferences could not be read. Reset or replace the mapping in Settings.',
  choosePdf: 'Choose a PDF file.',
  tooLarge: 'PDF exceeds the 10 MiB limit.',
  timedOut: 'PDF import cancelled or timed out. Retry or enter values manually.',
  notPdf: 'This file does not have a valid PDF signature.',
  tooManyPages: 'PDF exceeds the 20-page limit.',
  tooMuchText: 'PDF text exceeds the processing limit.',
  noText: 'No readable text found. Scanned PDFs require manual entry; OCR is not supported.',
  password: 'Password-protected PDFs are not supported. Use manual entry.',
  cannotRead: 'Unable to read PDF. Use manual entry.',
  noParser: 'Unsupported statement type. No parser is registered.',
  ambiguous: 'Ambiguous statement: multiple parsers recognize this report.',
  unsupported: 'Unsupported statement. No registered parser recognizes this report.',
  inconsistent: 'The parser returned an inconsistent statement type or currency.',
  invalidValue: 'The parser returned an invalid statement value.',
  noAllocations: 'Account-balance reports cannot include holding allocations.',
  invalidAmount: 'Invalid statement amount.',
  amountTooLarge: 'Statement amount is too large.',
  invalidDate: 'Invalid statement valuation date.',
  germanOnly:
    'Unsupported statement. Only verified German Trade Republic valuations are supported; English labels are not verified yet.',
  noColumns: 'The statement market-value columns could not be identified.',
  missingDate: 'Missing or inconsistent statement valuation date.',
  pageNumbers: 'Missing or ambiguous statement page numbers.',
  duplicatePage: 'Invalid or duplicate statement page.',
  pageCounts: 'Inconsistent statement page counts.',
  incompletePages: 'Incomplete statement: some pages are missing. Account totals are not proposed.',
  columnsOnPage: (page: number) => `Unrecognized position columns on page ${page}.`,
  isinOnPage: (page: number) => `Missing or invalid position ISIN on page ${page}.`,
  duplicateIsin: 'Duplicate position ISIN. Resolve duplicate rows manually; values were not added.',
  noPositions: 'No supported holding positions found. Enter this statement manually.',
  positionCount:
    'Position count is missing or does not match. Missing positions remain unknown; account totals are not proposed.',
  conflictingTotals: 'Conflicting statement totals. No values were applied.',
  cashMismatch: 'Cash detail does not match the statement summary.',
  holdingsMismatch: 'Holding market values do not reconcile to the securities subtotal.',
  totalMismatch: 'Securities plus cash do not reconcile to the statement total.',
  unverifiedTotals: 'Some account totals could not be verified. Only positions are proposed.',
};

export const validation = {
  positionKey: 'Holding valuations require a valid account ID and ISIN.',
  legacy: (date: string) =>
    `${date}: legacy holding valuations are no longer supported. Use an account-linked backup exported after migration in the previous release.`,
  invalidKey: (date: string, key: string) => `${date}: invalid holding valuation key "${key}".`,
  unknownAccount: (date: string, account: string) =>
    `${date}: Holding valuation refers to an unknown investment account "${account}".`,
  negative: (date: string, account: string, isin: string) =>
    `${date}: Holding values must be finite and non-negative (${account}, ${isin}).`,
  closed: (date: string, account: string) =>
    `${date}: ${account} is closed; its holding values must be zero.`,
  exceeds: (date: string, account: string) =>
    `${date}: Holding values for ${account} exceed or lack its recorded account balance.`,
  finiteBalance: 'Every entered balance must be a finite number.',
  fxUnavailable: (currency: string) =>
    `FX unavailable for ${currency}. Retry Review or choose explicit EUR entry and enter converted values.`,
  tooLarge: 'Converted amount is too large.',
  fxFetchFailed: 'FX rate fetch failed. Retry Review or choose explicit EUR entry.',
};
