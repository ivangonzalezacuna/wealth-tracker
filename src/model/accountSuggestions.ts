import type { Account } from '../types';
import { normalizeInstitution } from './securitySuggestions';
import {
  builtInCountries,
  countryCode,
  defaultCurrencyForCountry,
  normalizeCountry,
  countryLabel,
} from './countryCurrency';
import { lang } from '../i18n/lang';

function uniqueSorted(accounts: Account[], pick: (a: Account) => string): string[] {
  return [...new Set(accounts.map(pick).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function accountCurrencyList(accounts: Account[], extra: readonly string[] = []): string[] {
  const used = [...accounts.map((a) => a.currency || 'EUR'), ...extra]
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{3}$/.test(c));
  return [...new Set(['EUR', ...used])].sort((a, b) => a.localeCompare(b));
}

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | undefined;
  let bestCount = 0;
  for (const [v, n] of counts) {
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  }
  return best;
}

export function accountCountryLinks(accounts: Account[]): Record<string, string> {
  const byCountry = new Map<string, string[]>();
  for (const a of accounts) {
    const country = (a.country || '').trim();
    if (!country) continue;
    if (!byCountry.has(country)) byCountry.set(country, []);
    byCountry.get(country)!.push((a.currency || 'EUR').trim().toUpperCase());
  }
  const links: Record<string, string> = {};
  for (const [country, list] of byCountry) {
    const currency = mostCommon(list);
    if (currency) links[country] = currency;
  }
  return links;
}

export function currencyForCountry(
  country: string,
  links: Record<string, string> = {},
): string | undefined {
  const key = normalizeCountry(country);
  if (!key) return undefined;
  const code = countryCode(country);
  for (const [name, currency] of Object.entries(links)) {
    if (normalizeCountry(name) === key) return currency;
  }
  if (code) {
    for (const [name, currency] of Object.entries(links)) {
      if (countryCode(name) === code) return currency;
    }
  }
  return defaultCurrencyForCountry(country);
}

export function countryOptions(
  stored: string[],
  links: Record<string, string> = {},
  language: string = lang,
): { value: string; hint?: string }[] {
  const option = (name: string, currency: string | undefined) => ({
    value: countryLabel(name, language),
    hint: currency,
  });
  const covered = new Set(stored.map((name) => countryCode(name)).filter(Boolean));
  return [
    ...stored.map((name) => option(name, currencyForCountry(name, links))),
    ...builtInCountries()
      .filter((c) => !covered.has(c.code))
      .map((c) => option(c.name, c.currency))
      .sort((a, b) => a.value.localeCompare(b.value, language)),
  ];
}
interface AccountSuggestions {
  institutionSuggestions: string[];
  countryLinks: Record<string, string>;
  countrySuggestions: string[];
  groupSuggestions: string[];
  currencySuggestions: string[];
}

export function accountSuggestions(accounts: Account[]): AccountSuggestions {
  return {
    institutionSuggestions: uniqueSorted(accounts, (a) =>
      normalizeInstitution(a.institution || ''),
    ),
    countryLinks: accountCountryLinks(accounts),
    countrySuggestions: uniqueSorted(accounts, (a) => (a.country || '').trim()),
    groupSuggestions: uniqueSorted(accounts, (a) => (a.group || '').trim()),
    currencySuggestions: accountCurrencyList(accounts),
  };
}
