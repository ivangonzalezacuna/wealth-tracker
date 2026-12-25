import { describe, expect, it } from 'vitest';
import { de } from './de';
import { en } from './en';
import { es } from './es';

/** Flattens a dictionary to path -> text; message functions are called with marker values. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function') return texts(node('1', '2', '3', '4', '5'), path);
  return Object.entries(node as object).flatMap(([key, value]) => texts(value, `${path}.${key}`));
}

/** Words that are the same, or the usual term, in that language. */
const ALLOWED: Record<string, string[]> = {
  de: [
    '(optional)',
    'AVD (Altersvorsorgedepot)',
    'Details',
    'Drawdown',
    'Format',
    'Future',
    'ISIN',
    'Inflation',
    'Knock-out',
    'Long',
    'Name',
    'Offline',
    'Option',
    'Plan',
    'Portfolio',
    'Region',
    'Short',
    'Start',
    'Status',
    'System',
    'TER',
    'in 1',
  ],
  es: [
    '1 extra',
    'AVD (Altersvorsorgedepot)',
    'Color',
    'Drawdown',
    'Error: 1',
    'Global',
    'ISIN',
    'No',
    'Plan',
    'Split',
    'TER',
    'Total',
    'Warrant',
    'pp',
  ],
};

describe.each([
  ['de', de],
  ['es', es],
])('%s messages', (lang, dictionary) => {
  it('differ from English except for listed words', () => {
    const english = new Map(texts(en));
    const same = texts(dictionary)
      .filter(([path, text]) => english.get(path) === text && /\p{L}{2}/u.test(text))
      .map(([, text]) => text);
    expect([...new Set(same)].sort()).toEqual(ALLOWED[lang]);
  });
});
