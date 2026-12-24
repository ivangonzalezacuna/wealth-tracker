import { t } from '../i18n';
import type { Snapshot } from '../types';
import { numberKey } from '../number';
import { isValidISIN, normalizeISIN } from '../model/isin';
import { positionKey } from '../model/snapshotPositions';

export interface SnapshotFieldStatus {
  kind: 'copied' | 'unchanged' | 'modified' | 'new' | 'missing' | 'imported';
  label: string;
  description: string;
}

export function trackSnapshotFieldStatus(
  overlay: HTMLElement,
  baseline: Snapshot | undefined,
  copiedFrom: string | undefined,
  currency: (input: HTMLInputElement) => string,
  parse: (value: string) => number,
) {
  const markers = new WeakMap<HTMLInputElement, HTMLElement>();
  const keyFor = (input: HTMLInputElement) => {
    const extra = input
      .closest('.snap-etf-row')
      ?.querySelector<HTMLInputElement>('[data-extra-isin]');
    const isin = normalizeISIN(extra?.value || input.dataset.etfIsin || '');
    return (
      input.dataset.accountKey ||
      (isValidISIN(isin)
        ? positionKey(input.dataset.positionAccount!, isin)
        : `position:${input.dataset.positionAccount}:${isin}`)
    );
  };
  const statusFor = (input: HTMLInputElement): SnapshotFieldStatus => {
    const raw = input.value.trim();
    const previous = baseline?.[keyFor(input)];
    const hasPrevious = typeof previous === 'number' && Number.isFinite(previous);
    if (!raw)
      return {
        kind: 'missing',
        label: t.fields.missing,
        description: t.fields.missingText,
      };
    // Switching the display currency is not an edit: judge the EUR figure it came from.
    const onlyConverted =
      numberKey(input.value, 'money') === numberKey(input.dataset.converted ?? '', 'money') &&
      currency(input) !== 'EUR';
    const value = parse(onlyConverted ? input.dataset.original! : raw);
    if (!Number.isFinite(value))
      return {
        kind: 'missing',
        label: t.fields.check,
        description: t.fields.checkText,
      };
    const source = copiedFrom || '';
    if (input.dataset.pdfCurrency) {
      return {
        kind: 'imported',
        label: t.fields.updated,
        description: t.fields.updatedText,
      };
    }
    if (!hasPrevious)
      return {
        kind: 'new',
        label: t.fields.new,
        description: t.fields.newText,
      };
    if (
      Number.isFinite(value) &&
      value === previous &&
      (onlyConverted || currency(input) === 'EUR')
    ) {
      return copiedFrom
        ? {
            kind: 'copied',
            label: t.fields.copied,
            description: t.fields.copiedText(source),
          }
        : {
            kind: 'unchanged',
            label: t.fields.unchanged,
            description: t.fields.unchangedText(source),
          };
    }
    return {
      kind: 'modified',
      label: t.fields.modified,
      description: t.fields.modifiedText(source),
    };
  };
  const inputs = () =>
    overlay.querySelectorAll<HTMLInputElement>('[data-account-key], [data-etf-isin]');
  const refresh = (input?: HTMLInputElement) => {
    const fields = input
      ? input.matches('[data-extra-isin]')
        ? input.parentElement?.querySelectorAll<HTMLInputElement>('[data-etf-isin]') || []
        : input.matches('[data-account-key], [data-etf-isin]')
          ? [input]
          : []
      : inputs();
    for (const field of fields) {
      let marker = markers.get(field);
      if (!marker) {
        marker = document.createElement('span');
        marker.className = 'snap-field-status sr-only';
        marker.id = `${field.id || `snapd-value-${markersCreated++}`}-status`;
        field.parentElement?.append(marker);
        field.setAttribute(
          'aria-describedby',
          [field.getAttribute('aria-describedby'), marker.id].filter(Boolean).join(' '),
        );
        markers.set(field, marker);
      }
      const status = statusFor(field);
      field.dataset.fieldStatus = status.kind;
      field.title = `${status.label}: ${status.description}`;
      marker.dataset.fieldStatus = status.kind;
      marker.textContent = status.label;
      marker.title = status.description;
      marker.setAttribute('aria-label', `${status.label}: ${status.description}`);
    }
  };
  let markersCreated = 0;
  return {
    refresh,
    statuses: () => new Map(Array.from(inputs(), (input) => [keyFor(input), statusFor(input)])),
  };
}
