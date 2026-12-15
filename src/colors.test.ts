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

  it('stays clear of colours that are close, not only identical', () => {
    const blue = '#4c88d3';
    const picked = nextColor([blue, blue, blue]);
    const [pr, pg, pb] = [1, 3, 5].map((i) => parseInt(picked.slice(i, i + 2), 16));
    const [br, bg, bb] = [0x4c, 0x88, 0xd3];
    expect(Math.hypot(pr! - br, pg! - bg, pb! - bb)).toBeGreaterThan(90);
  });
});
