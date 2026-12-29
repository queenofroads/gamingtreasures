/** A chess position that moves are played on and taken back from, for the engine and the bot. */
import { createRandom } from '../../lib/random';

/** Pieces on the board: positive for White, negative for Black, 0 for an empty square. */
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

/** 1 for White, -1 for Black. */
export type Color = 1 | -1;

/** A move in one number: from, to and the piece promoted to, or 0. */
export type PackedMove = number;
export const pack = (from: number, to: number, promotion = 0): PackedMove =>
  from | (to << 6) | (promotion << 12);
export const fromOf = (move: PackedMove) => move & 63;
export const toOf = (move: PackedMove) => (move >> 6) & 63;
export const promotionOf = (move: PackedMove) => move >> 12;

/** Castling rights, added together. */
export const WHITE_SHORT = 1;
export const WHITE_LONG = 2;
export const BLACK_SHORT = 4;
export const BLACK_LONG = 8;

const A8 = 0;
const E8 = 4;
const H8 = 7;
const A1 = 56;
const E1 = 60;
const H1 = 63;

/** The rights lost when a piece leaves or lands on a square, such as a rook being taken. */
const RIGHTS_LOST = new Uint8Array(64);
RIGHTS_LOST[E1] = WHITE_SHORT | WHITE_LONG;
RIGHTS_LOST[H1] = WHITE_SHORT;
RIGHTS_LOST[A1] = WHITE_LONG;
RIGHTS_LOST[E8] = BLACK_SHORT | BLACK_LONG;
RIGHTS_LOST[H8] = BLACK_SHORT;
RIGHTS_LOST[A8] = BLACK_LONG;

type Offset = readonly [down: number, right: number];
const STRAIGHT: Offset[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAGONAL: Offset[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const JUMPS: Offset[] = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

/** The square reached from `square`, or -1 past the edge. */
function reach(square: number, [down, right]: Offset, distance = 1): number {
  const row = (square >> 3) + down * distance;
  const column = (square & 7) + right * distance;
  return row >= 0 && row < 8 && column >= 0 && column < 8 ? row * 8 + column : -1;
}
const targets = (offsets: Offset[]) =>
  Array.from({ length: 64 }, (_, square) =>
    offsets.map((offset) => reach(square, offset)).filter((to) => to >= 0),
  );
const rays = (offsets: Offset[]) =>
  Array.from({ length: 64 }, (_, square) =>
    offsets
      .map((offset) =>
        [1, 2, 3, 4, 5, 6, 7].map((n) => reach(square, offset, n)).filter((to) => to >= 0),
      )
      .filter((ray) => ray.length),
  );

const KNIGHT_TO = targets(JUMPS);
const KING_TO = targets([...STRAIGHT, ...DIAGONAL]);
const ROOK_RAYS = rays(STRAIGHT);
const BISHOP_RAYS = rays(DIAGONAL);
const QUEEN_RAYS = rays([...STRAIGHT, ...DIAGONAL]);
/** Squares a white pawn attacks, and a black one. */
const WHITE_PAWN_HITS = targets([[-1, -1], [-1, 1]]);
const BLACK_PAWN_HITS = targets([[1, -1], [1, 1]]);

const random = createRandom(64);
const part = () => Math.floor(random() * 2 ** 26);
/** Two random numbers per piece and square; together they name a position. */
const HIGH = Array.from({ length: 13 * 64 }, part);
const LOW = Array.from({ length: 13 * 64 }, part);
const CASTLING_KEYS = Array.from({ length: 16 }, part);
const EN_PASSANT_KEYS = Array.from({ length: 64 }, part);
const BLACK_KEY = part();

interface Before {
  move: PackedMove;
  piece: number;
  taken: number;
  castling: number;
  enPassant: number;
  clock: number;
  high: number;
  low: number;
}

export class Position {
  private readonly before: Before[] = [];
  private whiteKing: number;
  private blackKing: number;
  private high = 0;
  private low = 0;

  constructor(
    readonly cells: Int8Array,
    public side: Color,
    public castling: number,
    /** The square a pawn has just passed over, if an opposing pawn stands ready, or -1. */
    public enPassant: number,
    /** Turns since the last capture or pawn move. */
    public clock: number,
  ) {
    this.whiteKing = cells.indexOf(KING);
    this.blackKing = cells.indexOf(-KING);
    cells.forEach((piece, square) => piece && this.toggle(piece, square));
  }

  private toggle(piece: number, square: number): void {
    const index = (piece + KING) * 64 + square;
    this.high ^= HIGH[index]!;
    this.low ^= LOW[index]!;
  }

  private put(square: number, piece: number): void {
    const old = this.cells[square]!;
    if (old) this.toggle(old, square);
    if (piece) this.toggle(piece, square);
    this.cells[square] = piece;
  }

  /** A number that tells positions apart. */
  key(): number {
    const high = this.high ^ CASTLING_KEYS[this.castling]! ^ (this.side === 1 ? 0 : BLACK_KEY);
    const low = this.enPassant < 0 ? this.low : this.low ^ EN_PASSANT_KEYS[this.enPassant]!;
    return high * 2 ** 26 + low;
  }

  /** Whether a pawn of this colour attacks the square. */
  isPawnGuarded(square: number, by: Color): boolean {
    // It does so from where a pawn of the other colour on this square would attack.
    for (const from of (by === 1 ? BLACK_PAWN_HITS : WHITE_PAWN_HITS)[square]!) {
      if (this.cells[from] === PAWN * by) return true;
    }
    return false;
  }

  isAttacked(square: number, by: Color): boolean {
    const { cells } = this;
    for (const from of KNIGHT_TO[square]!) if (cells[from] === KNIGHT * by) return true;
    if (this.isPawnGuarded(square, by)) return true;
    for (const ray of ROOK_RAYS[square]!) {
      for (const from of ray) {
        const piece = cells[from]! * by;
        if (piece === ROOK || piece === QUEEN) return true;
        if (piece !== 0) break;
      }
    }
    for (const ray of BISHOP_RAYS[square]!) {
      for (const from of ray) {
        const piece = cells[from]! * by;
        if (piece === BISHOP || piece === QUEEN) return true;
        if (piece !== 0) break;
      }
    }
    for (const from of KING_TO[square]!) if (cells[from] === KING * by) return true;
    return false;
  }

  /** Whether the king of the side to move is attacked. */
  inCheck(): boolean {
    return this.isAttacked(this.side === 1 ? this.whiteKing : this.blackKing, -this.side as Color);
  }

  /** Every move by the way the pieces go. Some may leave the king in check; `make` refuses those. */
  moves(onlyCaptures = false): PackedMove[] {
    const { cells, side } = this;
    const moves: PackedMove[] = [];
    for (let from = 0; from < 64; from++) {
      const piece = cells[from]! * side;
      if (piece <= 0) continue;
      if (piece === PAWN) {
        this.pawnMoves(from, onlyCaptures, moves);
      } else if (piece === KNIGHT || piece === KING) {
        for (const to of (piece === KING ? KING_TO : KNIGHT_TO)[from]!) {
          const target = cells[to]! * side;
          if (target < 0 || (target === 0 && !onlyCaptures)) moves.push(pack(from, to));
        }
      } else {
        const lines = piece === ROOK ? ROOK_RAYS : piece === BISHOP ? BISHOP_RAYS : QUEEN_RAYS;
        for (const ray of lines[from]!) {
          for (const to of ray) {
            const target = cells[to]! * side;
            if (target < 0 || (target === 0 && !onlyCaptures)) moves.push(pack(from, to));
            if (target !== 0) break;
          }
        }
      }
    }
    if (!onlyCaptures && this.castling) this.castlingMoves(moves);
    return moves;
  }

  /** With `onlyCaptures`, also gives plain promotions, which change the balance as much. */
  private pawnMoves(from: number, onlyCaptures: boolean, moves: PackedMove[]): void {
    const { cells, side } = this;
    const add = (to: number) => {
      if (to >= 8 && to < 56) moves.push(pack(from, to));
      else for (let piece = QUEEN; piece >= KNIGHT; piece--) moves.push(pack(from, to, piece));
    };
    for (const to of (side === 1 ? WHITE_PAWN_HITS : BLACK_PAWN_HITS)[from]!) {
      if (cells[to]! * side < 0 || to === this.enPassant) add(to);
    }
    const one = from - 8 * side;
    if (cells[one] !== 0 || (onlyCaptures && one >= 8 && one < 56)) return;
    add(one);
    const two = one - 8 * side;
    if (!onlyCaptures && from >> 3 === (side === 1 ? 6 : 1) && cells[two] === 0) add(two);
  }

  private castlingMoves(moves: PackedMove[]): void {
    const { cells, side, castling } = this;
    const king = side === 1 ? E1 : E8;
    const other = -side as Color;
    const short = castling & (side === 1 ? WHITE_SHORT : BLACK_SHORT);
    const long = castling & (side === 1 ? WHITE_LONG : BLACK_LONG);
    if ((!short && !long) || this.isAttacked(king, other)) return;
    // `make` checks the square the king lands on.
    if (short && !cells[king + 1] && !cells[king + 2] && !this.isAttacked(king + 1, other)) {
      moves.push(pack(king, king + 2));
    }
    if (
      long &&
      !cells[king - 1] &&
      !cells[king - 2] &&
      !cells[king - 3] &&
      !this.isAttacked(king - 1, other)
    ) {
      moves.push(pack(king, king - 2));
    }
  }

  legalMoves(): PackedMove[] {
    return this.moves().filter((move) => this.make(move) && (this.unmake(), true));
  }

  /** Plays a move from `moves()`. Returns false, with nothing changed, if it leaves the king in check. */
  make(move: PackedMove): boolean {
    const { cells, side } = this;
    const from = fromOf(move);
    const to = toOf(move);
    const piece = cells[from]!;
    const kind = piece * side;
    const passed = kind === PAWN && to === this.enPassant;
    this.before.push({
      move,
      piece,
      taken: cells[to]!,
      castling: this.castling,
      enPassant: this.enPassant,
      clock: this.clock,
      high: this.high,
      low: this.low,
    });

    this.clock = kind === PAWN || cells[to] !== 0 ? 0 : this.clock + 1;
    this.put(from, 0);
    this.put(to, promotionOf(move) ? promotionOf(move) * side : piece);
    if (passed) this.put(to + 8 * side, 0);
    if (kind === KING) {
      if (side === 1) this.whiteKing = to;
      else this.blackKing = to;
      if (to - from === 2) {
        this.put(to + 1, 0);
        this.put(to - 1, ROOK * side);
      } else if (from - to === 2) {
        this.put(to - 2, 0);
        this.put(to + 1, ROOK * side);
      }
    }
    this.castling &= ~(RIGHTS_LOST[from]! | RIGHTS_LOST[to]!);
    this.enPassant = -1;
    if (kind === PAWN && Math.abs(to - from) === 16) {
      const middle = (from + to) / 2;
      const hits = (side === 1 ? WHITE_PAWN_HITS : BLACK_PAWN_HITS)[middle]!;
      if (hits.some((square) => cells[square] === -PAWN * side)) this.enPassant = middle;
    }

    const legal = !this.inCheck();
    this.side = -side as Color;
    if (!legal) this.unmake();
    return legal;
  }

  unmake(): void {
    const { cells } = this;
    const old = this.before.pop()!;
    const from = fromOf(old.move);
    const to = toOf(old.move);
    const side = (this.side = -this.side as Color);
    cells[from] = old.piece;
    cells[to] = old.taken;
    if (old.piece === PAWN * side && to === old.enPassant) cells[to + 8 * side] = -PAWN * side;
    if (old.piece === KING * side) {
      if (side === 1) this.whiteKing = from;
      else this.blackKing = from;
      if (to - from === 2) {
        cells[to - 1] = 0;
        cells[to + 1] = ROOK * side;
      } else if (from - to === 2) {
        cells[to + 1] = 0;
        cells[to - 2] = ROOK * side;
      }
    }
    this.castling = old.castling;
    this.enPassant = old.enPassant;
    this.clock = old.clock;
    this.high = old.high;
    this.low = old.low;
  }

  /** True when neither side has the pieces to give mate, even with help. */
  isMaterialGone(): boolean {
    let knights = 0;
    let lightBishops = 0;
    let darkBishops = 0;
    for (let square = 0; square < 64; square++) {
      const kind = Math.abs(this.cells[square]!);
      if (kind === 0 || kind === KING) continue;
      if (kind === KNIGHT) knights++;
      else if (kind !== BISHOP) return false;
      else if (((square >> 3) + square) % 2) darkBishops++;
      else lightBishops++;
    }
    if (knights) return knights === 1 && !lightBishops && !darkBishops;
    return !lightBishops || !darkBishops;
  }
}
