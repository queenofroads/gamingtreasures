import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Storage = typeof import('../../src/lib/storage');
let clearGame: Storage['clearGame'];
let getSetting: Storage['getSetting'];
let getStats: Storage['getStats'];
let loadGame: Storage['loadGame'];
let recordResult: Storage['recordResult'];
let saveGame: Storage['saveGame'];
let savedSlugs: Storage['savedSlugs'];
let setSetting: Storage['setSetting'];

class MemoryStorage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

type Data = { score: number };
const isData = (d: unknown): d is Data =>
  typeof d === 'object' && d !== null && typeof (d as Data).score === 'number';

let store: MemoryStorage;

beforeEach(async () => {
  store = new MemoryStorage();
  vi.stubGlobal('localStorage', store);
  // A fresh copy for each test, as for each page: it keeps in memory what could not be stored.
  vi.resetModules();
  ({ clearGame, getSetting, getStats, loadGame, recordResult, saveGame, savedSlugs, setSetting } =
    await import('../../src/lib/storage'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('saved games', () => {
  it('round trips a game', () => {
    expect(saveGame('solitaire', 1, { score: 7 })).toBe(true);
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'ok', data: { score: 7 } });
  });

  it('stores an envelope under gt:game:<slug>', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1234);
    saveGame('solitaire', 2, { score: 7 });
    expect(JSON.parse(store.getItem('gt:game:solitaire')!)).toEqual({
      version: 2,
      savedAt: 1234,
      data: { score: 7 },
    });
  });

  it('returns none when nothing is saved', () => {
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'none' });
  });

  it('clears a game', () => {
    saveGame('solitaire', 1, { score: 7 });
    clearGame('solitaire', 1);
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'none' });
  });

  it.each([
    ['malformed JSON', '{oops'],
    ['a non-object', 'null'],
    ['a wrong version', JSON.stringify({ version: 0, savedAt: 1, data: { score: 1 } })],
    ['failed validation', JSON.stringify({ version: 1, savedAt: 1, data: { score: 'x' } })],
  ])('discards and removes %s', (_name, raw) => {
    store.setItem('gt:game:solitaire', raw);
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'discarded' });
    expect(store.getItem('gt:game:solitaire')).toBeNull();
  });

  it('treats a throwing validator as failed validation', () => {
    saveGame('solitaire', 1, { score: 7 });
    const boom = (_d: unknown): _d is Data => {
      throw new Error('boom');
    };
    expect(loadGame('solitaire', 1, boom)).toEqual({ status: 'discarded' });
    expect(store.getItem('gt:game:solitaire')).toBeNull();
  });
});

describe('a save from a newer version of the site', () => {
  const NEWER = JSON.stringify({ version: 2, savedAt: 9, data: { shape: 'new' } });
  beforeEach(() => store.setItem('gt:game:solitaire', NEWER));
  afterEach(() => expect(store.getItem('gt:game:solitaire')).toBe(NEWER));

  it('is reported and left alone by a load', () => {
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'newer' });
  });
  it('is not overwritten', () => {
    expect(saveGame('solitaire', 1, { score: 7 })).toBe(false);
  });
  it('is not cleared', () => clearGame('solitaire', 1));
  it('is still listed', () => expect(savedSlugs()).toEqual(['solitaire']));
});

it('a newer version may replace and clear an older save', () => {
  saveGame('solitaire', 1, { score: 7 });
  expect(saveGame('solitaire', 2, { score: 8 })).toBe(true);
  clearGame('solitaire', 2);
  expect(store.getItem('gt:game:solitaire')).toBeNull();
});

describe('savedSlugs', () => {
  it('lists saved games newest first', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    saveGame('a', 1, {});
    vi.setSystemTime(3000);
    saveGame('b', 1, {});
    vi.setSystemTime(2000);
    saveGame('c', 1, {});
    expect(savedSlugs()).toEqual(['b', 'c', 'a']);
  });

  it('leaves out a finished game that is kept, which still loads', () => {
    saveGame('solitaire', 1, { score: 7 }, true);
    expect(savedSlugs()).toEqual([]);
    expect(JSON.parse(store.getItem('gt:game:solitaire')!).finished).toBe(true);
    expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'ok', data: { score: 7 } });
  });

  it('marks only a finished save, and lists one without the mark', () => {
    saveGame('a', 1, {}, false);
    saveGame('b', 1, {});
    store.setItem('gt:game:old', JSON.stringify({ version: 1, savedAt: 1, data: {} }));
    for (const slug of ['a', 'b']) {
      expect(Object.keys(JSON.parse(store.getItem(`gt:game:${slug}`)!))).toEqual(['version', 'savedAt', 'data']);
    }
    expect(savedSlugs().sort()).toEqual(['a', 'b', 'old']);
  });

  it('skips damaged entries and other keys without deleting them', () => {
    const others: [string, string][] = [
      ['gt:game:bad-json', '{oops'],
      ['gt:game:null', 'null'],
      ['gt:game:no-time', JSON.stringify({ version: 1, data: {} })],
      ['gt:game:no-version', JSON.stringify({ savedAt: 1, data: {} })],
      ['gt:game:no-data', JSON.stringify({ version: 1, savedAt: 1 })],
      ['gt:stats:solitaire', JSON.stringify({ played: 1, won: 0 })],
      ['other-site', JSON.stringify({ version: 1, savedAt: 9, data: {} })],
    ];
    for (const [key, value] of others) store.setItem(key, value);
    saveGame('solitaire', 1, {});
    expect(savedSlugs()).toEqual(['solitaire']);
    for (const [key, value] of others) expect(store.getItem(key)).toBe(value);
  });
});

describe('statistics', () => {
  it('adds up results per game', () => {
    expect(getStats('solitaire')).toEqual({ played: 0, won: 0 });
    expect(recordResult('solitaire', true)).toEqual({ played: 1, won: 1 });
    expect(recordResult('solitaire', false)).toEqual({ played: 2, won: 1 });
    expect(getStats('solitaire')).toEqual({ played: 2, won: 1 });
    expect(getStats('other')).toEqual({ played: 0, won: 0 });
    expect(store.getItem('gt:stats:solitaire')).not.toBeNull();
  });

  it.each([
    ['malformed JSON', '{oops'],
    ['null', 'null'],
    ['wrong types', JSON.stringify({ played: '3', won: 1 })],
    ['negative numbers', JSON.stringify({ played: 3, won: -1 })],
  ])('treats %s as zeros', (_name, raw) => {
    store.setItem('gt:stats:solitaire', raw);
    expect(getStats('solitaire')).toEqual({ played: 0, won: 0 });
    expect(recordResult('solitaire', true)).toEqual({ played: 1, won: 1 });
  });
});

describe('settings', () => {
  it('round trips a setting under gt:setting:<key>', () => {
    setSetting('draw', 3);
    expect(store.getItem('gt:setting:draw')).toBe('3');
    expect(getSetting('draw', 1)).toBe(3);
  });

  it('returns the fallback when missing or malformed', () => {
    expect(getSetting('draw', 1)).toBe(1);
    store.setItem('gt:setting:draw', '{oops');
    expect(getSetting('draw', 1)).toBe(1);
  });
});

function expectHarmless() {
  expect(saveGame('solitaire', 1, { score: 1 })).toBe(false);
  expect(loadGame('solitaire', 1, isData)).toEqual({ status: 'none' });
  expect(() => clearGame('solitaire', 1)).not.toThrow();
  expect(savedSlugs()).toEqual([]);
  expect(getStats('solitaire')).toEqual({ played: 0, won: 0 });
  expect(recordResult('solitaire', true)).toEqual({ played: 1, won: 1 });
  expect(getSetting('draw', 1)).toBe(1);
  expect(recordResult('solitaire', false)).toEqual({ played: 2, won: 1 });
  expect(getStats('solitaire')).toEqual({ played: 2, won: 1 });
  setSetting('draw', 3);
  expect(getSetting('draw', 1)).toBe(3);
}

describe('unavailable storage', () => {
  it('copes when reading the localStorage global throws', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      expectHarmless();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', original);
    }
  });

  it('copes when localStorage is undefined', () => {
    vi.stubGlobal('localStorage', undefined);
    expectHarmless();
  });

  it('copes when the quota is full', () => {
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(saveGame('solitaire', 1, { score: 1 })).toBe(false);
    expect(recordResult('solitaire', false)).toEqual({ played: 1, won: 0 });
  });

  it('goes by what could not be stored, not by what is still there, until storing works again', () => {
    setSetting('draw', 1);
    recordResult('solitaire', true);
    const setItem = store.setItem;
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    setSetting('draw', 3);
    expect(getSetting('draw', 1)).toBe(3);
    recordResult('solitaire', true);
    expect(getStats('solitaire')).toEqual({ played: 2, won: 2 });

    store.setItem = setItem;
    recordResult('solitaire', false);
    expect(JSON.parse(store.getItem('gt:stats:solitaire')!)).toEqual({ played: 3, won: 2 });
    setSetting('draw', 1);
    expect(getSetting('draw', 3)).toBe(1);
    // Nothing is held back any more, so a change made in another tab counts.
    store.setItem('gt:setting:draw', '3');
    expect(getSetting('draw', 1)).toBe(3);
  });

  it('prefers what another page has stored since a write failed', () => {
    setSetting('draw', 1);
    recordResult('solitaire', false);
    const setItem = store.setItem;
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    setSetting('draw', 3);
    recordResult('solitaire', false);
    store.setItem = setItem;
    store.setItem('gt:stats:solitaire', JSON.stringify({ played: 9, won: 4 }));
    store.setItem('gt:setting:draw', '1 ');
    expect(getStats('solitaire')).toEqual({ played: 9, won: 4 });
    expect(recordResult('solitaire', false)).toEqual({ played: 10, won: 4 });
    expect(getSetting('draw', 3)).toBe(1);
  });

  it('returns false for data that cannot be serialised', () => {
    const loop: { self?: unknown } = {};
    loop.self = loop;
    expect(saveGame('solitaire', 1, loop)).toBe(false);
    expect(() => setSetting('loop', loop)).not.toThrow();
  });
});
