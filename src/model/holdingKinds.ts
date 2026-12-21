/**
 * The holding kinds and the fields each one carries. One table drives the dialog, the
 * database and backup validation, so a kind cannot hold a field it does not declare.
 */

import { formatEnglishMonth } from '../dateFormat';
import type { Holding, HoldingKind } from '../types';

interface Option {
  value: string;
  label: string;
}

export const ASSET_CLASSES: Option[] = [
  { value: 'equity', label: 'Equity' },
  { value: 'bond', label: 'Bond' },
  { value: 'money_market', label: 'Money market' },
  { value: 'reit', label: 'Real estate' },
  { value: 'mixed', label: 'Mixed' },
  { value: 'other', label: 'Other' },
];

export const OTHER_ASSET_CLASSES: Option[] = [
  { value: 'commodity', label: 'Commodity' },
  { value: 'reit', label: 'Real estate' },
  { value: 'cash_like', label: 'Cash-like' },
  { value: 'other', label: 'Other' },
];

export const NO_REGION: Option = { value: 'none', label: 'No region' };

export const REGIONS: Option[] = [
  { value: 'developed', label: 'Developed' },
  { value: 'emerging', label: 'Emerging' },
  { value: 'global', label: 'Global' },
  { value: 'europe', label: 'Europe' },
  { value: 'us', label: 'US' },
  { value: 'other', label: 'Other' },
];

const UNDERLYINGS: Option[] = [
  { value: 'precious_metals', label: 'Precious metals' },
  { value: 'industrial_metals', label: 'Industrial metals' },
  { value: 'energy', label: 'Energy' },
  { value: 'agriculture', label: 'Agriculture' },
  { value: 'other_commodity', label: 'Other commodity' },
  { value: 'crypto', label: 'Crypto' },
];

type Field = { key: string; label: string; optional?: boolean; hint?: string } & (
  | { type: 'select'; options: Option[]; default?: string; blank?: string }
  | { type: 'number'; min: number; max: number; placeholder: string; unit: string }
  | { type: 'month' }
  | { type: 'text'; placeholder: string }
  /** A yes/no shown as a two-way toggle: the first label is yes. */
  | { type: 'check'; toggle: [string, string] }
);

const TER: Field = {
  key: 'ter',
  label: 'TER',
  optional: true,
  hint: 'What it charges per year, for example 0,20 for 0,20%.',
  type: 'number',
  min: 0,
  max: 5,
  placeholder: 'e.g. 0,20',
  unit: '%/yr',
};

const regionField = (options: Option[], fallback?: string): Field => ({
  key: 'region',
  label: 'Region',
  optional: true,
  type: 'select',
  options,
  blank: 'Not set',
  default: fallback,
});

interface KindDef {
  label: string;
  identifierLabel: string;
  fields: Field[];
}

export const KINDS: Record<HoldingKind, KindDef> = {
  fund: {
    label: 'Fund or ETF',
    identifierLabel: 'ISIN',
    fields: [
      {
        key: 'assetClass',
        label: 'Asset class',
        type: 'select',
        options: ASSET_CLASSES,
        default: 'equity',
      },
      regionField([...REGIONS, NO_REGION], 'developed'),
      TER,
      {
        key: 'acc',
        label: 'Dividends',
        hint: 'Accumulating (Acc) funds reinvest dividends. Distributing (Dist) funds pay them to you.',
        type: 'check',
        toggle: ['Accumulating', 'Distributing'],
      },
    ],
  },
  etc: {
    label: 'ETC or ETP',
    identifierLabel: 'ISIN',
    fields: [
      {
        key: 'underlying',
        label: 'Underlying',
        type: 'select',
        options: UNDERLYINGS,
        default: 'precious_metals',
      },
      TER,
      {
        key: 'backing',
        label: 'Backing',
        optional: true,
        type: 'select',
        blank: 'Not set',
        options: [
          { value: 'physical', label: 'Physical' },
          { value: 'synthetic', label: 'Synthetic' },
        ],
      },
    ],
  },
  stock: {
    label: 'Stock',
    identifierLabel: 'ISIN or ticker',
    fields: [regionField(REGIONS, 'developed')],
  },
  crypto: { label: 'Crypto', identifierLabel: 'Ticker or ID', fields: [] },
  bond: {
    label: 'Bond',
    identifierLabel: 'ISIN',
    fields: [
      {
        key: 'issuer',
        label: 'Issuer',
        type: 'select',
        options: [
          { value: 'government', label: 'Government' },
          { value: 'corporate', label: 'Corporate' },
        ],
      },
      {
        key: 'coupon',
        label: 'Coupon',
        type: 'number',
        min: 0,
        max: 100,
        placeholder: 'e.g. 2,5',
        unit: '%/yr',
      },
      { key: 'maturity', label: 'Maturity', type: 'month' },
      regionField(REGIONS),
    ],
  },
  derivative: {
    label: 'Derivative',
    identifierLabel: 'ISIN',
    fields: [
      {
        key: 'product',
        label: 'Product',
        type: 'select',
        options: [
          { value: 'knockout', label: 'Knock-out' },
          { value: 'warrant', label: 'Warrant' },
          { value: 'factor', label: 'Factor certificate' },
          { value: 'option', label: 'Option' },
          { value: 'future', label: 'Future' },
          { value: 'other', label: 'Other' },
        ],
      },
      { key: 'underlying', label: 'Underlying', type: 'text', placeholder: 'e.g. DAX' },
      {
        key: 'direction',
        label: 'Direction',
        type: 'select',
        options: [
          { value: 'long', label: 'Long' },
          { value: 'short', label: 'Short' },
        ],
      },
      { key: 'expiry', label: 'Expiry', optional: true, type: 'month' },
    ],
  },
  other: {
    label: 'Other',
    identifierLabel: 'ISIN or ticker',
    fields: [
      {
        key: 'assetClass',
        label: 'Asset class',
        type: 'select',
        options: OTHER_ASSET_CLASSES,
        default: 'other',
      },
      regionField(REGIONS),
    ],
  },
};

export const HOLDING_KINDS: Option[] = (Object.keys(KINDS) as HoldingKind[]).map((value) => ({
  value,
  label: KINDS[value].label,
}));

export function isHoldingKind(value: unknown): value is HoldingKind {
  return typeof value === 'string' && value in KINDS;
}

export function kindFields(kind: HoldingKind): readonly Field[] {
  return KINDS[kind].fields;
}

export type { Field };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function fieldValueValid(field: Field, value: unknown): boolean {
  switch (field.type) {
    case 'select':
      return field.options.some((o) => o.value === value);
    case 'number':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= field.min &&
        value <= field.max
      );
    case 'month':
      return typeof value === 'string' && MONTH.test(value);
    case 'text':
      return typeof value === 'string' && value.trim() !== '' && value.length <= 60;
    case 'check':
      return typeof value === 'boolean';
  }
}

/** The kind's own fields from stored JSON, or `null` when one is missing, invalid or unknown. */
export function parseDetails(kind: HoldingKind, raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const fields = kindFields(kind);
  if (Object.keys(input).some((key) => !fields.some((f) => f.key === key))) return null;
  const details: Record<string, unknown> = {};
  for (const field of fields) {
    const value = input[field.key];
    if (value === undefined) {
      if (!field.optional) return null;
      continue;
    }
    if (!fieldValueValid(field, value)) return null;
    details[field.key] = value;
  }
  return details;
}

/** The kind's own fields of a holding, ready to store. Anything else on the object is dropped. */
export function holdingDetails(holding: Holding): Record<string, unknown> {
  const source = holding as unknown as Record<string, unknown>;
  const details: Record<string, unknown> = {};
  for (const field of kindFields(holding.kind)) {
    if (source[field.key] !== undefined) details[field.key] = source[field.key];
  }
  return details;
}

/** Funds say whether they reinvest income; every other kind counts as accumulating. */
export function isAccumulating(holding: Holding | undefined): boolean {
  return !(holding?.kind === 'fund' && !holding.acc);
}

/** The label of a stored select value for a kind's field, or the value itself when unknown. */
export function valueLabel(kind: HoldingKind, key: string, value: string): string {
  const field = kindFields(kind).find((f) => f.key === key);
  return field?.type === 'select' ? optionLabel(field.options, value) : value;
}

export function optionLabel(options: Option[], value: string): string {
  return options.find((o) => o.value === value)?.label ?? value;
}

/** Whether a record has a known kind and exactly the valid fields of that kind (extras are ignored). */
export function holdingFieldsValid(record: Record<string, unknown>): boolean {
  if (!isHoldingKind(record.kind)) return false;
  return parseDetails(record.kind, holdingDetails(record as unknown as Holding)) !== null;
}

/** A holding saved before kinds existed, as the current shape. Mirrors the schema 18 SQL migration. */
export function legacyHolding(old: Holding): Holding {
  const { acc, assetClass, region, ter, ...base } = old as unknown as Record<string, unknown> & {
    acc: boolean;
    assetClass: string;
    region: string;
    ter?: number;
  };
  const validTer = typeof ter === 'number' && ter > 0 && ter <= 5 ? { ter } : {};
  if (assetClass === 'commodity' || assetClass === 'crypto') {
    const underlying = assetClass === 'crypto' ? 'crypto' : 'other_commodity';
    return { ...base, kind: 'etc', underlying, ...validTer } as unknown as Holding;
  }
  return {
    ...base,
    kind: 'fund',
    acc,
    assetClass: ASSET_CLASSES.some((c) => c.value === assetClass) ? assetClass : 'other',
    ...(REGIONS.some((r) => r.value === region) ? { region } : {}),
    ...validTer,
  } as unknown as Holding;
}

const DUE_VERBS: Record<string, string> = { maturity: 'Matured', expiry: 'Expired' };

/** The note for a maturity or expiry month that has passed, else `undefined`. */
export function pastDueNote(key: string, month: string, now = new Date()): string | undefined {
  const verb = DUE_VERBS[key];
  if (!verb || !MONTH.test(month)) return undefined;
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (month >= current) return undefined;
  return `${verb} ${formatEnglishMonth(month)}. Close the position or fix the date.`;
}

/** The past-due note for an active holding, shown on its row. */
export function holdingPastDueNote(holding: Holding, now?: Date): string | undefined {
  if (!holding.active) return undefined;
  if (holding.kind === 'bond') return pastDueNote('maturity', holding.maturity, now);
  if (holding.kind === 'derivative' && holding.expiry)
    return pastDueNote('expiry', holding.expiry, now);
  return undefined;
}
