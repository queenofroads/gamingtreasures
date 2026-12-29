import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setSetting } from '../../src/lib/storage';
import { readChoice } from '../../src/table/Choice';

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});

describe('a stored choice', () => {
  it('is the fallback until something is chosen', () => {
    expect(readChoice('draw', [1, 3], 1)).toBe(1);
  });

  it('is what was chosen', () => {
    setSetting('draw', 3);
    expect(readChoice('draw', [1, 3], 1)).toBe(3);
    setSetting('level', 'hard');
    expect(readChoice('level', ['easy', 'hard'], 'easy')).toBe('hard');
  });

  it.each(['3', 2, null, [3], { draw: 3 }, true])('is the fallback when %j is stored', (stored) => {
    setSetting('draw', stored);
    expect(readChoice('draw', [1, 3], 1)).toBe(1);
  });
});
