import { describe, expect, it } from 'vitest';
import { createRandom, shuffle } from '../../src/lib/random';

const take = (seed: number, count: number) => {
  const random = createRandom(seed);
  return Array.from({ length: count }, random);
};

describe('createRandom', () => {
  it('repeats the same sequence for the same seed', () => {
    expect(take(7, 20)).toEqual(take(7, 20));
  });

  it('gives a different sequence for a different seed', () => {
    expect(take(7, 20)).not.toEqual(take(8, 20));
  });

  it('stays at least 0 and below 1', () => {
    const values = take(12345, 10_000);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
  });
});

describe('shuffle', () => {
  const items = [1, 2, 3, 4, 5];

  it('gives the same order for the same seed', () => {
    expect(shuffle(items, createRandom(7))).toEqual(shuffle(items, createRandom(7)));
  });

  it('keeps giving the same deal for a seed', () => {
    expect(shuffle(items, createRandom(7))).toEqual([4, 2, 3, 5, 1]);
  });

  it('keeps every item exactly once', () => {
    expect([...shuffle(items, createRandom(7))].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('returns a new array and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5];
    const output = shuffle(input, createRandom(7));
    expect(output).not.toBe(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it('can put any item in any position', () => {
    const seen = items.map(() => new Set<number>());
    for (let seed = 0; seed < 200; seed++) {
      shuffle(items, createRandom(seed)).forEach((item, i) => seen[i]!.add(item));
    }
    expect(seen.map((s) => s.size)).toEqual([5, 5, 5, 5, 5]);
  });
});
