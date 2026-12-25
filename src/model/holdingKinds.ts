/**
 * The holding kinds and the fields each one carries. One table drives the dialog, the
 * database and backup validation, so a kind cannot hold a field it does not declare.
 */

import { formatMonth } from '../dateFormat';
import { t } from '../i18n';
import type { Holding, HoldingKind } from '../types';

interface Option {
  value: string;
  label: string;
}

export const ASSET_CLASSES: Option[] = [
  { value: 'equity', label: t.holdingKinds.assetClass.equity },
  { value: 'bond', label: t.holdingKinds.assetClass.bond },
  { value: 'money_market', label: t.holdingKinds.assetClass.money_market },
  { value: 'reit', label: t.holdingKinds.assetClass.reit },
  { value: 'mixed', label: t.holdingKinds.assetClass.mixed },
  { value: 'other', label: t.holdingKinds.assetClass.other },
];

export const OTHER_ASSET_CLASSES: Option[] = [
  { value: 'commodity', label: t.holdingKinds.assetClass.commodity },
  { value: 'reit', label: t.holdingKinds.assetClass.reit },
  { value: 'cash_like', label: t.holdingKinds.assetClass.cash_like },
  { value: 'other', label: t.holdingKinds.assetClass.other },
];

export const NO_REGION: Option = { value: 'none', label: t.holdingKinds.region.none };

export const REGIONS: Option[] = [
  { value: 'developed', label: t.holdingKinds.region.developed },
  { value: 'emerging', label: t.holdingKinds.region.emerging },
  { value: 'global', label: t.holdingKinds.region.global },
  { value: 'europe', label: t.holdingKinds.region.europe },
  { value: 'us', label: t.holdingKinds.region.us },
  { value: 'other', label: t.holdingKinds.region.other },
];

const UNDERLYINGS: Option[] = [
  { value: 'precious_metals', label: t.holdingKinds.underlying.precious_metals },
  { value: 'industrial_metals', label: t.holdingKinds.underlying.industrial_metals },
  { value: 'energy', label: t.holdingKinds.underlying.energy },
  { value: 'agriculture', label: t.holdingKinds.underlying.agriculture },
  { value: 'other_commodity', label: t.holdingKinds.underlying.other_commodity },
  { value: 'crypto', label: t.holdingKinds.underlying.crypto },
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
  label: t.holdingKinds.fields.ter,
  optional: true,
  hint: t.holdingKinds.terHint,
  type: 'number',
  min: 0,
  max: 5,
  placeholder: t.holdingKinds.terPlaceholder,
  unit: t.holdingKinds.perYear,
};

const regionField = (options: Option[], fallback?: string): Field => ({
  key: 'region',
  label: t.holdingKinds.fields.region,
  optional: true,
  type: 'select',
  options,
  blank: t.holdingKinds.notSet,
  default: fallback,
});

interface KindDef {
  label: string;
  identifierLabel: string;
  fields: Field[];
}

export const KINDS: Record<HoldingKind, KindDef> = {
  fund: {
    label: t.holdingKinds.kinds.fund,
    identifierLabel: t.holdingKinds.isin,
    fields: [
      {
        key: 'assetClass',
        label: t.holdingKinds.fields.assetClass,
        type: 'select',
        options: ASSET_CLASSES,
        default: 'equity',
      },
      regionField([...REGIONS, NO_REGION], 'developed'),
      TER,
      {
        key: 'acc',
        label: t.holdingKinds.fields.dividends,
        hint: t.holdingKinds.dividendsHint,
        type: 'check',
        toggle: [t.holdingKinds.accumulating, t.holdingKinds.distributing],
      },
    ],
  },
  etc: {
    label: t.holdingKinds.kinds.etc,
    identifierLabel: t.holdingKinds.isin,
    fields: [
      {
        key: 'underlying',
        label: t.holdingKinds.fields.underlying,
        type: 'select',
        options: UNDERLYINGS,
        default: 'precious_metals',
      },
      TER,
      {
        key: 'backing',
        label: t.holdingKinds.fields.backing,
        optional: true,
        type: 'select',
        blank: t.holdingKinds.notSet,
        options: [
          { value: 'physical', label: t.holdingKinds.backing.physical },
          { value: 'synthetic', label: t.holdingKinds.backing.synthetic },
        ],
      },
    ],
  },
  stock: {
    label: t.holdingKinds.kinds.stock,
    identifierLabel: t.holdingKinds.isinOrTicker,
    fields: [regionField(REGIONS, 'developed')],
  },
  crypto: {
    label: t.holdingKinds.kinds.crypto,
    identifierLabel: t.holdingKinds.tickerOrId,
    fields: [],
  },
  bond: {
    label: t.holdingKinds.kinds.bond,
    identifierLabel: t.holdingKinds.isin,
    fields: [
      {
        key: 'issuer',
        label: t.holdingKinds.fields.issuer,
        type: 'select',
        options: [
          { value: 'government', label: t.holdingKinds.issuer.government },
          { value: 'corporate', label: t.holdingKinds.issuer.corporate },
        ],
      },
      {
        key: 'coupon',
        label: t.holdingKinds.fields.coupon,
        type: 'number',
        min: 0,
        max: 100,
        placeholder: t.holdingKinds.couponPlaceholder,
        unit: t.holdingKinds.perYear,
      },
      { key: 'maturity', label: t.holdingKinds.fields.maturity, type: 'month' },
      regionField(REGIONS),
    ],
  },
  derivative: {
    label: t.holdingKinds.kinds.derivative,
    identifierLabel: t.holdingKinds.isin,
    fields: [
      {
        key: 'product',
        label: t.holdingKinds.fields.product,
        type: 'select',
        options: [
          { value: 'knockout', label: t.holdingKinds.product.knockout },
          { value: 'warrant', label: t.holdingKinds.product.warrant },
          { value: 'factor', label: t.holdingKinds.product.factor },
          { value: 'option', label: t.holdingKinds.product.option },
          { value: 'future', label: t.holdingKinds.product.future },
          { value: 'other', label: t.holdingKinds.product.other },
        ],
      },
      {
        key: 'underlying',
        label: t.holdingKinds.fields.underlying,
        type: 'text',
        placeholder: t.holdingKinds.underlyingPlaceholder,
      },
      {
        key: 'direction',
        label: t.holdingKinds.fields.direction,
        type: 'select',
        options: [
          { value: 'long', label: t.holdingKinds.direction.long },
          { value: 'short', label: t.holdingKinds.direction.short },
        ],
      },
      { key: 'expiry', label: t.holdingKinds.fields.expiry, optional: true, type: 'month' },
    ],
  },
  other: {
    label: t.holdingKinds.kinds.other,
    identifierLabel: t.holdingKinds.isinOrTicker,
    fields: [
      {
        key: 'assetClass',
        label: t.holdingKinds.fields.assetClass,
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

const DUE_NOTES: Record<string, (month: string) => string> = {
  maturity: t.holdingKinds.matured,
  expiry: t.holdingKinds.expired,
};

/** The note for a maturity or expiry month that has passed, else `undefined`. */
export function pastDueNote(key: string, month: string, now = new Date()): string | undefined {
  const note = DUE_NOTES[key];
  if (!note || !MONTH.test(month)) return undefined;
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (month >= current) return undefined;
  return note(formatMonth(month));
}

/** The past-due note for an active holding, shown on its row. */
export function holdingPastDueNote(holding: Holding, now?: Date): string | undefined {
  if (!holding.active) return undefined;
  if (holding.kind === 'bond') return pastDueNote('maturity', holding.maturity, now);
  if (holding.kind === 'derivative' && holding.expiry)
    return pastDueNote('expiry', holding.expiry, now);
  return undefined;
}
