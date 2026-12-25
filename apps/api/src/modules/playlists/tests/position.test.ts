import { describe, expect, it } from 'vitest';
import { positionBetween } from '../domain/position.js';

describe('fractional positions', () => {
  it('500 tracks appended one by one stay in order and short', () => {
    const positions: string[] = [];
    for (let index = 0; index < 500; index += 1) positions.push(positionBetween(positions.at(-1) ?? null, null));
    expect(positions.toSorted()).toEqual(positions);
    expect(new Set(positions).size).toBe(500);
    expect(Math.max(...positions.map(({ length }) => length))).toBeLessThan(20);
  });

  it('there is always room at the start, and between any two neighbours', () => {
    const positions = [positionBetween(null, null)];
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    for (let index = 0; index < 2000; index += 1) {
      const at = index % 3 === 0 ? 0 : random(positions.length + 1);
      const position = positionBetween(positions[at - 1] ?? null, positions[at] ?? null);
      expect(position).toMatch(/^[0-9A-Za-z]*[1-9A-Za-z]$/);
      positions.splice(at, 0, position);
    }
    expect(positions.toSorted()).toEqual(positions);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it('refuses neighbours that are out of order', () => {
    expect(() => positionBetween('b', 'a')).toThrow(RangeError);
    expect(() => positionBetween('a', 'a')).toThrow(RangeError);
  });
});
