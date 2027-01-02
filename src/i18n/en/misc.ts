import { plural } from '../plural';

export const misc = {
  accountFallback: 'Account',
  accountError: (account: string, error: string) => `${account}: ${error}`,
  invalidAccountMonth: (month: string) => `Invalid account month "${month}".`,
  closedPeriodsList: 'Closed periods must be a list.',
  invalidClosedPeriod: 'Invalid closed period.',
  closureMonth: 'Closure requires a valid YYYY-MM month.',
  reopeningMonth: 'Reopening must be a valid month after closure.',
  periodsOrdered: 'Closed periods must be ordered, separated and non-overlapping.',
  zeroBeforeClosing: (account: string, month: string) =>
    `${account}: save an explicit zero balance for ${month} before closing.`,
  invalidSnapshotMonth: (month: string) => `Invalid snapshot month "${month}".`,
  balanceInClosed: (account: string, month: string) =>
    `${account}: ${month} has a nonzero or invalid balance in a closed period.`,
  holdingInClosed: (account: string, month: string, isin: string) =>
    `${account}: ${month} still has a nonzero holding valuation (${isin}).`,
  closedPlanned: (account: string) =>
    `${account}: closed accounts cannot receive planned contributions or be primary.`,
  emptyId: (account: string) => `"${account}" has an empty ID.`,
  invalidId: (account: string, id: string) =>
    `"${account}" has invalid ID "${id}". Use lowercase letters, numbers, and underscores (max 30).`,
  reservedId: (account: string, id: string) =>
    `"${account}" has invalid ID "${id}". Prefix "etf_" is reserved for snapshot holding values.`,
  duplicateId: (id: string) => `Duplicate account ID "${id}". Account IDs must be unique.`,
  invalidName: (name: string) =>
    `"${name}" is not a valid account name. Names must contain at least one letter or digit.`,
  duplicateName: (name: string) =>
    `Duplicate account name "${name}". Account names must be unique.`,
  onePrimary: 'Only one account can be the primary investment account.',
  primaryNotInvestment: (account: string) =>
    `"${account}" is marked primary investment but its type is not "investment".`,
  returnTooLow: (account: string) => `"${account}": annual return cannot be below −100%.`,
  invalidIsin: (isin: string) => `"${isin}" is not a valid ISIN or ticker.`,
  duplicateIsin: (isin: string) => `Duplicate ISIN "${isin}". Another holding already uses it.`,
  invalidShortName: (name: string, hint: string) => `Short name "${name}" is not valid. ${hint}.`,
  brokenHolding: (isin: string) =>
    `The holding "${isin}" is stored with invalid data. Restore a backup.`,
  oldValuation: 'Unsupported holding valuation format. Update the app before using this data.',
  unknownCsv: 'Unsupported CSV format: no known profile matches the header.',
  newerToOpen: 'This database needs a newer app version. Update before opening it.',
  newerToImport: 'This database needs a newer app version. Update before importing it.',
  newerBackup: 'This backup needs a newer app version. Update before restoring it.',
  newerOnDrive: 'The data in Drive needs a newer app version. Update before syncing.',
  openElsewhere: 'Wealth Tracker is open in another tab or window.',
  keptChanging: 'The database kept changing while saving. Try again.',
  duplicateSnapshots: (month: string) =>
    `This backup has two snapshots for ${month}. Remove one from the file and try again.`,
  legacyValuations:
    'Legacy holding valuations are no longer supported. Restore an account-linked backup exported after migration in the previous release.',
  cacheNotSaved: 'Local cache could not be saved. Retry updating local data.',
  connectFirst: 'Connect to Google first: select the sync status at the top of the page.',
  notJson: 'That file is not valid JSON.',
  notBackup: 'That file is not a recognized Wealth Tracker backup.',
  cannotRestore: (problem: string) => `This backup cannot be restored. ${problem}`,
  googleLoadFailed: 'Failed to load Google Identity Services',
  driveList: (detail: string) => `Drive list error: ${detail}`,
  driveListShape: (detail: string) => `Drive list response missing files array: ${detail}`,
  driveDownload: (detail: string) => `Drive download error: ${detail}`,
  driveUpload: (detail: string) => `Drive upload error: ${detail}`,
  driveCreate: (detail: string) => `Drive create error: ${detail}`,
  driveConflict: 'Drive changed elsewhere and this device also has local changes.',
  driveGone: 'The Google Drive copy disappeared before it could be downloaded.',
  exportFailedForSync: 'The local database could not be exported for sync.',
  driveUnavailable: 'The Google Drive copy is no longer available. Choose another recovery action.',
  syncBusy: 'A sync or save is in progress. Try again.',
  syncIncomplete: 'Sync did not complete. Try again.',
  networkError: (detail: string) => `Network error: ${detail}`,
  networkUnavailable: 'Network unavailable',
  fxHttp: (status: number, pair: string, date: string) =>
    `Frankfurter returned HTTP ${status} for ${pair} on ${date}`,
  fxNotJson: 'Frankfurter response was not valid JSON',
  fxShape: 'Unexpected Frankfurter response shape',
  fxRate: (currency: string) =>
    `Frankfurter response has invalid rate for target currency "${currency}"`,
  deleteUnconfirmed:
    'Could not reach Google Drive to confirm the delete. It may still have gone through.',
  confirm: {
    resetTitle: 'Data was deleted on another device',
    resetBody:
      'This device has changes that were never synced. Deleting removes them too. Keeping uploads this device\u2019s data to Google Drive again.',
    resetDelete: 'Delete here too',
    resetSureBody: 'This removes the changes that never synced from this device.',
    resetKeep: 'Keep this device\u2019s data',
    overwriteTitle: 'Overwrite the Drive copy?',
    replaceTitle: 'Replace data on this device?',
    overwriteResetBody: (date: string) =>
      `The Google Drive copy from ${date} will be discarded. This device's data takes its place.`,
    overwriteBody: (date: string) =>
      `This device's data replaces the Google Drive copy from ${date}, which is saved as a restore point first.`,
    replaceBodySince: (since: string, date: string) =>
      `The Google Drive copy from ${date} replaces your changes made here since ${since}. This device's data is saved as a restore point first.`,
    replaceBody: (date: string) =>
      `The Google Drive copy from ${date} replaces the unsynced changes on this device. They are saved as a restore point first.`,
    noBackup: 'No backup exported while resolving this conflict.',
    overwrite: 'Overwrite Drive',
    replace: 'Replace device data',
    back: 'Back',
  },
  attention: {
    overHigh: (status: string, drift: string, limit: string) =>
      `${status}: max allocation drift is ${drift}, over ${limit} (high threshold)`,
    over: (status: string, drift: string, limit: string) =>
      `${status}: max allocation drift is ${drift}, over ${limit} (threshold)`,
    backupDue: 'Backup due',
    noBackup: 'No backup',
    backupOld: 'Last backup is over 30 days old',
    noBackupYet: 'No backup yet',
    notLogged: (months: string, count: number) =>
      `${months} ${plural(count, 'snapshot', 'snapshots')} not logged yet`,
    needsAttention: (name: string, text: string) => `${name}, needs attention: ${text}`,
    goToBackup: 'Go to backup',
  },
  driftSummary: (threshold: string) => `Drift alert · ${threshold} pp`,
  storageFull: (pct: number, used: string, total: string) =>
    `Storage is ${pct}% full (${used} MB of ${total} MB). Export a backup to avoid data loss.`,
  storageDismiss: 'Dismiss storage warning',
  forecastEmpty:
    'Configure return rates or contributions in Settings \u2192 Accounts to see a forecast.',
  exportFailed: (error: string) => `Export failed: ${error}`,
  orLater: (min: string) => `Use ${min} or later.`,
  orEarlier: (max: string) => `Use ${max} or earlier.`,
  monthPlaceholder: 'YYYY-MM',
  pickYear: 'Pick a year',
  rowActions: 'Row actions',
  review: 'Review',
  remove: 'Remove',
  propertyDialog: {
    addTitle: 'Add property',
    editTitle: 'Edit property',
    valueTab: 'Value',
    mortgageTab: 'Mortgage',
    name: 'Name',
    namePlaceholder: 'e.g. Our apartment',
    type: 'Property type',
    estimate: 'Whole-property estimate',
    estimateTip:
      'Enter the value of the whole property, even if you only own part. If building, count only the land and work already completed, not the finished-house value.',
    estimatePlaceholder: 'e.g. 420000',
    ownership: 'Your ownership',
    ownershipTip:
      'Enter 100 if you own all of it, 50 for half, or your agreed ownership share. Your mortgage debt share can be different.',
    estimateDate: 'Date of this estimate',
    situation: 'Your mortgage situation',
    unknown: "I'm not sure of the remaining amount",
    none: 'I have no mortgage debt on this property',
    known: 'I know how much mortgage debt I have left',
    debt: 'My remaining mortgage debt',
    debtTip:
      'Use your share of the outstanding principal, excluding future interest. For example, enter EUR 140,000 for half of a EUR 280,000 balance. This tracking split does not change your liability to the lender.',
    debtDate: 'Date on the mortgage statement',
    payoff: 'Payoff estimate (optional)',
    rate: 'Annual interest',
    rateTip: 'Use your loan interest rate, not an APR that includes fees.',
    ratePlaceholder: 'e.g. 3,5',
    rateUnit: '%/yr',
    payment: 'My monthly payment',
    paymentTip:
      'Enter principal and interest only, without taxes, insurance or fees. Use the same share as for your mortgage debt.',
    paymentPlaceholder: 'e.g. 900',
    paymentUnit: '€/mo',
    assumes: 'Assumes the same rate and payment each month.',
    apply: 'Apply changes',
    payoffIn: (month: string) => `Estimated payoff: ${month}`,
    payoffPast: (month: string) =>
      `Estimated payoff: ${month}. That is in the past: check your remaining debt and statement date.`,
    noReduction: 'This payment does not reduce your balance.',
    noPayoff: 'No payoff estimate within 50 years.',
    previewEmpty:
      'Enter a property value and your ownership share. Add your remaining debt if known.',
    yourShare: 'Your share',
    mortgage: 'Mortgage',
    notKnown: 'Not known yet',
    equity: 'Equity',
    equityTip: 'Your share minus your remaining mortgage, before selling costs and taxes.',
    notCalculated: 'Not calculated yet',
    underwater: 'Your remaining debt is higher than the value of your share.',
    fieldRequired: 'Fill in this field.',
    fieldInvalid: 'Check this value.',
    nameRequired: 'Enter a property name, not just spaces.',
    applyFailed: (error: string) => `Could not apply property: ${error}`,
  },
};
