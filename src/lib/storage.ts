/**
 * Saved games, statistics and settings, kept on this device.
 * Nothing here throws: storage may be blocked, full, missing (server build) or damaged.
 */

export type LoadResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'none' }
  /** Damaged or from an older version, so it was removed. */
  | { status: 'discarded' }
  /** From a newer version of the site than this page, so it was left alone. */
  | { status: 'newer' };

export type Stats = { played: number; won: number };

const GAME_PREFIX = 'gt:game:';
const gameKey = (slug: string) => `${GAME_PREFIX}${slug}`;
const statsKey = (slug: string) => `gt:stats:${slug}`;
const settingKey = (key: string) => `gt:setting:${key}`;

/**
 * Settings and statistics that could not be stored, as text, with what was stored at the time.
 * They last until the page is left.
 */
const unstored = new Map<string, { text: string; over: string | null | undefined }>();
/** The text of each saved game as this page last read or wrote it, null for none. */
const lastSeen = new Map<string, string | null>();

/** The stored text, null when there is none, or undefined when storage cannot be read. */
function look(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}
const read = (key: string): string | null => look(key) ?? null;

/** False when the value could not be stored. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Stores a setting or statistic, or keeps it in memory when that fails. */
function keep(key: string, value: unknown): void {
  if (write(key, value)) {
    unstored.delete(key);
    return;
  }
  try {
    unstored.set(key, { text: JSON.stringify(value), over: look(key) });
  } catch {
    // It cannot be written as text, so it cannot be kept either.
  }
}
/** What could not be stored counts until another page stores something newer. */
function recall(key: string): string | null {
  const held = unstored.get(key);
  return held && held.over === look(key) ? held.text : read(key);
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is unavailable, so there is nothing we can remove.
  }
}

/** The parsed value, or undefined when the text is not JSON. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * A page left open while the site is updated can meet saves it does not understand. They
 * belong to a newer page, so this one must not load, replace or remove them.
 */
function isNewer(text: string | null | undefined, version: number): boolean {
  const saved = parse(text ?? '');
  return isObject(saved) && typeof saved.version === 'number' && saved.version > version;
}

/**
 * False when the game could not be stored, or when a newer version of the site has a save.
 * A `finished` game loads like any other but is not listed by savedSlugs().
 */
export function saveGame<T>(slug: string, version: number, data: T, finished = false): boolean {
  if (isNewer(read(gameKey(slug)), version)) return false;
  const saved = write(gameKey(slug), {
    version,
    savedAt: Date.now(),
    data,
    ...(finished && { finished }),
  });
  if (saved) noteSave(slug);
  return saved;
}

function noteSave(slug: string): void {
  const text = look(gameKey(slug));
  if (text !== undefined) lastSeen.set(slug, text);
}

/**
 * Tells a game on screen that its save was changed by another page: a second tab, or a later
 * page that the visitor has left with the Back button. Every game needs this, or its next move
 * would overwrite the newer progress.
 *
 * `onChange` runs only when the save differs from what this page last loaded, saved or cleared,
 * so never for its own writes, nor when storage is blocked or full. Call loadGame in it: 'none'
 * means that the game was finished, dropped or taken back to its first deal elsewhere. Saves
 * from a newer `version` come and go unmentioned, as they were never this page's game.
 *
 * Start watching once the first game is on the table. Returns a function that stops.
 */
export function watchSave(slug: string, version: number, onChange: () => void): () => void {
  noteSave(slug);
  const check = () => {
    const text = look(gameKey(slug));
    const before = lastSeen.get(slug) ?? null;
    if (text === undefined || text === before) return;
    lastSeen.set(slug, text);
    if (isNewer(text, version) || (text === null && isNewer(before, version))) return;
    onChange();
  };
  const onPageShow = (event: PageTransitionEvent) => event.persisted && check();
  const onVisible = () => document.visibilityState === 'visible' && check();
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('storage', check);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('storage', check);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

export function loadGame<T>(
  slug: string,
  version: number,
  isValid: (d: unknown) => d is T,
): LoadResult<T> {
  noteSave(slug);
  const text = read(gameKey(slug));
  if (text === null) return { status: 'none' };
  if (isNewer(text, version)) return { status: 'newer' };

  const saved = parse(text);
  try {
    if (isObject(saved) && saved.version === version && isValid(saved.data)) {
      return { status: 'ok', data: saved.data };
    }
  } catch {
    // A validator that throws counts as failed validation.
  }
  clearGame(slug, version);
  return { status: 'discarded' };
}

export function clearGame(slug: string, version: number): void {
  if (isNewer(read(gameKey(slug)), version)) return;
  remove(gameKey(slug));
  noteSave(slug);
}

/** Slugs with a game to go on with, newest first. Finished and damaged ones are skipped, not removed. */
export function savedSlugs(): string[] {
  const found: { slug: string; savedAt: number }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(GAME_PREFIX)) continue;
      const saved = parse(read(key) ?? '');
      if (
        isObject(saved) &&
        typeof saved.version === 'number' &&
        typeof saved.savedAt === 'number' &&
        'data' in saved &&
        saved.finished !== true
      ) {
        found.push({ slug: key.slice(GAME_PREFIX.length), savedAt: saved.savedAt });
      }
    }
  } catch {
    return [];
  }
  return found.sort((a, b) => b.savedAt - a.savedAt).map((entry) => entry.slug);
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

export function getStats(slug: string): Stats {
  const stats = parse(recall(statsKey(slug)) ?? '');
  if (isObject(stats) && isCount(stats.played) && isCount(stats.won)) {
    return { played: stats.played, won: stats.won };
  }
  return { played: 0, won: 0 };
}

export function recordResult(slug: string, won: boolean): Stats {
  const before = getStats(slug);
  const after = { played: before.played + 1, won: before.won + (won ? 1 : 0) };
  keep(statsKey(slug), after);
  return after;
}

export function getSetting<T>(key: string, fallback: T): T {
  const text = recall(settingKey(key));
  if (text === null) return fallback;
  const value = parse(text);
  return value === undefined ? fallback : (value as T);
}

export function setSetting<T>(key: string, value: T): void {
  keep(settingKey(key), value);
}

/** True when this device's storage holds the setting, and not just this page's memory. */
export function isStored<T>(key: string, value: T): boolean {
  return read(settingKey(key)) === JSON.stringify(value);
}
