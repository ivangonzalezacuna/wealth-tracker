export type SetupStep = 'signin' | 'accounts' | 'first-update' | 'done';

export function getSetupState(opts: {
  signedIn: boolean;
  accountCount: number;
  snapshotCount: number;
  cacheLoaded?: boolean;
}): SetupStep {
  if (!opts.signedIn && !opts.cacheLoaded) return 'signin';
  if (opts.accountCount === 0) return 'accounts';
  if (opts.snapshotCount === 0) return 'first-update';
  return 'done';
}
