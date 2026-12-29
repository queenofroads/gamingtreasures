/** Minesweeper rules. Cells are numbered row by row from the top left. */
import { createRandom, shuffle } from '../../lib/random';
import type { Engine } from '../types';

export type MinesweeperSize = 'small' | 'medium' | 'large';

export const SIZES: Readonly<Record<MinesweeperSize, { width: number; height: number; mines: number }>> = {
  small: { width: 9, height: 9, mines: 10 },
  medium: { width: 16, height: 16, mines: 40 },
  large: { width: 16, height: 30, mines: 99 },
};

export type Move = { type: 'reveal' | 'flag' | 'chord'; cell: number };

export interface MinesweeperState {
  size: MinesweeperSize;
  width: number;
  height: number;
  seed: number;
  /** All false until the first reveal, which is when the mines are laid. */
  mines: boolean[];
  open: boolean[];
  flags: boolean[];
  /** The mine that was opened, or null. */
  exploded: number | null;
  moves: number;
}

const isSize = (v: unknown): v is MinesweeperSize => v === 'small' || v === 'medium' || v === 'large';

function create(seed: number, options: unknown): MinesweeperState {
  const asked = (options as { size?: unknown } | null | undefined)?.size;
  const size = isSize(asked) ? asked : 'small';
  const { width, height } = SIZES[size];
  const blank = () => new Array<boolean>(width * height).fill(false);
  return {
    size,
    width,
    height,
    seed,
    mines: blank(),
    open: blank(),
    flags: blank(),
    exploded: null,
    moves: 0,
  };
}

export function neighbours(s: Pick<MinesweeperState, 'width' | 'height'>, cell: number): number[] {
  const row = Math.floor(cell / s.width);
  const col = cell % s.width;
  const result: number[] = [];
  for (let r = Math.max(row - 1, 0); r <= Math.min(row + 1, s.height - 1); r++) {
    for (let c = Math.max(col - 1, 0); c <= Math.min(col + 1, s.width - 1); c++) {
      if (r !== row || c !== col) result.push(r * s.width + c);
    }
  }
  return result;
}

/** The number shown on a cell. */
export function adjacentMines(s: MinesweeperState, cell: number): number {
  return neighbours(s, cell).filter((c) => s.mines[c]).length;
}

/** Mines not yet flagged, as the counter shows it. Negative with too many flags. */
export function minesLeft(s: MinesweeperState): number {
  return SIZES[s.size].mines - s.flags.filter(Boolean).length;
}

/** True when every cell without a mine is open. Never true before the mines are laid. */
const cleared = (s: MinesweeperState) => s.mines.every((mine, c) => mine || s.open[c]);

function result(s: MinesweeperState): 'playing' | 'won' | 'lost' {
  if (s.exploded !== null) return 'lost';
  return cleared(s) && s.mines.includes(true) ? 'won' : 'playing';
}

function layMines(s: MinesweeperState, first: number): boolean[] {
  const clear = new Set([first, ...neighbours(s, first)]);
  const rest = s.mines.map((_, c) => c).filter((c) => !clear.has(c));
  const mines = s.mines.map(() => false);
  for (const c of shuffle(rest, createRandom(s.seed)).slice(0, SIZES[s.size].mines)) mines[c] = true;
  return mines;
}

/** Opens safe cells, spreading out from zeros. Flagged cells stay shut. */
function openFrom(s: MinesweeperState, cells: number[]): boolean[] {
  const open = [...s.open];
  const queue = [...cells];
  while (queue.length) {
    const cell = queue.pop()!;
    if (open[cell] || s.flags[cell]) continue;
    open[cell] = true;
    if (adjacentMines(s, cell) === 0) queue.push(...neighbours(s, cell));
  }
  return open;
}

/** The cells a reveal or chord would open, or null when the move breaks a rule. */
function targets(s: MinesweeperState, m: Move): number[] | null {
  if (m.type === 'reveal') return s.open[m.cell] || s.flags[m.cell] ? null : [m.cell];
  if (m.type !== 'chord' || !s.open[m.cell]) return null;
  const around = neighbours(s, m.cell);
  const number = adjacentMines(s, m.cell);
  if (number === 0 || around.filter((c) => s.flags[c]).length !== number) return null;
  const shut = around.filter((c) => !s.open[c] && !s.flags[c]);
  return shut.length ? shut : null;
}

const onBoard = (s: MinesweeperState, cell: number) =>
  Number.isInteger(cell) && cell >= 0 && cell < s.mines.length;

function apply(s: MinesweeperState, m: Move): MinesweeperState {
  if (result(s) !== 'playing' || !onBoard(s, m.cell)) return s;
  const moves = s.moves + 1;

  if (m.type === 'flag') {
    if (s.open[m.cell]) return s;
    const flags = [...s.flags];
    flags[m.cell] = !flags[m.cell];
    return { ...s, flags, moves };
  }

  const cells = targets(s, m);
  if (!cells) return s;
  const laid = s.mines.includes(true) ? s : { ...s, mines: layMines(s, m.cell) };

  const hit = cells.find((c) => laid.mines[c]);
  if (hit !== undefined) {
    const open = [...laid.open];
    open[hit] = true;
    return { ...laid, open, exploded: hit, moves };
  }
  return { ...laid, open: openFrom(laid, cells), moves };
}

function legalMoves(s: MinesweeperState): Move[] {
  const moves: Move[] = [];
  if (result(s) !== 'playing') return moves;
  for (let cell = 0; cell < s.mines.length; cell++) {
    if (!s.open[cell]) {
      moves.push({ type: 'flag', cell });
      if (!s.flags[cell]) moves.push({ type: 'reveal', cell });
    } else if (targets(s, { type: 'chord', cell })) {
      moves.push({ type: 'chord', cell });
    }
  }
  return moves;
}

export const minesweeper: Engine<MinesweeperState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  result,
};

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isMinesweeperState(d: unknown): d is MinesweeperState {
  if (typeof d !== 'object' || d === null) return false;
  const { size, width, height, seed, mines, open, flags, exploded, moves } = d as Record<string, unknown>;
  if (!isSize(size) || width !== SIZES[size].width || height !== SIZES[size].height) return false;
  if (!Number.isFinite(seed) || !Number.isInteger(moves) || (moves as number) < 0) return false;

  const cells = SIZES[size].width * SIZES[size].height;
  // Array.from turns holes into undefined, so a sparse array cannot slip past `every`.
  const isGrid = (v: unknown): v is boolean[] =>
    Array.isArray(v) && v.length === cells && Array.from(v).every((x) => typeof x === 'boolean');
  if (!isGrid(mines) || !isGrid(open) || !isGrid(flags)) return false;

  const laid = mines.filter(Boolean).length;
  if (laid !== 0 && laid !== SIZES[size].mines) return false;
  // Mines and the first open cell arrive together.
  if (open.includes(true) !== (laid > 0)) return false;
  if (open.some((o, c) => o && flags[c])) return false;

  const openMines = mines.flatMap((mine, c) => (mine && open[c] ? [c] : []));
  return exploded === null
    ? openMines.length === 0
    : openMines.length === 1 && openMines[0] === exploded;
}
