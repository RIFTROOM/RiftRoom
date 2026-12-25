import { describe, expect, it } from 'vitest';
import { dailyPick } from '../domain/daily-pick';
import { lineAt } from '../domain/lyrics';

describe('dailyPick', () => {
  const items = [...'abcdefghij'];
  it('is the same all day, different entries, and changes from day to day', () => {
    const today = dailyPick(items, 3, '2026-12-25');
    expect(dailyPick(items, 3, '2026-12-25')).toEqual(today);
    expect(new Set(today).size).toBe(3);
    const days = Array.from({ length: 14 }, (_, day) => dailyPick(items, 3, `2026-12-${day + 10}`).join(''));
    expect(new Set(days).size).toBeGreaterThan(8);
  });
  it('a short list is given whole', () => {
    expect(dailyPick(['a'], 3, 'x')).toEqual(['a']);
    expect(dailyPick([], 3, 'x')).toEqual([]);
  });
});

describe('lineAt', () => {
  const lines = [
    { startMs: 1_000, text: 'a' },
    { startMs: 5_000, text: 'b' },
  ];
  it('is the last line that has begun', () => {
    expect([0, 1_000, 4_999, 5_000, 99_000].map((position) => lineAt({ synced: true, lines }, position))).toEqual([-1, 0, 0, 1, 1]);
    expect(lineAt({ synced: false, lines }, 5_000)).toBe(-1);
  });
});
