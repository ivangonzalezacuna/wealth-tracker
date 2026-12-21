/** ISO 6166 shape: 2 uppercase letters + 9 alphanumeric + 1 numeric check digit. */
const ISIN_PATTERN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/** A ticker or broker ID: 2 to 11 uppercase letters and digits, with `.`, `_` and `-` inside. */
const TICKER_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,10}$/;

export const IDENTIFIER_HINT =
  'Use a 12-character ISIN (e.g. IE00B4L5Y983) or a ticker of 2 to 11 letters and digits.';

export function normalizeISIN(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidISIN(value: string): boolean {
  return ISIN_PATTERN.test(value);
}

/** What a holding or trade is keyed by: an ISIN, a broker ID in the same shape, or a ticker. */
export function isValidIdentifier(value: string): boolean {
  return isValidISIN(value) || TICKER_PATTERN.test(value);
}
