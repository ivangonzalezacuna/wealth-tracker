import { t } from '../i18n';
/** Token popups need a click, so only signIn requests one. */

import { NeedsAuthError } from './errors';

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: typeof google.accounts.oauth2;
      };
    };
  }
}

interface StoredToken {
  access_token: string;
  expires_at: number;
}

const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID;
// drive.appdata: dev and prod cannot see each other's data.
const SCOPES = 'https://www.googleapis.com/auth/drive.appdata';
const STORE_KEY = 'gtoken';
const GRANTED_KEY = 'ggranted';
const ACCOUNT_KEY = 'gaccount';

let _token: StoredToken | null = null;
let _tokenClient: google.accounts.oauth2.TokenClient | null = null;
let _gisReady: Promise<void> | null = null;
let _pendingReject: ((e: Error) => void) | null = null;
let _forceConsent = false;

try {
  const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as StoredToken | null;
  if (s?.expires_at && Date.now() < s.expires_at - 60_000) _token = s;
  else localStorage.removeItem(STORE_KEY);
} catch {}

function _save(tok: StoredToken): void {
  _token = tok;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(tok));
    localStorage.setItem(GRANTED_KEY, '1');
  } catch {}
}

function _loadGis(): Promise<void> {
  if (_gisReady) return _gisReady;
  const ready = new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(t.misc.googleLoadFailed));
    document.head.appendChild(s);
  }).then(() => {
    _tokenClient = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: () => {},
      error_callback: (err) => {
        _pendingReject?.(
          new Error(err?.type === 'popup_closed' ? 'popup_closed' : err?.type || 'sign_in_error'),
        );
        _pendingReject = null;
      },
    });
  });
  _gisReady = ready.catch((err) => {
    _gisReady = null;
    throw err;
  });
  return _gisReady;
}

/** The click must open the popup within the browser's gesture window. */
export function preloadGis(): void {
  _loadGis().catch(() => {});
}

function _requestToken(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    _loadGis()
      .then(() => {
        _tokenClient!.callback = (resp: google.accounts.oauth2.TokenResponse) => {
          _pendingReject = null;
          if (resp.error) return reject(new Error(resp.error));
          _save({
            access_token: resp.access_token,
            expires_at: Date.now() + Number(resp.expires_in) * 1000,
          });
          resolve(_token!.access_token);
        };
        _pendingReject = reject;
        try {
          const light = hasEverGranted() && !_forceConsent;
          const hint = getRememberedAccount();
          _tokenClient!.requestAccessToken(
            hint
              ? { prompt: light ? '' : 'consent', login_hint: hint }
              : { prompt: light ? '' : 'consent' },
          );
        } catch (e) {
          _pendingReject = null;
          reject(e);
        }
      })
      .catch(reject);
  });
}

// oxlint-disable-next-line require-await -- a throw must surface as a rejection
export async function getToken(): Promise<string> {
  if (_token && Date.now() < _token.expires_at - 60_000) return _token.access_token;
  throw new NeedsAuthError();
}

const CANCEL_ERRORS = new Set(['popup_closed', 'popup_failed_to_open']);

/** Must be called from a user gesture. */
export async function signIn(): Promise<string> {
  try {
    const token = await _requestToken();
    _forceConsent = false;
    return token;
  } catch (err) {
    if (!CANCEL_ERRORS.has((err as Error).message)) _forceConsent = true;
    throw err;
  }
}

export function isSignedIn(): boolean {
  return _token !== null && Date.now() < _token.expires_at - 60_000;
}

export function hasEverGranted(): boolean {
  try {
    return localStorage.getItem(GRANTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function getRememberedAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function rememberAccount(email: string): void {
  try {
    localStorage.setItem(ACCOUNT_KEY, email);
  } catch {}
}

function _revoke(token: string | undefined): void {
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export function dropToken(): void {
  _token = null;
  localStorage.removeItem(STORE_KEY);
}

export function forgetToken(): void {
  const t = _token?.access_token;
  _token = null;
  localStorage.removeItem(STORE_KEY);
  _forceConsent = true;
  _revoke(t);
}

export function signOut(): void {
  const t = _token?.access_token;
  _token = null;
  localStorage.removeItem(STORE_KEY);
  localStorage.removeItem(GRANTED_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
  _revoke(t);
  window.location.reload();
}
