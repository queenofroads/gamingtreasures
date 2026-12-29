/** Sudoku rules and puzzle making. The 81 cells are numbered row by row; 0 means empty. */
import { createRandom, shuffle } from '../../lib/random';
import type { Engine } from '../types';

export type SudokuLevel = 'easy' | 'medium' | 'hard';

/** Fewest and most givens for each level. */
export const CLUES: Readonly<Record<SudokuLevel, readonly [number, number]>> = {
  easy: [40, 45],
  medium: [32, 36],
  hard: [26, 30],
};

export type Move =
  | { type: 'set'; cell: number; value: number }
  | { type: 'note'; cell: number; value: number }
  | { type: 'clear'; cell: number };

export interface SudokuState {
  level: SudokuLevel;
  givens: number[];
  /** Everything on the grid, givens included. */
  values: number[];
  /** Pencil marks per cell, ascending. */
  notes: number[][];
  moves: number;
}

const CELLS = 81;
const ALL = 0x3fe; // bits 1 to 9
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const INDEXES = Array.from({ length: CELLS }, (_, i) => i);

const rowOf = (c: number) => Math.floor(c / 9);
const colOf = (c: number) => c % 9;
const boxOf = (c: number) => Math.floor(rowOf(c) / 3) * 3 + Math.floor(colOf(c) / 3);
const PEERS = INDEXES.map((a) =>
  INDEXES.filter(
    (b) => a !== b && (rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b)),
  ),
);

const bitCount = (mask: number) => {
  let n = 0;
  for (; mask; mask &= mask - 1) n++;
  return n;
};

/**
 * Backtracking, always filling the most constrained cell next. Calls `found` for each
 * solution and stops when it returns true. `random` varies the order digits are tried.
 */
function search(grid: readonly number[], found: (g: number[]) => boolean, random?: () => number) {
  const g = [...grid];
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const toggle = (c: number, v: number) => {
    rows[rowOf(c)]! ^= 1 << v;
    cols[colOf(c)]! ^= 1 << v;
    boxes[boxOf(c)]! ^= 1 << v;
  };
  const free = (c: number) => ALL & ~(rows[rowOf(c)]! | cols[colOf(c)]! | boxes[boxOf(c)]!);

  for (let c = 0; c < CELLS; c++) {
    const v = g[c]!;
    if (!v) continue;
    if (!(free(c) & (1 << v))) return;
    toggle(c, v);
  }

  const step = (): boolean => {
    let best = -1;
    let options = 0;
    let fewest = 10;
    for (let c = 0; c < CELLS && fewest > 1; c++) {
      if (g[c]) continue;
      const mask = free(c);
      const n = bitCount(mask);
      if (n === 0) return false;
      if (n < fewest) [best, options, fewest] = [c, mask, n];
    }
    if (best < 0) return found(g);
    let digits: readonly number[] = DIGITS.filter((v) => options & (1 << v));
    if (random) digits = shuffle(digits, random);
    for (const v of digits) {
      g[best] = v;
      toggle(best, v);
      const stop = step();
      toggle(best, v);
      g[best] = 0;
      if (stop) return true;
    }
    return false;
  };
  step();
}

/** 0, 1 or 2, where 2 means "more than one". */
export function countSolutions(grid: readonly number[]): number {
  let count = 0;
  search(grid, () => ++count === 2);
  return count;
}

export function solve(grid: readonly number[]): number[] | null {
  let solution: number[] | null = null;
  search(grid, (g) => {
    solution = [...g];
    return true;
  });
  return solution;
}

function fullGrid(random: () => number): number[] {
  let grid: number[] = [];
  search(
    new Array<number>(CELLS).fill(0),
    (g) => {
      grid = [...g];
      return true;
    },
    random,
  );
  return grid;
}

/** A 26-clue puzzle with one solution, the start of the fallback. */
const BASE = '700000000301905000000000190020700000070059302030006080050000708090007630000600004';

/** A reordering of 0..8 that keeps the three groups of three together. */
function lineOrder(random: () => number): number[] {
  return shuffle([0, 1, 2], random).flatMap((band) => shuffle([0, 1, 2], random).map((i) => band * 3 + i));
}

/**
 * The fallback: the stored puzzle with digits, rows and columns reshuffled, which keeps
 * its single solution, then topped up from that solution to the wanted number of clues.
 */
function fromBase(random: () => number, target: number): number[] {
  const digits = [0, ...shuffle(DIGITS, random)];
  const rows = lineOrder(random);
  const cols = lineOrder(random);
  const turn = random() < 0.5;
  const puzzle = INDEXES.map((c) => {
    const r = rows[rowOf(c)]!;
    const k = cols[colOf(c)]!;
    return digits[Number(BASE[turn ? k * 9 + r : r * 9 + k])]!;
  });
  const solution = solve(puzzle)!;
  const empty = shuffle(INDEXES.filter((c) => !puzzle[c]), random);
  for (const c of empty.slice(0, target - (CELLS - empty.length))) puzzle[c] = solution[c]!;
  return puzzle;
}

/**
 * Givens for a new puzzle. Each attempt empties cells of a full grid in random order while
 * the solution stays unique; after `attempts` misses the stored puzzle is used instead.
 */
export function createPuzzle(random: () => number, level: SudokuLevel, attempts = 20): number[] {
  const [min, max] = CLUES[level];
  const target = min + Math.floor(random() * (max - min + 1));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const grid = fullGrid(random);
    let clues = CELLS;
    for (const c of shuffle(INDEXES, random)) {
      if (clues === target) break;
      const value = grid[c]!;
      grid[c] = 0;
      if (countSolutions(grid) === 1) clues--;
      else grid[c] = value;
    }
    if (clues <= max) return grid;
  }
  return fromBase(random, target);
}

const isLevel = (v: unknown): v is SudokuLevel => v === 'easy' || v === 'medium' || v === 'hard';

function create(seed: number, options: unknown): SudokuState {
  const asked = (options as { level?: unknown } | null | undefined)?.level;
  const level = isLevel(asked) ? asked : 'easy';
  const givens = createPuzzle(createRandom(seed), level);
  return { level, givens, values: [...givens], notes: givens.map(() => []), moves: 0 };
}

/** Every cell that shares its number with another in the same row, column or box. */
export function conflicts(s: SudokuState): number[] {
  return INDEXES.filter((c) => s.values[c] && PEERS[c]!.some((p) => s.values[p] === s.values[c]));
}

const solved = (s: SudokuState) => !s.values.includes(0) && conflicts(s).length === 0;

const isDigit = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 9;

function apply(s: SudokuState, m: Move): SudokuState {
  const { cell } = m;
  if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS || s.givens[cell] || solved(s)) return s;
  const moves = s.moves + 1;
  const values = [...s.values];
  const notes = [...s.notes];

  if (m.type === 'clear') {
    if (!values[cell] && !notes[cell]!.length) return s;
    values[cell] = 0;
    notes[cell] = [];
  } else if (m.type === 'set') {
    if (!isDigit(m.value) || values[cell] === m.value) return s;
    values[cell] = m.value;
    notes[cell] = [];
    for (const p of PEERS[cell]!) {
      if (notes[p]!.includes(m.value)) notes[p] = notes[p]!.filter((v) => v !== m.value);
    }
  } else if (m.type === 'note') {
    if (!isDigit(m.value) || values[cell]) return s;
    notes[cell] = notes[cell]!.includes(m.value)
      ? notes[cell]!.filter((v) => v !== m.value)
      : [...notes[cell]!, m.value].sort();
  } else {
    return s;
  }
  return { ...s, values, notes, moves };
}

function legalMoves(s: SudokuState): Move[] {
  const moves: Move[] = [];
  if (solved(s)) return moves;
  for (let cell = 0; cell < CELLS; cell++) {
    if (s.givens[cell]) continue;
    if (s.values[cell] || s.notes[cell]!.length) moves.push({ type: 'clear', cell });
    for (const value of DIGITS) {
      if (s.values[cell] !== value) moves.push({ type: 'set', cell, value });
      if (!s.values[cell]) moves.push({ type: 'note', cell, value });
    }
  }
  return moves;
}

export const sudoku: Engine<SudokuState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  result: (s) => (solved(s) ? 'won' : 'playing'),
};

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isSudokuState(d: unknown): d is SudokuState {
  if (typeof d !== 'object' || d === null) return false;
  const { level, givens, values, notes, moves } = d as Record<string, unknown>;
  if (!isLevel(level) || !Number.isInteger(moves) || (moves as number) < 0) return false;

  // Array.from turns holes into undefined, so a sparse array cannot slip past `every`.
  const isGrid = (v: unknown): v is number[] =>
    Array.isArray(v) && v.length === CELLS && Array.from(v).every((x) => x === 0 || isDigit(x));
  if (!isGrid(givens) || !isGrid(values)) return false;
  if (givens.some((v, c) => v && values[c] !== v)) return false;

  const notesOk =
    Array.isArray(notes) &&
    notes.length === CELLS &&
    Array.from(notes).every(
      (list, c) =>
        Array.isArray(list) &&
        (list.length === 0 || !values[c]) &&
        Array.from(list).every((v, i) => isDigit(v) && (i === 0 || (v as number) > list[i - 1])),
    );
  if (!notesOk) return false;

  const clues = givens.filter(Boolean).length;
  const [min, max] = CLUES[level];
  return clues >= min && clues <= max && countSolutions(givens) === 1;
}
