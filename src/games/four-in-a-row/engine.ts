/** Four in a Row. Cells are numbered 0 to 41 from the top left, row by row. */
import type { TurnEngine } from '../types';

export type Seat = 0 | 1;

export interface FourMove {
  column: number;
}

export interface FourState {
  first: Seat;
  /** Whose disc is in each cell. */
  board: (Seat | null)[];
  /** The columns played so far, in order. */
  moves: number[];
}

export const COLUMNS = 7;
export const ROWS = 6;
const CELLS = COLUMNS * ROWS;

/** Every line of four cells on the board. */
export const LINES: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, cell) => {
  const row = Math.floor(cell / COLUMNS);
  const column = cell % COLUMNS;
  return [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]
    .filter(([down, right]) => {
      const lastColumn = column + right! * 3;
      return row + down! * 3 < ROWS && lastColumn >= 0 && lastColumn < COLUMNS;
    })
    .map(([down, right]) => [0, 1, 2, 3].map((i) => cell + i * (down! * COLUMNS + right!)));
}).flat();

function create(_seed: number, options: unknown): FourState {
  const first = (options as { first?: unknown } | null | undefined)?.first === 1 ? 1 : 0;
  return { first, board: Array(CELLS).fill(null), moves: [] };
}

const turn = (s: FourState): Seat => ((s.first + s.moves.length) % 2) as Seat;

/** The cell a disc dropped in this column would reach, or null when it cannot be dropped. */
export function landingCell(s: FourState, column: number): number | null {
  if (!Number.isInteger(column) || column < 0 || column >= COLUMNS) return null;
  for (let cell = CELLS - COLUMNS + column; cell >= 0; cell -= COLUMNS) {
    if (s.board[cell] === null) return cell;
  }
  return null;
}

/** The cell filled by the last move, or null before the first. */
export function lastCell(s: FourState): number | null {
  const column = s.moves.at(-1);
  if (column === undefined) return null;
  const free = landingCell(s, column);
  return free === null ? column : free + COLUMNS;
}

/** All cells that belong to a finished line, in order. Empty unless someone has won. */
export function winningCells(s: FourState): number[] {
  const cells = LINES.filter(([a, b, c, d]) => {
    const owner = s.board[a!];
    return owner !== null && s.board[b!] === owner && s.board[c!] === owner && s.board[d!] === owner;
  }).flat();
  return [...new Set(cells)].sort((a, b) => a - b);
}

function outcome(s: FourState): { winners: Seat[] } | null {
  const cell = winningCells(s)[0];
  if (cell !== undefined) return { winners: [s.board[cell]!] };
  return s.moves.length === CELLS ? { winners: [] } : null;
}

function legalMoves(s: FourState): FourMove[] {
  if (outcome(s)) return [];
  return Array.from({ length: COLUMNS }, (_, column) => ({ column })).filter(
    ({ column }) => landingCell(s, column) !== null,
  );
}

function apply(s: FourState, m: FourMove): FourState {
  const cell = landingCell(s, m.column);
  if (cell === null || outcome(s)) return s;
  const board = [...s.board];
  board[cell] = turn(s);
  return { ...s, board, moves: [...s.moves, m.column] };
}

export const fourInARow: TurnEngine<FourState, FourMove> = {
  version: 1,
  create,
  legalMoves,
  apply,
  turn,
  outcome,
  result(s) {
    const end = outcome(s);
    if (!end) return 'playing';
    return end.winners.length ? (end.winners[0] === 0 ? 'won' : 'lost') : 'draw';
  },
};

const replay = (first: Seat, moves: readonly number[]): FourState =>
  moves.reduce((s, column) => apply(s, { column }), create(0, { first }));

/** The game as it was `turns` moves ago. */
export const takeBack = (s: FourState, turns = 1): FourState =>
  replay(s.first, s.moves.slice(0, Math.max(0, s.moves.length - turns)));

/** What the player in this seat can see: everything. */
export type FourView = FourState;
export const viewFor = (s: FourState, _seat: number): FourView => s;

export const columnName = (column: number): string => `column ${column + 1}`;

/** Checks data of unknown origin, such as a saved game, by playing it through again. */
export function isFourInARowState(d: unknown): d is FourState {
  if (typeof d !== 'object' || d === null) return false;
  const { first, board, moves } = d as Record<string, unknown>;
  if (first !== 0 && first !== 1) return false;
  if (!Array.isArray(board) || board.length !== CELLS) return false;
  if (!Array.isArray(moves) || moves.length > CELLS) return false;
  const again = replay(first, Array.from(moves) as number[]);
  return again.moves.length === moves.length && again.board.every((owner, cell) => owner === board[cell]);
}
