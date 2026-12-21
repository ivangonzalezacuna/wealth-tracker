/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { holdingDialog } from './holdingDialog';
import type { Holding } from '../types';
import type { SecuritySuggestions } from '../model/securitySuggestions';

function getOverlay() {
  return document.querySelector('.hold-dialog-overlay') as HTMLElement | null;
}

function getOptions(inputId: string): string[] {
  const input = document.getElementById(inputId) as HTMLInputElement;
  const toggle = input.closest('.combo')?.querySelector<HTMLButtonElement>('.combo-toggle');
  if (!toggle || toggle.hidden) return [];
  toggle.click();
  const values = Array.from(
    document.querySelectorAll(`#${input.getAttribute('aria-controls')} .combo-value`),
  ).map((el) => el.textContent ?? '');
  toggle.click();
  return values;
}

function getSubmit() {
  return document.querySelector('.js-holdd-submit') as HTMLButtonElement | null;
}

const suggestions: SecuritySuggestions = {
  pairs: [
    { isin: 'IE00B4L5Y983', name: 'Alpha Fund' },
    { isin: 'IE00BKM4GZ66', name: 'Beta Fund' },
  ],
};

const existingHolding: Holding = {
  isin: 'IE00B4L5Y983',
  name: 'Alpha Fund',
  shortName: 'ALPHA',
  color: '#123456',
  kind: 'fund',
  acc: true,
  active: true,
  assetClass: 'equity',
  region: 'developed',
  foldInto: '',
  order: 1,
};

describe('holdingDialog', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    getOverlay()?.remove();
  });

  it('populates ISIN and name autocomplete lists from suggestions', () => {
    holdingDialog({ suggestions });

    expect(getOptions('holdd-isin')).toEqual(['IE00B4L5Y983', 'IE00BKM4GZ66']);
    expect(getOptions('holdd-name')).toEqual(['Alpha Fund', 'Beta Fund']);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('filters autocomplete options by existing holdings isins', () => {
    holdingDialog({ suggestions, existingIsins: ['IE00B4L5Y983'] });
    expect(getOptions('holdd-isin')).toEqual(['IE00BKM4GZ66']);
    expect(getOptions('holdd-name')).toEqual(['Beta Fund']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('filters mixed-case suggestion isins by existing holdings isins', () => {
    holdingDialog({
      suggestions: {
        pairs: [
          { isin: 'ie00aaa', name: 'Alpha Fund' },
          { isin: 'IE00BKM4GZ66', name: 'Beta Fund' },
        ],
      },
      existingIsins: ['IE00AAA'],
    });
    expect(getOptions('holdd-isin')).toEqual(['IE00BKM4GZ66']);
    expect(getOptions('holdd-name')).toEqual(['Beta Fund']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('syncs ISIN/name fields when selecting a known ETF value', () => {
    holdingDialog({ suggestions });
    const isinInput = document.querySelector('#holdd-isin') as HTMLInputElement;
    isinInput.value = 'IE00BKM4GZ66';
    isinInput.dispatchEvent(new Event('change'));
    expect((document.querySelector('#holdd-isin') as HTMLInputElement).value).toBe('IE00BKM4GZ66');
    expect((document.querySelector('#holdd-name') as HTMLInputElement).value).toBe('Beta Fund');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('preserves the edited holding own ISIN/name pair on submit', async () => {
    const p = holdingDialog({
      existing: existingHolding,
      suggestions,
      existingIsins: ['IE00BKM4GZ66'],
    });

    getSubmit()!.click();
    const draft = await p;

    expect(draft?.isin).toBe('IE00B4L5Y983');
    expect(draft?.name).toBe('Alpha Fund');
  });

  it('pre-fills notes textarea when editing an existing holding with notes', () => {
    holdingDialog({ existing: { ...existingHolding, notes: 'Some reminder' }, suggestions });
    expect((document.querySelector('#holdd-notes') as HTMLTextAreaElement).value).toBe(
      'Some reminder',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('includes notes in the submitted draft when notes are entered', async () => {
    const p = holdingDialog({ existing: existingHolding, suggestions });
    (document.querySelector('#holdd-notes') as HTMLTextAreaElement).value = 'My note';
    getSubmit()!.click();
    const draft = await p;
    expect(draft?.notes).toBe('My note');
  });

  it('omits notes from the draft when the notes field is empty', async () => {
    const p = holdingDialog({ existing: existingHolding, suggestions });
    (document.querySelector('#holdd-notes') as HTMLTextAreaElement).value = '';
    getSubmit()!.click();
    const draft = await p;
    expect(draft?.notes).toBeUndefined();
  });

  it('blocks submit and shows ISIN format error when ISIN is invalid', async () => {
    const p = holdingDialog();
    (document.querySelector('#holdd-isin') as HTMLInputElement).value = 'IE00B4L5Y98A';
    (document.querySelector('#holdd-short-name') as HTMLInputElement).value = 'IWDA';
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect((document.querySelector('#holdd-isin-err') as HTMLElement).textContent).toContain(
      'Use a 12-character ISIN',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('puts the plan fields on a Plan tab and the status in the header badge', async () => {
    const pending = holdingDialog({ existing: existingHolding });
    const panel = (name: string) => document.querySelector<HTMLElement>(`[data-panel="${name}"]`)!;
    expect(panel('plan').hidden).toBe(true);
    for (const id of ['holdd-target-pct', 'holdd-notes', 'holdd-color']) {
      expect(panel('plan').querySelector(`#${id}`)).not.toBeNull();
    }
    document.querySelector<HTMLButtonElement>('[data-dtab="plan"]')!.click();
    expect(panel('plan').hidden).toBe(false);
    const badge = document.querySelector<HTMLButtonElement>('[data-status-badge]')!;
    expect(badge.textContent).toBe('Active');
    badge.click();
    expect(badge.textContent).toBe('Closed');
    getSubmit()!.click();
    expect((await pending)?.active).toBe(false);
  });

  it('shows a short choice as a segmented toggle that sets the value', async () => {
    const derivative: Holding = {
      isin: 'DE000TEST123',
      name: 'Knock-out',
      shortName: 'KO',
      color: '#888888',
      active: true,
      foldInto: '',
      order: 1,
      kind: 'derivative',
      product: 'knockout',
      underlying: 'DAX',
      direction: 'long',
    };
    const pending = holdingDialog({ existing: derivative });
    document.querySelector<HTMLButtonElement>('[data-seg="short"]')!.click();
    expect(document.querySelector<HTMLInputElement>('#holdd-f-direction')!.value).toBe('short');
    getSubmit()!.click();
    expect(((await pending) as { direction?: string }).direction).toBe('short');
  });
});
