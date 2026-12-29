import { describe, expect, it } from 'vitest';
import {
  hangman,
  isHangmanState,
  maskedWord,
  MAX_WRONG,
  wrongGuesses,
  type HangmanState,
  type Move,
} from '../../src/games/hangman/engine';
import { CATEGORIES } from '../../src/games/hangman/words';
import { createRandom } from '../../src/lib/random';

const ALL = CATEGORIES.flatMap((c) => c.words);
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const guess = (letter: string): Move => ({ type: 'guess', letter });
const play = (s: HangmanState, letters: string) =>
  [...letters].reduce((state, l) => hangman.apply(state, guess(l)), s);
const fixed: HangmanState = { category: CATEGORIES[0]!.name, word: 'sea turtle', guesses: [] };
const illegal = (s: HangmanState, m: Move) => expect(hangman.apply(s, m)).toBe(s);

describe('word lists', () => {
  it('has at least 300 words in at least 6 categories, none twice', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(6);
    expect(ALL.length).toBeGreaterThanOrEqual(300);
    expect(new Set(ALL).size).toBe(ALL.length);
    expect(new Set(CATEGORIES.map((c) => c.name)).size).toBe(CATEGORIES.length);
  });

  it('uses only small letters and single spaces', () => {
    for (const word of ALL) expect(word).toMatch(/^[a-z]+( [a-z]+)*$/);
  });
});

describe('create', () => {
  it('picks a word from the category it names', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = hangman.create(seed, undefined);
      expect(CATEGORIES.find((c) => c.name === s.category)!.words).toContain(s.word);
      expect(s.guesses).toEqual([]);
    }
    expect(hangman.create(5, {})).toEqual(hangman.create(5, {}));
  });

  it('avoids the recent words', () => {
    const left = ALL.slice(-3);
    const recent = ALL.slice(0, -3);
    for (let seed = 1; seed <= 50; seed++) {
      expect(left).toContain(hangman.create(seed, { recent }).word);
    }
  });

  it('keeps long apart the repeats of a history that is never trimmed', () => {
    const history: string[] = [];
    for (let seed = 1; seed <= ALL.length * 4; seed++) {
      const { word } = hangman.create(seed, { recent: history });
      const last = history.lastIndexOf(word);
      if (last >= 0) expect(history.length - last).toBeGreaterThan(ALL.length / 2);
      history.push(word);
    }
    expect(new Set(history.slice(0, ALL.length)).size).toBe(ALL.length);
  });

  it('chooses among several of the longest unused once all are used', () => {
    const picked = new Set<string>();
    for (let seed = 1; seed <= 500; seed++) picked.add(hangman.create(seed, { recent: ALL }).word);
    expect(picked.size).toBeGreaterThan(20);
    for (const word of picked) expect(ALL.indexOf(word)).toBeLessThan(ALL.length / 2);
  });

  it.each([null, { recent: 'cat' }, { recent: [1, null] }])('copes with options %j', (o) => {
    expect(ALL).toContain(hangman.create(1, o).word);
  });
});

describe('guessing', () => {
  it('shows spaces and guessed letters', () => {
    expect(maskedWord(fixed).join(',')).toBe(',,, ,,,,,,');
    expect(maskedWord(play(fixed, 't'))).toEqual([null, null, null, ' ', 't', null, null, 't', null, null]);
  });

  it('counts only wrong guesses', () => {
    const s = play(fixed, 'sxz');
    expect(s.guesses).toEqual(['s', 'x', 'z']);
    expect(wrongGuesses(s)).toEqual(['x', 'z']);
  });

  it.each(['s', 'S', '', 'ab', ' ', '1'])('refuses %j after s', (letter) => {
    illegal(play(fixed, 's'), guess(letter));
  });

  it('wins when every letter is found', () => {
    const s = play(fixed, 'seaturl');
    expect(hangman.result(s)).toBe('won');
    expect(maskedWord(s).join('')).toBe('sea turtle');
    expect(hangman.legalMoves(s)).toEqual([]);
    illegal(s, guess('z'));
  });

  it('loses at six wrong guesses', () => {
    expect(MAX_WRONG).toBe(6);
    const five = play(fixed, 'bcdfg');
    expect(hangman.result(five)).toBe('playing');
    const six = play(five, 'h');
    expect(hangman.result(six)).toBe('lost');
    expect(hangman.legalMoves(six)).toEqual([]);
    illegal(six, guess('s'));
  });
});

describe('random play', () => {
  it('keeps legalMoves and apply in agreement and every state valid', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const random = createRandom(seed);
      let s = hangman.create(seed, {});
      for (;;) {
        const moves = hangman.legalMoves(s);
        const changing = LETTERS.map(guess).filter((m) => hangman.apply(s, m) !== s);
        expect(moves).toEqual(changing);
        expect(isHangmanState(JSON.parse(JSON.stringify(s)))).toBe(true);
        if (!moves.length) break;
        const before = JSON.stringify(s);
        const next = hangman.apply(s, moves[Math.floor(random() * moves.length)]!);
        expect(JSON.stringify(s)).toBe(before);
        s = next;
      }
      expect(hangman.result(s)).not.toBe('playing');
    }
  });
});

describe('isHangmanState', () => {
  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (v) => {
    expect(isHangmanState(v)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown category', (s) => (s.category = 'Nonsense')],
    ['a word not in the list', (s) => (s.word = 'qqq')],
    ['a word from another category', (s) => (s.word = CATEGORIES[1]!.words[0])],
    ['guesses that are not a list', (s) => (s.guesses = 'abc')],
    ['a hole', (s) => (s.guesses = new Array(2))],
    ['a repeated guess', (s) => (s.guesses = ['a', 'a'])],
    ['a capital', (s) => (s.guesses = ['A'])],
    ['seven wrong guesses', (s) => (s.guesses = [...'bcdfghj'])],
    ['a guess after winning', (s) => (s.guesses = [...'seaturlz'])],
  ])('rejects %s', (_, change) => {
    const s = JSON.parse(JSON.stringify(fixed));
    change(s);
    expect(isHangmanState(s)).toBe(false);
  });
});
