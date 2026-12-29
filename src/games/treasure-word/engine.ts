/**
 * Treasure Word rules. A state holds only the day and the guesses; the answer is looked up
 * from the day. The list of allowed guesses is handed in, so that words.ts can load on its
 * own: `const game = treasureWord((await import('./words')).WORDS)`.
 */
import type { Engine } from '../types';
import { ANSWERS } from './answers';

export const MAX_GUESSES = 7;
export const WORD_LENGTH = 6;

/** coin: right letter, right place. compass: in the word, but elsewhere. */
export type Mark = 'coin' | 'compass' | 'none';

export type Move = { type: 'guess'; word: string };

export interface TreasureWordState {
  day: number;
  guesses: string[];
}

/** The puzzle number for a date on the player's own calendar; 1 January 2027 is day 1. */
export function dayNumber(date: Date): number {
  // Both sides are read as UTC so that days lost or gained to daylight saving cannot show.
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day - Date.UTC(2027, 0, 1)) / 86_400_000) + 1;
}

export function wordForDay(day: number): string {
  const n = ANSWERS.length;
  return ANSWERS[(((day - 1) % n) + n) % n]!;
}

export function markGuess(guess: string, answer: string): Mark[] {
  const result: Mark[] = [...guess].map((c, i) => (c === answer[i] ? 'coin' : 'none'));
  // Answer letters not already matched in place, each good for one compass.
  const spare = [...answer].filter((_, i) => result[i] !== 'coin');
  [...guess].forEach((c, i) => {
    const at = spare.indexOf(c);
    if (result[i] === 'coin' || at < 0) return;
    result[i] = 'compass';
    spare.splice(at, 1);
  });
  return result;
}

/** The marks for every guess so far. */
export function marks(s: TreasureWordState): Mark[][] {
  const answer = wordForDay(s.day);
  return s.guesses.map((g) => markGuess(g, answer));
}

function result(s: TreasureWordState): 'playing' | 'won' | 'lost' {
  if (s.guesses.includes(wordForDay(s.day))) return 'won';
  return s.guesses.length >= MAX_GUESSES ? 'lost' : 'playing';
}

export function treasureWord(allowed: readonly string[]): Engine<TreasureWordState, Move> {
  const words = new Set(allowed);
  const fresh = (s: TreasureWordState, word: string) =>
    words.has(word) && !s.guesses.includes(word);
  return {
    version: 1,
    create(_seed, options) {
      const day = (options as { day?: unknown } | null | undefined)?.day;
      // A default would hand out some other day's word, the launch puzzle included.
      if (!Number.isSafeInteger(day)) {
        throw new Error(`Treasure Word needs options.day as a whole number, not ${String(day)}`);
      }
      return { day: day as number, guesses: [] };
    },
    legalMoves: (s) =>
      result(s) === 'playing'
        ? allowed.filter((w) => fresh(s, w)).map((word) => ({ type: 'guess', word }))
        : [],
    apply: (s, m) =>
      m.type === 'guess' && result(s) === 'playing' && fresh(s, m.word)
        ? { ...s, guesses: [...s.guesses, m.word] }
        : s,
    result,
  };
}

/** Plain characters: a coin, a compass star and an empty spot. */
const SYMBOLS: Record<Mark, string> = { coin: '\u25CF', compass: '\u2726', none: '\u00B7' };

/** The calendar date of a puzzle, such as "3 January 2027". */
export function dateOfDay(day: number, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(Date.UTC(2027, 0, day)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...options,
    timeZone: 'UTC',
  });
}

/** A result to share: the date, how it went and the marks, with no letters. */
export function shareText(s: TreasureWordState, day: number): string {
  const n = s.guesses.length;
  const outcome = {
    won: `Found on dig ${n} of ${MAX_GUESSES}`,
    lost: `Still buried after ${n} digs`,
    playing: `${n} of ${MAX_GUESSES} digs so far`,
  }[result(s)];
  const rows = marks(s).map((row) => row.map((m) => SYMBOLS[m]).join(' '));
  return [`Treasure Word, ${dateOfDay(day)}`, outcome, ...rows].join('\n');
}

/**
 * Checks data of unknown origin, such as a saved game, before it is played. Guesses are not
 * looked up in the word list, so a later change to the list cannot spoil a saved day.
 */
export function isTreasureWordState(d: unknown): d is TreasureWordState {
  if (typeof d !== 'object' || d === null) return false;
  const { day, guesses } = d as Record<string, unknown>;
  if (!Number.isSafeInteger(day) || !Array.isArray(guesses) || guesses.length > MAX_GUESSES) {
    return false;
  }
  // Array.from turns holes into undefined, so a sparse array cannot slip past `every`.
  const list: unknown[] = Array.from(guesses);
  if (!list.every((g) => typeof g === 'string' && /^[a-z]{6}$/.test(g))) return false;
  if (new Set(list).size !== list.length) return false;
  const found = list.indexOf(wordForDay(day as number));
  return found < 0 || found === list.length - 1;
}
