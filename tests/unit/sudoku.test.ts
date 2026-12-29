import { describe, expect, it } from 'vitest';
import {
  CLUES,
  conflicts,
  countSolutions,
  createPuzzle,
  isSudokuState,
  solve,
  sudoku,
  type Move,
  type SudokuLevel,
  type SudokuState,
} from '../../src/games/sudoku/engine';
import { createRandom } from '../../src/lib/random';

const LEVELS: SudokuLevel[] = ['easy', 'medium', 'hard'];
const deal = (seed = 1, level: SudokuLevel = 'easy') => sudoku.create(seed, { level });
const clues = (grid: number[]) => grid.filter(Boolean).length;
const set = (cell: number, value: number): Move => ({ type: 'set', cell, value });
const note = (cell: number, value: number): Move => ({ type: 'note', cell, value });
const clear = (cell: number): Move => ({ type: 'clear', cell });
const illegal = (s: SudokuState, m: Move) => expect(sudoku.apply(s, m)).toBe(s);

const units = () => {
  const list: number[][] = [];
  for (let i = 0; i < 9; i++) {
    list.push([...Array(9)].map((_, j) => i * 9 + j));
    list.push([...Array(9)].map((_, j) => j * 9 + i));
    list.push([...Array(9)].map((_, j) => (Math.floor(i / 3) * 3 + Math.floor(j / 3)) * 9 + (i % 3) * 3 + (j % 3)));
  }
  return list;
};

function checkPuzzle(givens: number[], level: SudokuLevel) {
  expect(givens).toHaveLength(81);
  expect(clues(givens)).toBeGreaterThanOrEqual(CLUES[level][0]);
  expect(clues(givens)).toBeLessThanOrEqual(CLUES[level][1]);
  expect(countSolutions(givens)).toBe(1);
  const solution = solve(givens)!;
  for (const unit of units()) {
    expect(new Set(unit.map((c) => solution[c])).size).toBe(9);
  }
  givens.forEach((v, c) => v && expect(solution[c]).toBe(v));
}

const firstEmpty = (s: SudokuState, after = -1) => s.givens.findIndex((v, c) => c > after && !v);
const peersOf = (cell: number) => [...new Set(units().filter((u) => u.includes(cell)).flat())].filter((c) => c !== cell);

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('solver', () => {
  it('counts no, one or several solutions', () => {
    const empty = new Array(81).fill(0);
    expect(countSolutions(empty)).toBe(2);
    expect(solve(empty)).not.toBeNull();
    const clash = [5, 5, ...new Array(79).fill(0)];
    expect(countSolutions(clash)).toBe(0);
    expect(solve(clash)).toBeNull();
    // No clash, but the first cell can take nothing.
    const dead = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...new Array(71).fill(0)];
    expect(countSolutions(dead)).toBe(0);
  });
});

describe('create', () => {
  it.each(LEVELS)('makes single-solution %s puzzles for 120 seeds, each under a second', (level) => {
    let slowest = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const start = performance.now();
      const s = deal(seed, level);
      slowest = Math.max(slowest, performance.now() - start);
      checkPuzzle(s.givens, level);
      expect(s.values).toEqual(s.givens);
      expect(s.notes.every((n) => n.length === 0)).toBe(true);
    }
    console.log(`sudoku ${level}: slowest creation ${slowest.toFixed(0)} ms`);
    expect(slowest).toBeLessThan(1000);
  }, 30_000);

  it.each(LEVELS)('still makes a sound %s puzzle when digging gets no attempts', (level) => {
    const made = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const givens = createPuzzle(createRandom(seed), level, 0);
      checkPuzzle(givens, level);
      made.add(givens.join(''));
    }
    expect(made.size).toBe(100);
  });

  it('is repeatable for a seed', () => {
    expect(deal(7, 'hard')).toEqual(deal(7, 'hard'));
    expect(deal(7).givens).not.toEqual(deal(8).givens);
  });

  it.each([undefined, null, {}, { level: 'evil' }])('is easy for %j', (o) => {
    expect(sudoku.create(1, o).level).toBe('easy');
  });
});

describe('moves', () => {
  const s = deal(3);
  const cell = firstEmpty(s);
  const given = s.givens.findIndex(Boolean);

  it('sets and clears a number', () => {
    const next = sudoku.apply(s, set(cell, 4));
    expect(next.values[cell]).toBe(4);
    expect(next.moves).toBe(1);
    illegal(next, set(cell, 4));
    expect(sudoku.apply(next, clear(cell)).values[cell]).toBe(0);
    illegal(s, clear(cell));
  });

  it('cannot change a given', () => {
    illegal(s, set(given, (s.givens[given]! % 9) + 1));
    illegal(s, clear(given));
    illegal(s, note(given, 1));
  });

  it.each([0, 10, 1.5, NaN])('refuses the value %s', (value) => {
    illegal(s, set(cell, value));
    illegal(s, note(cell, value));
  });

  it.each([-1, 81, 0.5])('refuses the cell %s', (c) => {
    illegal(s, set(c, 1));
    illegal(s, clear(c));
    illegal(s, note(c, 1));
  });

  it('toggles notes in order, only on empty cells', () => {
    const two = sudoku.apply(sudoku.apply(s, note(cell, 7)), note(cell, 2));
    expect(two.notes[cell]).toEqual([2, 7]);
    expect(sudoku.apply(two, note(cell, 2)).notes[cell]).toEqual([7]);
    expect(sudoku.apply(two, clear(cell)).notes[cell]).toEqual([]);
    illegal(sudoku.apply(s, set(cell, 1)), note(cell, 2));
  });

  it('clears the note from the row, column and box when a number is set', () => {
    const peers = peersOf(cell).filter((c) => !s.givens[c]);
    const far = s.givens.findIndex((v, c) => !v && c !== cell && !peersOf(cell).includes(c));
    let next = s;
    for (const c of [cell, far, ...peers]) next = sudoku.apply(sudoku.apply(next, note(c, 5)), note(c, 6));
    next = sudoku.apply(next, set(cell, 5));
    expect(next.notes[cell]).toEqual([]);
    for (const c of peers) expect(next.notes[c]).toEqual([6]);
    expect(next.notes[far]).toEqual([5, 6]);
  });
});

describe('conflicts and winning', () => {
  it('lists every cell in a clash', () => {
    const s = deal(3);
    expect(conflicts(s)).toEqual([]);
    const cell = firstEmpty(s);
    const other = peersOf(cell).find((c) => s.givens[c])!;
    const next = sudoku.apply(s, set(cell, s.givens[other]!));
    expect(conflicts(next)).toContain(cell);
    expect(conflicts(next)).toContain(other);
  });

  it('is won when the grid is complete and clean, and then stops', () => {
    let s = deal(3);
    const solution = solve(s.givens)!;
    const last = s.givens.lastIndexOf(0);
    for (let c = 0; c < 81; c++) if (!s.givens[c] && c !== last) s = sudoku.apply(s, set(c, solution[c]!));
    expect(sudoku.result(s)).toBe('playing');
    const wrong = sudoku.apply(s, set(last, (solution[last]! % 9) + 1));
    expect(sudoku.result(wrong)).toBe('playing');
    const won = sudoku.apply(wrong, set(last, solution[last]!));
    expect(sudoku.result(won)).toBe('won');
    expect(sudoku.legalMoves(won)).toEqual([]);
    illegal(won, clear(last));
    expect(isSudokuState(won)).toBe(true);
  });
});

describe('random play', () => {
  const all: Move[] = [...Array(81)].flatMap((_, c) => [
    clear(c),
    ...[...Array(9)].flatMap((_, v) => [set(c, v + 1), note(c, v + 1)]),
  ]);

  it('keeps legalMoves and apply in agreement and every state valid', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(deal(seed, LEVELS[seed % 3]));
      for (let step = 0; step < 100; step++) {
        const moves = sudoku.legalMoves(s);
        if (step % 25 === 0) {
          const changing = all.filter((m) => sudoku.apply(s, m) !== s);
          expect(moves.map((m) => JSON.stringify(m)).sort()).toEqual(
            changing.map((m) => JSON.stringify(m)).sort(),
          );
        }
        const next = sudoku.apply(s, moves[Math.floor(random() * moves.length)]!);
        expect(next).not.toBe(s);
        s = deepFreeze(next);
      }
      expect(isSudokuState(JSON.parse(JSON.stringify(s)))).toBe(true);
    }
  });
});

describe('isSudokuState', () => {
  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (v) => {
    expect(isSudokuState(v)).toBe(false);
  });

  it('rejects givens in range that allow more than one solution', () => {
    const s = deal(3, 'hard');
    const solution = solve(s.givens)!;
    // Move one clue elsewhere until the count of solutions is no longer one.
    for (const from of s.givens.flatMap((v, c) => (v ? [c] : []))) {
      for (const to of s.givens.flatMap((v, c) => (v ? [] : [c]))) {
        const givens = [...s.givens];
        givens[from] = 0;
        givens[to] = solution[to]!;
        if (countSolutions(givens) === 1) continue;
        expect(isSudokuState({ ...s, givens, values: givens })).toBe(false);
        return;
      }
    }
    throw new Error('no such move of a clue');
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown level', (s) => (s.level = 'evil')],
    ['a short grid', (s) => s.values.pop()],
    ['a hole', (s) => (s.values = new Array(81))],
    ['a value of 10', (s) => (s.values[s.givens.indexOf(0)] = 10)],
    ['a changed given', (s) => (s.values[s.givens.findIndex(Boolean)] = 0)],
    ['too few givens', (s) => s.givens.fill(0)],
    ['missing notes', (s) => delete s.notes],
    ['a note that is not a list', (s) => (s.notes[0] = null)],
    ['a note of 0', (s) => (s.notes[s.givens.indexOf(0)] = [0])],
    ['unsorted notes', (s) => (s.notes[s.givens.indexOf(0)] = [2, 1])],
    ['a repeated note', (s) => (s.notes[s.givens.indexOf(0)] = [2, 2])],
    ['notes on a filled cell', (s) => (s.notes[s.givens.findIndex(Boolean)] = [1])],
    ['negative moves', (s) => (s.moves = -1)],
  ])('rejects %s', (_, change) => {
    const s = JSON.parse(JSON.stringify(deal(3)));
    change(s);
    expect(isSudokuState(s)).toBe(false);
  });
});
