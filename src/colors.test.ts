import { describe, expect, it } from 'vitest';
import { nextColor } from './colors';

describe('nextColor', () => {
  it('gives each added item a colour no other item has', () => {
    const used: string[] = [];
    for (let i = 0; i < 20; i++) used.push(nextColor(used));
    expect(new Set(used).size).toBe(20);
    expect(used.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
  });

  it('keeps skipping colours that are taken', () => {
    const first = nextColor([]);
    expect(nextColor([first.toUpperCase()])).not.toBe(first);
  });
});
