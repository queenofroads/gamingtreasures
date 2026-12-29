/** Checkers on the 32 dark squares, with forced captures. */
import type { TurnEngine } from '../types';
import { movesOn, playOn, type Cells, type CheckersMove, type SideSign } from './rules';

export { captured, type CheckersMove } from './rules';

export type Seat = 0 | 1;
/** Dark or light. Dark moves first and starts at the bottom, on squares 40 to 63. */
export type Side = 'd' | 'l';

export interface CheckersState {
  /** The seat with the dark pieces. */
  dark: Seat;
  /**
   * 64 letters from the top left: 'd' and 'l' are men, 'D' and 'L' kings, '.' an empty square.
   */
  board: string;
  toMove: Side;
  /** Turns in a row without a capture or a man moving. */
  quiet: number;
  /** Every position since the last capture or man move, to notice repeats. */
  seen: string[];
  /** Every turn so far: the square left, then each square landed on. */
  moves: number[][];
}

/** Why the game is over: all pieces taken, no move left, or one of the two draws. */
export type CheckersEnd = 'captured' | 'blocked' | 'repetition' | 'quiet';

export const QUIET_LIMIT = 80;
const REPEATS = 3;
const LETTERS = 'Ll.dD'; // piece number + 2
const START =
  '.l.l.l.l' + 'l.l.l.l.' + '.l.l.l.l' + '........' + '........' + 'd.d.d.d.' + '.d.d.d.d' + 'd.d.d.d.';

export const toCells = (board: string): Cells =>
  Int8Array.from(board, (letter) => LETTERS.indexOf(letter) - 2);
const toBoard = (cells: Cells) => Array.from(cells, (piece) => LETTERS[piece + 2]).join('');
export const signOf = (side: Side): SideSign => (side === 'd' ? 1 : -1);

/** The dark squares and the side to move: all that makes two positions the same. */
const positionKey = (board: string, toMove: Side) => {
  let key = '';
  for (let i = 0; i < 64; i++) if (((i >> 3) + i) % 2) key += board[i];
  return key + toMove;
};

function create(_seed: number, options: unknown): CheckersState {
  const dark = (options as { first?: unknown } | null | undefined)?.first === 1 ? 1 : 0;
  return { dark, board: START, toMove: 'd', quiet: 0, seen: [positionKey(START, 'd')], moves: [] };
}

const seatOf = (s: CheckersState, side: Side): Seat => (side === 'd' ? s.dark : s.dark === 0 ? 1 : 0);
const turn = (s: CheckersState): Seat => seatOf(s, s.toMove);
const rawMoves = (s: CheckersState) => movesOn(toCells(s.board), signOf(s.toMove));

/** Why the game is over, or null while it goes on. */
export function endReason(s: CheckersState): CheckersEnd | null {
  // A player who cannot move has lost, even when the turn before also made a draw.
  if (!rawMoves(s).length) {
    return new RegExp(s.toMove, 'i').test(s.board) ? 'blocked' : 'captured';
  }
  const now = s.seen.at(-1);
  if (s.seen.filter((key) => key === now).length >= REPEATS) return 'repetition';
  return s.quiet >= QUIET_LIMIT ? 'quiet' : null;
}

function outcome(s: CheckersState): { winners: Seat[] } | null {
  const reason = endReason(s);
  if (!reason) return null;
  if (reason === 'repetition' || reason === 'quiet') return { winners: [] };
  return { winners: [seatOf(s, s.toMove === 'd' ? 'l' : 'd')] };
}

const legalMoves = (s: CheckersState): CheckersMove[] => (endReason(s) ? [] : rawMoves(s));

const sameMove = (a: CheckersMove, b: CheckersMove) =>
  a.from === b.from && a.path.length === b.path.length && a.path.every((to, i) => to === b.path[i]);

function apply(s: CheckersState, m: CheckersMove): CheckersState {
  const move = legalMoves(s).find((legal) => sameMove(legal, m));
  if (!move) return s;
  const cells = toCells(s.board);
  playOn(cells, move);
  const board = toBoard(cells);
  const toMove = s.toMove === 'd' ? 'l' : 'd';
  const isKing = s.board[move.from] === s.board[move.from]!.toUpperCase();
  const isStep = Math.abs((move.path[0]! >> 3) - (move.from >> 3)) === 1;
  const quiet = isKing && isStep ? s.quiet + 1 : 0;
  const key = positionKey(board, toMove);
  return {
    dark: s.dark,
    board,
    toMove,
    quiet,
    seen: quiet ? [...s.seen, key] : [key],
    moves: [...s.moves, [move.from, ...move.path]],
  };
}

export const checkers: TurnEngine<CheckersState, CheckersMove> = {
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

/** The legal moves of the piece on one square. */
export const movesFrom = (s: CheckersState, square: number): CheckersMove[] =>
  legalMoves(s).filter((m) => m.from === square);

/** A square's name, column letter then row number: 'a1' is at the bottom left. */
export const squareName = (square: number): string => `${'abcdefgh'[square % 8]}${8 - (square >> 3)}`;

/** Plays a list of turns from the start, stopping at the first that is not legal. */
function replay(dark: Seat, turns: readonly unknown[]): CheckersState {
  let s = create(0, { first: dark });
  for (const squares of turns) {
    if (!Array.isArray(squares)) break;
    const next = apply(s, { from: squares[0], path: squares.slice(1) });
    if (next === s) break;
    s = next;
  }
  return s;
}

/** The game as it was `turns` moves ago. */
export const takeBack = (s: CheckersState, turns = 1): CheckersState =>
  replay(s.dark, s.moves.slice(0, Math.max(0, s.moves.length - turns)));

/** What the player in this seat can see: everything. */
export type CheckersView = CheckersState;
export const viewFor = (s: CheckersState, _seat: number): CheckersView => s;

/** Checks data of unknown origin, such as a saved game, by playing it through again. */
export function isCheckersState(d: unknown): d is CheckersState {
  if (typeof d !== 'object' || d === null) return false;
  const { dark, board, toMove, quiet, seen, moves } = d as Record<string, unknown>;
  if ((dark !== 0 && dark !== 1) || !Array.isArray(seen) || !Array.isArray(moves)) return false;
  const again = replay(dark, moves);
  return (
    again.moves.length === moves.length &&
    again.board === board &&
    again.toMove === toMove &&
    again.quiet === quiet &&
    again.seen.length === seen.length &&
    again.seen.every((key, i) => key === seen[i])
  );
}
