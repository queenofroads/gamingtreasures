/** Hangman rules: each wrong letter takes on more water, and the sixth sinks the raft. */
import { createRandom } from '../../lib/random';
import type { Engine } from '../types';
import { CATEGORIES } from './words';

export const MAX_WRONG = 6;

export type Move = { type: 'guess'; letter: string };

export interface HangmanState {
  category: string;
  /** Small letters, with single spaces between the words of a phrase. */
  word: string;
  /** Every letter tried, in order. */
  guesses: string[];
}

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const ENTRIES = CATEGORIES.flatMap((c) => c.words.map((word) => ({ category: c.name, word })));

/** `options.recent` lists words played lately, newest last. */
function create(seed: number, options: unknown): HangmanState {
  const given = (options as { recent?: unknown } | null | undefined)?.recent;
  const recent: unknown[] = Array.isArray(given) ? given : [];
  // Later entries overwrite earlier ones, leaving each word's latest use. -1 is never used.
  const lastUse = new Map(recent.map((word, i) => [word, i]));
  const age = (word: string) => lastUse.get(word) ?? -1;
  let choices = ENTRIES.filter((e) => age(e.word) < 0);
  if (!choices.length) {
    // All have been played: take from the quarter left alone the longest.
    const oldest = [...ENTRIES].sort((a, b) => age(a.word) - age(b.word));
    choices = oldest.slice(0, Math.ceil(ENTRIES.length / 4));
  }
  const { category, word } = choices[Math.floor(createRandom(seed)() * choices.length)]!;
  return { category, word, guesses: [] };
}

export function wrongGuesses(s: HangmanState): string[] {
  return s.guesses.filter((l) => !s.word.includes(l));
}

/** One item per character of the word: the character if it shows, otherwise null. */
export function maskedWord(s: HangmanState): (string | null)[] {
  return [...s.word].map((c) => (c === ' ' || s.guesses.includes(c) ? c : null));
}

function result(s: HangmanState): 'playing' | 'won' | 'lost' {
  if (wrongGuesses(s).length >= MAX_WRONG) return 'lost';
  return maskedWord(s).includes(null) ? 'playing' : 'won';
}

const canGuess = (s: HangmanState, letter: string) =>
  LETTERS.includes(letter) && !s.guesses.includes(letter) && result(s) === 'playing';

export const hangman: Engine<HangmanState, Move> = {
  version: 1,
  create,
  legalMoves: (s) =>
    LETTERS.filter((l) => canGuess(s, l)).map((letter) => ({ type: 'guess', letter })),
  apply: (s, m) =>
    m.type === 'guess' && canGuess(s, m.letter) ? { ...s, guesses: [...s.guesses, m.letter] } : s,
  result,
};

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isHangmanState(d: unknown): d is HangmanState {
  if (typeof d !== 'object' || d === null) return false;
  const { category, word, guesses } = d as Record<string, unknown>;
  if (!ENTRIES.some((e) => e.category === category && e.word === word)) return false;
  if (!Array.isArray(guesses)) return false;

  // Replaying the guesses refuses repeats, holes and anything after the game ended.
  let replay: HangmanState = { category: category as string, word: word as string, guesses: [] };
  for (const letter of guesses) {
    if (typeof letter !== 'string' || !canGuess(replay, letter)) return false;
    replay = { ...replay, guesses: [...replay.guesses, letter] };
  }
  return true;
}
