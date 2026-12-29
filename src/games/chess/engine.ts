/** Chess with the full rules. Draws are applied as soon as they are reached. */
import type { TurnEngine } from '../types';
import {
  BLACK_LONG,
  BLACK_SHORT,
  KING,
  PAWN,
  Position,
  WHITE_LONG,
  WHITE_SHORT,
  fromOf,
  promotionOf,
  toOf,
  type PackedMove,
} from './position';

export type Seat = 0 | 1;
export type Side = 'w' | 'b';
export type Promotion = 'q' | 'r' | 'b' | 'n';

/** Castling is a move of the king by two squares. */
export interface ChessMove {
  /** Squares 0 to 63 from the top left: 0 is a8 and 63 is h1. */
  from: number;
  to: number;
  /** Present exactly when a pawn reaches the last row. */
  promotion?: Promotion;
}

export interface ChessState {
  /** The seat with the white pieces, which move first. */
  white: Seat;
  /** 64 letters from a8 to h1: 'PNBRQK' for White, 'pnbrqk' for Black, '.' for an empty square. */
  board: string;
  toMove: Side;
  /** Rights still held: any of 'KQ' for White and 'kq' for Black, in that order. */
  castling: string;
  /** The square where a pawn can be taken in passing right now, or null. */
  enPassant: number | null;
  /** Turns since the last capture or pawn move. */
  clock: number;
  /** Every position since then, to notice repeats. */
  seen: string[];
  /** Every turn so far, such as 'e2e4' or 'e7e8q'. */
  moves: string[];
  /** The same turns in standard notation, such as 'Nf3', for the move list. */
  names: string[];
}

export type ChessEnd = 'checkmate' | 'stalemate' | 'repetition' | 'fifty-moves' | 'material';

const LETTERS = 'kqrbnp.PNBRQK'; // piece number + 6
const RIGHTS: readonly [string, number][] = [
  ['K', WHITE_SHORT],
  ['Q', WHITE_LONG],
  ['k', BLACK_SHORT],
  ['q', BLACK_LONG],
];
const REPEATS = 3;
export const CLOCK_LIMIT = 100;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A square's name, column letter then row number: 'a1' is at the bottom left. */
export const squareName = (square: number): string => `${'abcdefgh'[square % 8]}${8 - (square >> 3)}`;
const squareAt = (name: string) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);

type Placement = Pick<ChessState, 'board' | 'toMove' | 'castling' | 'enPassant' | 'clock'>;

export const toPosition = (s: Placement): Position =>
  new Position(
    Int8Array.from(s.board, (letter) => LETTERS.indexOf(letter) - KING),
    s.toMove === 'w' ? 1 : -1,
    RIGHTS.reduce((sum, [letter, right]) => (s.castling.includes(letter) ? sum + right : sum), 0),
    s.enPassant ?? -1,
    s.clock,
  );

function toPlacement(p: Position): Placement {
  // Only a capture that is really possible counts, both here and when comparing positions.
  const canPass =
    p.enPassant >= 0 &&
    p
      .legalMoves()
      .some((move) => toOf(move) === p.enPassant && Math.abs(p.cells[fromOf(move)]!) === PAWN);
  return {
    board: Array.from(p.cells, (piece) => LETTERS[piece + KING]).join(''),
    toMove: p.side === 1 ? 'w' : 'b',
    castling: RIGHTS.map(([letter, right]) => (p.castling & right ? letter : '')).join(''),
    enPassant: canPass ? p.enPassant : null,
    clock: p.clock,
  };
}

/** Everything that makes two positions the same, as the first four fields of a FEN. */
const positionKey = (s: Placement): string => {
  const rows = s.board.match(/.{8}/g)!.map((row) => row.replace(/\.+/g, (gap) => String(gap.length)));
  const passed = s.enPassant === null ? '-' : squareName(s.enPassant);
  return `${rows.join('/')} ${s.toMove} ${s.castling || '-'} ${passed}`;
};

/** Reads a position written in FEN. The last two fields may be left out. */
export function readFen(fen: string): Placement {
  const [rows, side, castling, passed, clock] = fen.split(' ');
  return {
    board: rows!.replaceAll('/', '').replace(/\d/g, (n) => '.'.repeat(Number(n))),
    toMove: side === 'b' ? 'b' : 'w',
    castling: castling === '-' ? '' : castling!,
    enPassant: passed === '-' ? null : squareAt(passed!),
    clock: Number(clock ?? 0),
  };
}

/** A game that begins from any position. For tests: a save of it is not accepted. */
export function stateFromFen(fen: string, white: Seat = 0): ChessState {
  const placement = toPlacement(toPosition(readFen(fen)));
  return { white, ...placement, seen: [positionKey(placement)], moves: [], names: [] };
}

function create(_seed: number, options: unknown): ChessState {
  const white = (options as { first?: unknown } | null | undefined)?.first === 1 ? 1 : 0;
  return stateFromFen(START, white);
}

const seatOf = (s: ChessState, side: Side): Seat => (side === 'w' ? s.white : s.white === 0 ? 1 : 0);
const turn = (s: ChessState): Seat => seatOf(s, s.toMove);

export const inCheck = (s: ChessState): boolean => toPosition(s).inCheck();

function reasonFor(s: ChessState, p: Position, canMove: boolean): ChessEnd | null {
  if (!canMove) return p.inCheck() ? 'checkmate' : 'stalemate';
  if (p.isMaterialGone()) return 'material';
  const now = s.seen.at(-1);
  if (s.seen.filter((key) => key === now).length >= REPEATS) return 'repetition';
  return s.clock >= CLOCK_LIMIT ? 'fifty-moves' : null;
}

/** Why the game is over, or null while it goes on. */
export function endReason(s: ChessState): ChessEnd | null {
  const p = toPosition(s);
  return reasonFor(s, p, p.legalMoves().length > 0);
}

function outcome(s: ChessState): { winners: Seat[] } | null {
  const reason = endReason(s);
  if (!reason) return null;
  return { winners: reason === 'checkmate' ? [seatOf(s, s.toMove === 'w' ? 'b' : 'w')] : [] };
}

/** The legal moves, or none once the game is over for any reason. */
function openMoves(s: ChessState, p: Position): PackedMove[] {
  const moves = p.legalMoves();
  return reasonFor(s, p, moves.length > 0) ? [] : moves;
}

export function toMove(move: PackedMove): ChessMove {
  const promotion = LETTERS[KING - promotionOf(move)] as Promotion;
  return {
    from: fromOf(move),
    to: toOf(move),
    ...(promotionOf(move) && { promotion }),
  };
}

const legalMoves = (s: ChessState): ChessMove[] => openMoves(s, toPosition(s)).map(toMove);

/** Finds the legal move that `m` describes. */
function find(moves: PackedMove[], m: ChessMove): PackedMove | undefined {
  return moves.find((packed) => {
    const legal = toMove(packed);
    return legal.from === m.from && legal.to === m.to && legal.promotion === m.promotion;
  });
}

/** Standard notation for a legal move. The position is left as it was. */
function nameOf(p: Position, moves: PackedMove[], move: PackedMove): string {
  const from = fromOf(move);
  const to = toOf(move);
  const kind = Math.abs(p.cells[from]!);
  const takes = p.cells[to] !== 0 || (kind === PAWN && to === p.enPassant);
  let name: string;
  if (kind === KING && Math.abs(to - from) === 2) {
    name = to > from ? 'O-O' : 'O-O-O';
  } else if (kind === PAWN) {
    name = (takes ? `${squareName(from)[0]}x` : '') + squareName(to);
    if (promotionOf(move)) name += `=${LETTERS[KING + promotionOf(move)]}`;
  } else {
    // Say which piece moves when another of its kind could go there too.
    const others = moves
      .map((other) => fromOf(other))
      .filter((other, i) => other !== from && toOf(moves[i]!) === to && p.cells[other] === p.cells[from]);
    const [column, row] = squareName(from);
    const sameColumn = others.some((other) => other % 8 === from % 8);
    const sameRow = others.some((other) => other >> 3 === from >> 3);
    let which = '';
    if (others.length) which = !sameColumn ? column! : !sameRow ? row! : `${column}${row}`;
    name = `${LETTERS[KING + kind]}${which}${takes ? 'x' : ''}${squareName(to)}`;
  }
  p.make(move);
  if (p.inCheck()) name += p.legalMoves().length ? '+' : '#';
  p.unmake();
  return name;
}

/** Standard notation, such as 'Nbd2', 'exd6', 'O-O' or 'e8=Q#'. Empty for an illegal move. */
export function moveName(s: ChessState, m: ChessMove): string {
  const p = toPosition(s);
  const moves = openMoves(s, p);
  const move = find(moves, m);
  return move === undefined ? '' : nameOf(p, moves, move);
}

function apply(s: ChessState, m: ChessMove): ChessState {
  const p = toPosition(s);
  const moves = openMoves(s, p);
  const move = find(moves, m);
  if (move === undefined) return s;
  const name = nameOf(p, moves, move);
  p.make(move);
  const placement = toPlacement(p);
  const key = positionKey(placement);
  return {
    white: s.white,
    ...placement,
    seen: p.clock ? [...s.seen, key] : [key],
    moves: [...s.moves, squareName(m.from) + squareName(m.to) + (m.promotion ?? '')],
    names: [...s.names, name],
  };
}

export const chess: TurnEngine<ChessState, ChessMove> = {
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

/** The legal moves of the piece on one square. A promotion gives four with the same `to`. */
export const movesFrom = (s: ChessState, square: number): ChessMove[] =>
  legalMoves(s).filter((m) => m.from === square);

const readMove = (text: string): ChessMove => ({
  from: squareAt(text),
  to: squareAt(text.slice(2)),
  ...(text.length > 4 && { promotion: text.slice(4) as Promotion }),
});

/** The last move played, or null before the first. */
export function lastMove(s: ChessState): ChessMove | null {
  const text = s.moves.at(-1);
  return text === undefined ? null : readMove(text);
}

/** Plays a list of turns from the start, stopping at the first that is not legal. */
function replay(white: Seat, turns: readonly unknown[]): ChessState {
  let s = create(0, { first: white });
  for (const text of turns) {
    if (typeof text !== 'string') break;
    const next = apply(s, readMove(text));
    if (next === s) break;
    s = next;
  }
  return s;
}

/** The game as it was `turns` moves ago. */
export const takeBack = (s: ChessState, turns = 1): ChessState =>
  replay(s.white, s.moves.slice(0, Math.max(0, s.moves.length - turns)));

/** What the player in this seat can see: everything. */
export type ChessView = ChessState;
export const viewFor = (s: ChessState, _seat: number): ChessView => s;

const sameList = (a: string[], b: unknown) =>
  Array.isArray(b) && a.length === b.length && a.every((text, i) => text === b[i]);

/** Checks data of unknown origin, such as a saved game, by playing it through again. */
export function isChessState(d: unknown): d is ChessState {
  if (typeof d !== 'object' || d === null) return false;
  const s = d as Record<string, unknown>;
  if ((s.white !== 0 && s.white !== 1) || !Array.isArray(s.moves)) return false;
  const again = replay(s.white, s.moves);
  return (
    again.board === s.board &&
    again.toMove === s.toMove &&
    again.castling === s.castling &&
    again.enPassant === s.enPassant &&
    again.clock === s.clock &&
    sameList(again.seen, s.seen) &&
    sameList(again.moves, s.moves) &&
    sameList(again.names, s.names)
  );
}
