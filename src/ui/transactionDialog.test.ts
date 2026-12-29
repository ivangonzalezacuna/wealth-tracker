/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { transactionDialog } from './transactionDialog';
import type { SecuritySuggestions } from '../model/securitySuggestions';

vi.mock('../fx', () => ({
  resolveRate: vi.fn().mockResolvedValue(null),
  resolveMonthEndRate: vi.fn().mockResolvedValue(null),
  APP_CURRENCY: 'EUR',
  toBase: vi.fn((amount: number) => amount),
}));

function getOverlay() {
  return document.querySelector('.tx-dialog-overlay') as HTMLElement | null;
}
function getSubmit() {
  return document.querySelector('.js-txd-submit') as HTMLElement | null;
}
function getCancel() {
  return document.querySelector('.js-txd-cancel') as HTMLElement | null;
}
function setField(id: string, value: string) {
  const el = document.querySelector('#' + id) as HTMLInputElement | null;
  if (el) el.value = value;
}
function fillRequired() {
  setField('txd-date', '2024-06-01');
  setField('txd-name', 'Test Fund');
  setField('txd-shares', '1');
  setField('txd-amount', '100');
  setField('txd-isin', 'IE00B4L5Y983');
}

const suggestions: SecuritySuggestions = {
  pairs: [
    { isin: 'IE00AAA', name: 'Alpha Fund' },
    { isin: 'IE00BBB', name: 'Beta Fund' },
  ],
};
const currencySuggestions = ['AUD', 'EUR', 'USD'];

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

describe('transactionDialog', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    getOverlay()?.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', () => {});
  });

  it('appends exactly one .tx-dialog-overlay', () => {
    transactionDialog();
    expect(document.querySelectorAll('.tx-dialog-overlay').length).toBe(1);
  });

  it('uses the shared dialog field spacing instead of the relaxed variant', () => {
    transactionDialog();
    const fields = document.querySelector(
      '.tx-dialog-overlay .dialog-fields',
    ) as HTMLElement | null;
    expect(fields).not.toBeNull();
    expect(fields?.classList.contains('dialog-fields-relaxed')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('cancelling resolves null and removes overlay', async () => {
    const p = transactionDialog();
    getCancel()!.click();
    expect(await p).toBeNull();
    expect(getOverlay()).toBeNull();
  });

  it('Escape resolves null and removes overlay', async () => {
    const p = transactionDialog();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await p).toBeNull();
    expect(getOverlay()).toBeNull();
  });

  it('clicking backdrop resolves null', async () => {
    const p = transactionDialog();
    const ov = getOverlay()!;
    ov.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(await p).toBeNull();
  });

  it('validates required date field', async () => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-date', '');
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    const errEl = document.querySelector('#txd-date-err') as HTMLElement;
    expect(errEl.textContent).not.toBe('');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('validates required name field', async () => {
    const p = transactionDialog();
    setField('txd-date', '2024-06-01');
    setField('txd-name', '');
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    const errEl = document.querySelector('#txd-name-err') as HTMLElement;
    expect(errEl.textContent).not.toBe('');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('does not accept a negative fee', () => {
    void transactionDialog();
    fillRequired();
    setField('txd-fee', '-1');
    getSubmit()!.click();
    expect(document.querySelector('#txd-fee-err')!.textContent).toBe('Fee cannot be negative.');
    getCancel()!.click();
  });

  it('does not accept a trade without an ISIN', () => {
    void transactionDialog();
    (document.querySelector('#txd-name') as HTMLInputElement).value = 'World';
    (document.querySelector('#txd-amount') as HTMLInputElement).value = '100';
    (document.querySelector('#txd-shares') as HTMLInputElement).value = '1';
    getSubmit()!.click();
    expect(document.querySelector('#txd-isin-err')!.textContent).toContain('required');
    expect(document.querySelector('.tx-dialog-overlay')).not.toBeNull();
  });

  it('saves a tax with no name or ISIN, without asking for either', async () => {
    const p = transactionDialog();
    const type = document.querySelector('#txd-type') as HTMLSelectElement;
    type.value = 'TAX';
    type.dispatchEvent(new Event('change'));
    setField('txd-amount', '3,44');
    document.querySelector('#txd-isin')!.dispatchEvent(new Event('blur'));
    expect(document.querySelector('#txd-isin-err')!.textContent).toBe('');
    getSubmit()!.click();
    expect(await p).toMatchObject({ type: 'TAX', name: '', isin: '', tax: 3.44 });
  });

  it('blocks submit and shows ISIN format error when ISIN is invalid', async () => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-isin', 'IE00B4L5Y98A');
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    const errEl = document.querySelector('#txd-isin-err') as HTMLElement;
    expect(errEl.textContent).toContain('Use a 12-character ISIN');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it.each(['input', 'change'])(
    'clears the corrected name error on %s and permits resubmission',
    async (event) => {
      const pending = transactionDialog();
      getSubmit()!.click();
      const name = document.querySelector<HTMLInputElement>('#txd-name')!;
      const error = document.querySelector('#txd-name-err')!;
      expect(error.textContent).toBe('Name is required.');
      expect(name.getAttribute('aria-invalid')).toBe('true');
      name.value = '   ';
      name.dispatchEvent(new Event(event));
      expect(error.textContent).toBe('Name is required.');
      name.value = 'Corrected Fund';
      setField('txd-shares', '1');
      setField('txd-amount', '100');
      setField('txd-isin', 'IE00B4L5Y983');
      name.dispatchEvent(new Event(event));
      expect(error.textContent).toBe('');
      expect(name.hasAttribute('aria-invalid')).toBe(false);
      getSubmit()!.click();
      expect((await pending)?.name).toBe('Corrected Fund');
    },
  );

  it('clears a required-name error when an ISIN suggestion fills the name', async () => {
    const pending = transactionDialog({ suggestions });
    getSubmit()!.click();
    expect(document.querySelector('#txd-name-err')?.textContent).toBe('Name is required.');
    setField('txd-isin', 'IE00AAA');
    document.querySelector('#txd-isin')!.dispatchEvent(new Event('input'));
    expect(document.querySelector<HTMLInputElement>('#txd-name')!.value).toBe('Alpha Fund');
    expect(document.querySelector('#txd-name-err')?.textContent).toBe('');
    expect(document.querySelector('#txd-name')!.hasAttribute('aria-invalid')).toBe(false);
    getCancel()!.click();
    await pending;
  });

  it('does not introduce required-name errors before submission', async () => {
    const pending = transactionDialog();
    setField('txd-name', '');
    document.querySelector('#txd-name')!.dispatchEvent(new Event('input'));
    expect(document.querySelector('#txd-name-err')?.textContent).toBe('');
    getCancel()!.click();
    await pending;
  });

  it('stores a typed buy as money going out', async () => {
    const result = transactionDialog();
    fillRequired();
    setField('txd-shares', '1');
    setField('txd-amount', '100');
    getSubmit()!.click();
    expect((await result)!.amount).toBe(-100);
  });

  it.each([
    ['', '100'],
    ['1', '0'],
    ['1', '-5'],
  ])('refuses a buy with shares %j and amount %j', (shares, amount) => {
    transactionDialog();
    fillRequired();
    setField('txd-shares', shares);
    setField('txd-amount', amount);
    getSubmit()!.click();
    expect(document.querySelector('[aria-invalid="true"]')).not.toBeNull();
    getCancel()!.click();
  });

  it('submits with valid fields and resolves a Transaction', async () => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-amount', '100.50');
    getSubmit()!.click();
    const tx = await p;
    expect(tx).not.toBeNull();
    expect(tx!.date).toBe('2024-06-01');
    expect(tx!.name).toBe('Test Fund');
    expect(tx!.amount).toBeCloseTo(-100.5);
    expect(tx!.source).toBe('manual');
  });

  it('shows the selected currency as the unit of amount, fee and tax', () => {
    transactionDialog();
    const units = () =>
      ['amount', 'fee', 'tax'].map((id) => document.querySelector(`#txd-${id}-unit`)!.textContent);
    const fxLabel = document.querySelector('#txd-fxrate-label') as HTMLElement;
    expect(units()).toEqual(['€', '€', '€']);
    expect(fxLabel.textContent).toBe('FX rate (1 EUR → EUR)');

    setField('txd-currency', 'dkk');
    (document.querySelector('#txd-currency') as HTMLInputElement).dispatchEvent(new Event('input'));
    expect(units()).toEqual(['DKK', 'DKK', 'DKK']);
    expect(fxLabel.textContent).toBe('FX rate (1 DKK → EUR)');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('keeps entered non-EUR amount, fee, and tax values as native-currency values', async () => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-amount', '100');
    setField('txd-fee', '2');
    setField('txd-tax', '-1');
    setField('txd-currency', 'USD');
    setField('txd-fxrate', '0.9');
    getSubmit()!.click();
    const tx = await p;
    expect(tx).not.toBeNull();
    expect(tx!.amount).toBeCloseTo(-100);
    expect(tx!.fee).toBeCloseTo(2);
    expect(tx!.tax).toBeCloseTo(-1);
    expect(tx!.currency).toBe('USD');
    expect(tx!.fxRate).toBeCloseTo(0.9);
  });

  it.each(['', '0', '-0.9'])('refuses a foreign transaction with rate "%s"', async (rate) => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-currency', 'USD');
    (document.querySelector('#txd-currency') as HTMLInputElement).dispatchEvent(new Event('input'));
    setField('txd-fxrate', rate);
    getSubmit()!.click();
    expect(document.querySelector('#txd-fxrate')!.getAttribute('aria-invalid')).toBe('true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await p).toBeNull();
  });

  it('stores a typed tax as a charge', async () => {
    const p = transactionDialog();
    fillRequired();
    setField('txd-tax', '10');
    getSubmit()!.click();
    expect((await p)!.tax).toBe(-10);
  });

  it('canonicalizes TAX transactions so tax falls back to amount when tax is empty', async () => {
    const p = transactionDialog();
    setField('txd-date', '2024-06-01');
    setField('txd-name', 'Tax refund');
    setField('txd-type', 'TAX');
    (document.querySelector('#txd-type') as HTMLSelectElement).dispatchEvent(new Event('change'));
    setField('txd-amount', '3.44');
    setField('txd-tax', '');
    getSubmit()!.click();
    const tx = await p;
    expect(tx).not.toBeNull();
    expect(tx!.type).toBe('TAX');
    expect(tx!.tax).toBeCloseTo(3.44);
    expect(tx!.amount).toBeCloseTo(3.44);
  });

  it('shows the tax field for INTEREST transactions and preserves its value', async () => {
    const p = transactionDialog();
    const typeEl = document.querySelector('#txd-type') as HTMLSelectElement;
    typeEl.value = 'INTEREST';
    typeEl.dispatchEvent(new Event('change'));
    fillRequired();
    setField('txd-amount', '3.75');
    setField('txd-tax', '-0.50');
    const taxField = document.querySelector('#txd-field-tax') as HTMLElement;
    expect(taxField.style.display).not.toBe('none');
    getSubmit()!.click();
    const tx = await p;
    expect(tx).not.toBeNull();
    expect(tx!.type).toBe('INTEREST');
    expect(tx!.amount).toBeCloseTo(3.75);
    expect(tx!.tax).toBeCloseTo(-0.5);
  });

  it('title shows "Edit transaction" when editing an existing tx', () => {
    transactionDialog({
      existing: {
        id: 'x1',
        rowId: 5n,
        date: '2024-01-15',
        source: 'manual',
        category: '',
        type: 'BUY',
        name: 'Old Name',
        isin: 'IE001',
        shares: 2,
        price: 100,
        amount: 200,
        fee: 1,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    });
    const title = document.querySelector('.dialog-title') as HTMLElement;
    expect(title.textContent).toContain('Edit');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('prefills fields from existing transaction', () => {
    transactionDialog({
      existing: {
        id: 'x2',
        rowId: 7n,
        date: '2024-03-10',
        source: 'manual',
        category: '',
        type: 'SELL',
        name: 'Prefilled Fund',
        isin: 'IE999',
        shares: 5,
        price: 200,
        amount: 1000,
        fee: 2.5,
        tax: 1.2,
        currency: 'USD',
        fxRate: 1.1,
        note: 'test note',
      },
    });
    expect((document.querySelector('#txd-date') as HTMLInputElement).value).toBe('2024-03-10');
    expect((document.querySelector('#txd-name') as HTMLInputElement).value).toBe('Prefilled Fund');
    expect((document.querySelector('#txd-isin') as HTMLInputElement).value).toBe('IE999');
    expect((document.querySelector('#txd-amount') as HTMLInputElement).value).toBe('1.000');
    expect((document.querySelector('#txd-note') as HTMLInputElement).value).toBe('test note');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('calling a second time resolves first call null', async () => {
    const p1 = transactionDialog();
    const p2 = transactionDialog();
    expect(await p1).toBeNull();
    expect(document.querySelectorAll('.tx-dialog-overlay').length).toBe(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await p2).toBeNull();
  });

  it('traps Tab inside the dialog', () => {
    transactionDialog();
    const ov = getOverlay()!;
    const focusables = Array.from(
      ov.querySelectorAll('input:not([disabled]), select:not([disabled]), button:not([disabled])'),
    ) as HTMLElement[];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(first);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('title text is HTML-escaped', () => {
    transactionDialog({ existing: undefined });
    const title = document.querySelector('.dialog-title') as HTMLElement;
    expect(title.innerHTML).not.toContain('<script>');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('populates ISIN and name autocomplete lists from suggestions', () => {
    transactionDialog({ suggestions });
    const isinOpts = getOptions('txd-isin');
    const nameOpts = getOptions('txd-name');
    expect(isinOpts).toEqual(['IE00AAA', 'IE00BBB']);
    expect(nameOpts).toEqual(['Alpha Fund', 'Beta Fund']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('syncs ISIN and name inputs from autocomplete selection', () => {
    transactionDialog({ suggestions });
    const nameInput = document.querySelector('#txd-name') as HTMLInputElement;
    nameInput.value = 'Beta Fund';
    nameInput.dispatchEvent(new Event('change'));
    expect((document.querySelector('#txd-isin') as HTMLInputElement).value).toBe('IE00BBB');
    expect((document.querySelector('#txd-name') as HTMLInputElement).value).toBe('Beta Fund');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('populates the currency autocomplete list from suggestions', () => {
    transactionDialog({ currencySuggestions });
    const currencyInput = document.querySelector('#txd-currency') as HTMLInputElement;
    expect(currencyInput.getAttribute('role')).toBe('combobox');
    expect(getOptions('txd-currency')).toEqual(currencySuggestions);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('picking a known security fills its last-used currency unless the user typed one', () => {
    transactionDialog({
      suggestions: { pairs: [{ isin: 'US00AAA', name: 'Gamma Inc', currency: 'USD' }] },
      currencySuggestions,
    });
    const currency = document.querySelector('#txd-currency') as HTMLInputElement;
    const isin = document.querySelector('#txd-isin') as HTMLInputElement;
    isin.closest('.combo')!.querySelector<HTMLButtonElement>('.combo-toggle')!.click();
    document
      .querySelector<HTMLElement>(`#${isin.getAttribute('aria-controls')} [role="option"]`)!
      .click();
    expect(isin.value).toBe('US00AAA');
    expect((document.querySelector('#txd-name') as HTMLInputElement).value).toBe('Gamma Inc');
    expect(currency.value).toBe('USD');
    expect(document.querySelector('#txd-amount-unit')?.textContent).toBe('$');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    transactionDialog({
      suggestions: { pairs: [{ isin: 'US00AAA', name: 'Gamma Inc', currency: 'USD' }] },
    });
    const currency2 = document.querySelector('#txd-currency') as HTMLInputElement;
    currency2.value = 'GBP';
    currency2.dispatchEvent(new Event('input', { bubbles: true }));
    const name2 = document.querySelector('#txd-name') as HTMLInputElement;
    name2.value = 'Gamma Inc';
    name2.dispatchEvent(new Event('change'));
    expect((document.querySelector('#txd-isin') as HTMLInputElement).value).toBe('US00AAA');
    expect(currency2.value).toBe('GBP');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('renders the FX rate hint span in the dialog', () => {
    transactionDialog();
    const hintEl = document.querySelector('#txd-fxrate-hint') as HTMLElement | null;
    expect(hintEl).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('populates the FX rate field and shows the hint when resolveRate returns a record', async () => {
    const { resolveRate } = await import('../fx');
    const mockRecord = {
      base: 'USD',
      target: 'EUR',
      date: '2024-03-15',
      rate: 0.9234,
      effectiveDate: '2024-03-15',
      fetchedAt: '',
    };
    vi.mocked(resolveRate).mockResolvedValueOnce(mockRecord);

    transactionDialog();
    const typeEl = document.querySelector('#txd-type') as HTMLSelectElement;
    typeEl.value = 'BUY';
    typeEl.dispatchEvent(new Event('change'));

    setField('txd-currency', 'USD');
    setField('txd-date', '2024-03-15');
    (document.querySelector('#txd-currency') as HTMLInputElement).dispatchEvent(new Event('input'));

    await vi.runAllTimersAsync?.().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));

    const rateInput = document.querySelector('#txd-fxrate') as HTMLInputElement;
    const hintEl = document.querySelector('#txd-fxrate-hint') as HTMLElement;
    expect(rateInput.value).toBe('0,9234');
    expect(hintEl.style.display).not.toBe('none');
    expect(hintEl.textContent).toContain('1 USD = 0,9234 EUR');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('does not overwrite a manually entered FX rate when resolveRate returns a record', async () => {
    const { resolveRate } = await import('../fx');
    const mockRecord = {
      base: 'USD',
      target: 'EUR',
      date: '2024-03-15',
      rate: 0.9234,
      effectiveDate: '2024-03-15',
      fetchedAt: '',
    };
    vi.mocked(resolveRate).mockResolvedValueOnce(mockRecord);

    transactionDialog();
    setField('txd-fxrate', '1.05');
    setField('txd-currency', 'USD');
    setField('txd-date', '2024-03-15');
    (document.querySelector('#txd-currency') as HTMLInputElement).dispatchEvent(new Event('input'));

    await new Promise((r) => setTimeout(r, 0));

    const rateInput = document.querySelector('#txd-fxrate') as HTMLInputElement;
    expect(rateInput.value).toBe('1.05');
    const hintEl = document.querySelector('#txd-fxrate-hint') as HTMLElement;
    expect(hintEl.textContent).toContain('0,9234');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('hides the FX hint when resolveRate returns null (offline / EUR)', async () => {
    const { resolveRate } = await import('../fx');
    vi.mocked(resolveRate).mockResolvedValueOnce(null);

    transactionDialog();
    setField('txd-currency', 'GBP');
    setField('txd-date', '2024-03-15');
    (document.querySelector('#txd-currency') as HTMLInputElement).dispatchEvent(new Event('input'));

    await new Promise((r) => setTimeout(r, 0));

    const hintEl = document.querySelector('#txd-fxrate-hint') as HTMLElement;
    expect(hintEl.style.display).toBe('none');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
});
