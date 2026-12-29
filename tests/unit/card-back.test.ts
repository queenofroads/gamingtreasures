import { beforeEach, describe, expect, it, vi } from 'vitest';
import { showCardBack } from '../../src/table/cardBack';

const kept = new Map<string, string>();
let shown: string | null;

beforeEach(() => {
  kept.clear();
  shown = null;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.stubGlobal('document', {
    getElementById: (id: string) =>
      id === 'card-back-shown'
        ? { setAttribute: (name: string, value: string) => name === 'href' && (shown = value) }
        : null,
  });
});

/** Which drawing a page shows, with these texts in storage. */
function back(gift?: string, choice?: string) {
  if (gift !== undefined) kept.set('gt:setting:golden-chest', gift);
  if (choice !== undefined) kept.set('gt:setting:card-back', choice);
  showCardBack();
  return shown;
}

const PLAIN = '#card-back-plain';
const GOLDEN = '#card-back-golden';

describe('the card back', () => {
  it('is plain until the gift is unlocked, whatever is chosen', () => {
    expect(back()).toBe(PLAIN);
    expect(back(undefined, '"golden"')).toBe(PLAIN);
    expect(back('false', '"golden"')).toBe(PLAIN);
  });

  it('is golden once the gift is unlocked', () => {
    expect(back('true')).toBe(GOLDEN);
  });

  it('stays as chosen once unlocked', () => {
    expect(back('true', '"plain"')).toBe(PLAIN);
    expect(back('true', '"golden"')).toBe(GOLDEN);
  });

  it.each(['"true"', '1', '{}', 'null', 'not json', ''])('stays plain when the gift is stored as %j', (gift) => {
    expect(back(gift, '"golden"')).toBe(PLAIN);
  });

  it.each(['"blue"', '1', 'null', '["plain"]', 'not json', ''])('is golden when the choice is stored as %j', (choice) => {
    expect(back('true', choice)).toBe(GOLDEN);
  });

  it('does nothing on a page without the pack', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    expect(() => showCardBack()).not.toThrow();
  });
});
