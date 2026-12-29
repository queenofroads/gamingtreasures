import { LOST, search, type Effort, type SearchBoard } from '../search';
import type { BotLevel } from '../types';
import { CLOCK_LIMIT, chess, readFen, toMove, toPosition, type ChessMove, type ChessView } from './engine';
import {
  BISHOP,
  KING,
  KNIGHT,
  PAWN,
  Position,
  QUEEN,
  ROOK,
  fromOf,
  promotionOf,
  toOf,
  type Color,
  type PackedMove,
} from './position';

/** Worth is counted in hundredths of a pawn. */
const LEVELS: Record<BotLevel, Effort> = {
  easy: { depth: 2, positions: 5_000, spread: 60, settle: false },
  normal: { depth: 2, positions: 10_000, spread: 20, settle: true },
  hard: { depth: 12, positions: 60_000, spread: 6, settle: true },
};

/** Now and then easy moves without looking at the answer at all. */
const SLIP_CHANCE = 0.7;
const SLIP: Effort = { depth: 1, positions: 100, spread: 120, settle: false };

const WORTH = [0, 100, 320, 330, 500, 900, 0];
/** How much each piece keeps the game from being an endgame; 24 in all at the start. */
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const FULL_PHASE = 24;
const BISHOP_PAIR = 30;
const DOUBLED_PAWN = 12;

/** What a piece is worth on a square for White: early in the game, then in the endgame. */
function worthOn(piece: number, square: number): [early: number, late: number] {
  const forward = 7 - (square >> 3); // 0 on White's own first row
  const column = square & 7;
  const inner = Math.min(column, 7 - column); // 0 on an edge column to 3
  const middle = inner + Math.min(forward, 7 - forward); // 0 in a corner to 6
  const worth = WORTH[piece]!;
  switch (piece) {
    case PAWN: {
      const center = inner === 3 ? [0, -15, 5, 20, 25, 25, 30, 0][forward]! : 0;
      return [worth + center + 3 * forward, worth + 4 * forward];
    }
    case KNIGHT:
      return [worth - 35 + 9 * middle - (forward === 0 ? 8 : 0), worth - 30 + 7 * middle];
    case BISHOP:
      return [worth - 15 + 5 * middle - (forward === 0 ? 12 : 0), worth - 10 + 4 * middle];
    case ROOK:
      return [worth + 3 * inner + (forward === 6 ? 20 : 0), worth + (forward === 6 ? 15 : 0)];
    case QUEEN:
      return [worth + 2 * middle - (forward === 0 ? 0 : 6), worth + 5 * middle];
    default: {
      const home = forward === 0 ? [30, 35, 10, 0][inner]! : -20 * Math.min(forward, 4);
      return [home, 12 * middle - 30];
    }
  }
}

/** Both worths for every piece number + 6 and square; Black's are upside down and negative. */
const EARLY = new Int16Array(13 * 64);
const LATE = new Int16Array(13 * 64);
for (let piece = PAWN; piece <= KING; piece++) {
  for (let square = 0; square < 64; square++) {
    const [early, late] = worthOn(piece, square);
    EARLY[(KING + piece) * 64 + square] = early;
    LATE[(KING + piece) * 64 + square] = late;
    EARLY[(KING - piece) * 64 + (square ^ 56)] = -early;
    LATE[(KING - piece) * 64 + (square ^ 56)] = -late;
  }
}

/** Extra for a pawn that no opposing pawn can stop, by rows moved forward. */
const PASSED = [0, 5, 10, 20, 40, 70, 110, 0];

const rows = (a: number, b: number) => Math.abs((a >> 3) - (b >> 3));
const columns = (a: number, b: number) => Math.abs((a & 7) - (b & 7));

function evaluate(cells: Int8Array): number {
  let early = 0;
  let late = 0;
  let phase = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteKing = 0;
  let blackKing = 0;
  const pawns: number[] = [];
  /** For each column with one more on either side: White's rearmost pawn row, and Black's. */
  const whiteRear = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
  const blackRear = [8, 8, 8, 8, 8, 8, 8, 8, 8, 8];
  let extra = 0;

  for (let square = 0; square < 64; square++) {
    const piece = cells[square]!;
    if (piece === 0) continue;
    const index = (piece + KING) * 64 + square;
    early += EARLY[index]!;
    late += LATE[index]!;
    phase += PHASE[piece < 0 ? -piece : piece]!;
    if (piece === PAWN) {
      const column = (square & 7) + 1;
      if (whiteRear[column]! >= 0) extra -= DOUBLED_PAWN;
      whiteRear[column] = square >> 3; // rows go down the board, so the last is the rearmost
      pawns.push(square);
    } else if (piece === -PAWN) {
      const column = (square & 7) + 1;
      if (blackRear[column]! < 8) extra += DOUBLED_PAWN;
      else blackRear[column] = square >> 3;
      pawns.push(square);
    } else if (piece === BISHOP) whiteBishops++;
    else if (piece === -BISHOP) blackBishops++;
    else if (piece === KING) whiteKing = square;
    else if (piece === -KING) blackKing = square;
  }

  for (const square of pawns) {
    const row = square >> 3;
    const column = (square & 7) + 1;
    if (cells[square] === PAWN) {
      // Passed when every black pawn here and beside has already gone by.
      if (blackRear[column - 1]! >= row && blackRear[column]! >= row && blackRear[column + 1]! >= row) {
        extra += PASSED[7 - row]!;
      }
    } else if (
      whiteRear[column - 1]! <= row &&
      whiteRear[column]! <= row &&
      whiteRear[column + 1]! <= row
    ) {
      extra -= PASSED[row]!;
    }
  }
  if (whiteBishops > 1) extra += BISHOP_PAIR;
  if (blackBishops > 1) extra -= BISHOP_PAIR;

  const share = Math.min(phase, FULL_PHASE) / FULL_PHASE;
  let value = early * share + late * (1 - share) + extra;
  if (share < 0.5 && Math.abs(value) > 300) {
    // Well ahead in an endgame: drive the other king to the edge and bring our own near it.
    const ahead = value > 0 ? 1 : -1;
    const chased = ahead === 1 ? blackKing : whiteKing;
    const column = chased & 7;
    const row = chased >> 3;
    const toEdge = 6 - Math.min(column, 7 - column) - Math.min(row, 7 - row);
    const near = 14 - rows(whiteKing, blackKing) - columns(whiteKing, blackKing);
    value += ahead * (10 * toEdge + 4 * near);
  }
  return Math.round(value);
}

class Board implements SearchBoard<PackedMove> {
  readonly mustCapture = false;
  private readonly keys: number[];

  constructor(
    private readonly position: Position,
    earlier: number[],
  ) {
    this.keys = earlier;
  }

  moves(): PackedMove[] {
    return this.sorted(this.position.moves());
  }

  /** Leaves out taking something smaller that a pawn guards, which almost never pays. */
  captures(): PackedMove[] {
    const { position } = this;
    const { cells, side } = position;
    const worthTrying = position.moves(true).filter((move) => {
      const taken = WORTH[Math.abs(cells[toOf(move)]!)]!;
      const taker = WORTH[Math.abs(cells[fromOf(move)]!)]!;
      return taken >= taker - 10 || !position.isPawnGuarded(toOf(move), -side as Color);
    });
    return this.sorted(worthTrying);
  }

  /** Big captures by small pieces first, then promotions, then moves to better squares. */
  private sorted(moves: PackedMove[]): PackedMove[] {
    const { cells, side } = this.position;
    return moves
      .map((move) => {
        const piece = cells[fromOf(move)]! * side;
        const taken = -cells[toOf(move)]! * side;
        const index = (cells[fromOf(move)]! + KING) * 64;
        let rank = (EARLY[index + toOf(move)]! - EARLY[index + fromOf(move)]!) * side;
        if (taken) rank += 10_000 + 1_000 * taken - 100 * piece;
        if (promotionOf(move)) rank += 1_500 * (promotionOf(move) - 1);
        // One number for both keeps the sort fast.
        return (rank + 50_000) * 2 ** 15 + move;
      })
      .sort((a, b) => b - a)
      .map((ranked) => ranked % 2 ** 15);
  }

  make(move: PackedMove): boolean {
    if (!this.position.make(move)) return false;
    this.keys.push(this.position.key());
    return true;
  }

  unmake(): void {
    this.position.unmake();
    this.keys.pop();
  }

  decided(): number | null {
    const { clock } = this.position;
    if (clock === 0) return this.position.isMaterialGone() ? 0 : null;
    // One repeat is enough to treat a line as going nowhere.
    const now = this.keys.length - 1;
    for (let i = now - 4; i >= now - clock && i >= 0; i -= 2) {
      if (this.keys[i] === this.keys[now]) return 0;
    }
    return clock >= CLOCK_LIMIT && this.position.legalMoves().length ? 0 : null;
  }

  stuck(): number {
    return this.position.inCheck() ? LOST : 0;
  }

  threatened(): boolean {
    return this.position.inCheck();
  }

  key(): number {
    return this.keys.at(-1)!;
  }

  score(): number {
    return evaluate(this.position.cells) * this.position.side;
  }
}

/** The bot's move for the player whose turn it is. The game must not be over. */
export function chooseMove(view: ChessView, level: BotLevel, random: () => number): ChessMove {
  if (chess.outcome(view)) throw new Error('The game is over');
  const effort = level === 'easy' && random() < SLIP_CHANCE ? SLIP : LEVELS[level];
  const earlier = view.seen.map((position) => toPosition(readFen(position)).key());
  return toMove(search(new Board(toPosition(view), earlier), effort, random)!);
}
