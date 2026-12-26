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
const PROFILE_KEY = 'gprofile';
// Survives sign-out: the data stays on the device, so its owner must too.
const OWNER_KEY = 'gowner';

let _token: StoredToken | null = null;
let _tokenClient: google.accounts.oauth2.TokenClient | null = null;
let _gisReady: Promise<void> | null = null;
let _pendingReject: ((e: Error) => void) | null = null;
let _forceConsent = false;
// A new token must not reach Drive until its account is checked against the device's data.
let _confirmed = false;

try {
  const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as StoredToken | null;
  if (s?.expires_at && Date.now() < s.expires_at - 60_000) {
    _token = s;
    _confirmed = true;
  } else localStorage.removeItem(STORE_KEY);
} catch {}

function _save(tok: StoredToken): void {
  _token = tok;
  _confirmed = false;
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
  if (isSignedIn()) return _token!.access_token;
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
  return _confirmed && _token !== null && Date.now() < _token.expires_at - 60_000;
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

export interface Account {
  email: string;
  name: string;
  photo: string;
  /** Data URL, for the first frame and offline. */
  copy?: string;
}

export function getRememberedProfile(): Account | null {
  const email = getRememberedAccount();
  if (!email) return null;
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') as Partial<Account> | null;
    return { email, name: p?.name ?? '', photo: p?.photo ?? '', copy: p?.copy };
  } catch {
    return { email, name: '', photo: '' };
  }
}

export function rememberAccount({ email, name, photo }: Account): void {
  const previous = getRememberedProfile();
  const copy = previous?.photo === photo ? previous.copy : undefined;
  try {
    // A failed write below must not leave the previous account's photo behind.
    localStorage.removeItem(PROFILE_KEY);
    localStorage.setItem(ACCOUNT_KEY, email);
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, photo, copy }));
  } catch {}
}

export function rememberPhotoCopy(photo: string, copy: string): void {
  const profile = getRememberedProfile();
  // A late load must not restore a signed-out or replaced account.
  if (profile?.photo !== photo) return;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: profile.name, photo, copy }));
  } catch {}
}

export function getDataOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY) || localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function confirmAccount(email: string): void {
  _confirmed = true;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(_token));
    localStorage.setItem(ACCOUNT_KEY, email);
    localStorage.setItem(OWNER_KEY, email);
    localStorage.setItem(GRANTED_KEY, '1');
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
  const owner = getDataOwner();
  if (owner) localStorage.setItem(OWNER_KEY, owner);
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.removeItem(PROFILE_KEY);
  _revoke(t);
  window.location.reload();
}
