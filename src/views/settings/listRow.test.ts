// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { closedLast, listHeaderHtml, listRowHtml } from './listRow';

const render = (row: Parameters<typeof listRowHtml>[0]) => {
  const host = document.createElement('div');
  host.innerHTML = listRowHtml(row, {}, 0, 'hold', 'holding', 'settings-hold-row');
  return host;
};

describe('listRowHtml', () => {
  it('keeps the name alone in the title and escapes text', () => {
    const host = render({ name: 'A <b>', cols: ['', '', ''] });
    expect(host.querySelector('.settings-item-title')!.textContent).toBe('A <b>');
    expect(host.querySelector('b')).toBeNull();
  });

  it('shows the status once per layout and falls back to the type on a phone', () => {
    const withNote = render({ name: 'x', cols: ['a', 'b', 'c'], note: 'Closed', fallback: 'Fund' });
    expect(withNote.querySelector('.row-d')!.textContent).toBe('Closed');
    expect(withNote.querySelector('.row-m')!.textContent).toBe('Closed');
    const without = render({ name: 'x', cols: ['a', 'b', 'c'], fallback: 'Fund' });
    expect(without.querySelector('.row-d')).toBeNull();
    expect(without.querySelector('.row-m')!.textContent).toBe('Fund');
  });

  it('lets the phone line differ from the note', () => {
    const host = render({ name: 'x', cols: ['', '', ''], note: 'Closed', mobileNote: '' });
    expect(host.querySelector('.row-note.row-d')?.textContent).toBe('Closed');
    expect(host.querySelector('.row-note.row-m')).toBeNull();
  });

  it('marks warnings and negative figures', () => {
    const host = render({
      name: 'x',
      cols: ['', '', ''],
      primary: '-5 €',
      note: 'Matured',
      warn: true,
      negative: true,
    });
    expect(host.querySelector('.row-note.row-warn')).not.toBeNull();
    expect(host.querySelector('.settings-item-fact.neg')).not.toBeNull();
  });
});

describe('closed items', () => {
  it('dims a closed row', () => {
    const host = render({ name: 'x', cols: ['', '', ''], closed: true });
    expect(host.querySelector('.settings-item.row-closed')).not.toBeNull();
  });

  it('puts closed items last and keeps each group in order', () => {
    expect(closedLast([1, 2, 3, 4, 5], (n) => n % 2 === 0)).toEqual([1, 3, 5, 2, 4]);
  });
});

describe('listHeaderHtml', () => {
  it('renders one cell per column plus the actions slot', () => {
    const host = document.createElement('div');
    host.innerHTML = listHeaderHtml(['Name', 'ISIN', 'Type', 'Details', 'Target']);
    expect(host.querySelectorAll('.settings-list-head > span')).toHaveLength(6);
  });
});
