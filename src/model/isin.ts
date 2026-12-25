import { t } from '../i18n';
const ISIN_PATTERN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

const TICKER_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,10}$/;

export const IDENTIFIER_HINT = t.dialogs.identifierHint;

export function normalizeISIN(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidISIN(value: string): boolean {
  return ISIN_PATTERN.test(value);
}

export function isValidIdentifier(value: string): boolean {
  return isValidISIN(value) || TICKER_PATTERN.test(value);
}
