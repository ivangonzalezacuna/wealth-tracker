/** Needs a user gesture, so background callers treat this as "not connected". */
export class NeedsAuthError extends Error {
  constructor() {
    super('needs_auth');
    this.name = 'NeedsAuthError';
  }
}
