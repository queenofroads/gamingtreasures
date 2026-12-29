import { createRandom } from '../../lib/random';
import { LOST, search, type Effort, type SearchBoard } from '../search';
import type { BotLevel } from '../types';
import { QUIET_LIMIT, checkers, signOf, toCells, type CheckersMove, type CheckersView } from './engine';
import { captured, capturesOn, movesOn, playOn, KING, type Cells, type SideSign } from './rules';

const LEVELS: Record<BotLevel, Effort> = {
  easy: { depth: 2, positions: 1_000, spread: 50, settle: false },
  normal: { depth: 4, positions: 5_000, spread: 12, settle: true },
  hard: { depth: 20, positions: 30_000, spread: 3, settle: true },
};

/** Now and then easy moves without looking at the answer at all. */
const SLIP_CHANCE = 0.45;
const SLIP: Effort = { depth: 1, positions: 100, spread: 90, settle: false };

const MAN_WORTH = 100;
const KING_WORTH = 150;

const random = createRandom(8);
const part = () => Math.floor(random() * 2 ** 26);
/** Two random numbers per piece and square; together they name a position. */
const HIGH = Array.from({ length: 5 * 64 }, part);
const LOW = Array.from({ length: 5 * 64 }, part);
const LIGHT_TO_MOVE = part();

/** How near the middle a square is, 0 at the edge to 3. */
const MIDDLE = Array.from({ length: 64 }, (_, square) => {
  const row = square >> 3;
  const column = square % 8;
  return Math.min(row, 7 - row, column, 7 - column);
});

interface Before {
  cells: Cells;
  quiet: number;
}

class Board implements SearchBoard<CheckersMove> {
  readonly mustCapture = true;
  private readonly before: Before[] = [];
  private readonly keys: number[];

  constructor(
    private cells: Cells,
    private side: SideSign,
    private quiet: number,
    earlier: { cells: Cells; side: SideSign }[],
  ) {
    this.keys = earlier.map((position) => keyOf(position.cells, position.side));
  }

  moves(): CheckersMove[] {
    return movesOn(this.cells, this.side);
  }

  captures(): CheckersMove[] {
    return capturesOn(this.cells, this.side);
  }

  make(move: CheckersMove): boolean {
    this.before.push({ cells: this.cells, quiet: this.quiet });
    const isQuiet = Math.abs(this.cells[move.from]!) === KING && !captured(move).length;
    this.cells = this.cells.slice();
    playOn(this.cells, move);
    this.quiet = isQuiet ? this.quiet + 1 : 0;
    this.side = -this.side as SideSign;
    this.keys.push(keyOf(this.cells, this.side));
    return true;
  }

  unmake(): void {
    ({ cells: this.cells, quiet: this.quiet } = this.before.pop()!);
    this.side = -this.side as SideSign;
    this.keys.pop();
  }

  decided(): number | null {
    if (this.quiet >= QUIET_LIMIT && this.moves().length) return 0;
    // One repeat is enough to treat a line as going nowhere.
    const now = this.keys.length - 1;
    for (let i = now - 4; i >= now - this.quiet && i >= 0; i -= 2) {
      if (this.keys[i] === this.keys[now]) return 0;
    }
    return null;
  }

  stuck(): number {
    return LOST;
  }

  threatened(): boolean {
    return false;
  }

  key(): number {
    return this.keys.at(-1)!;
  }

  score(): number {
    let value = 0; // from dark's side
    let pieces = 0;
    const kings: { 1: number[]; [-1]: number[] } = { 1: [], [-1]: [] };
    for (let square = 0; square < 64; square++) {
      const piece = this.cells[square]!;
      if (!piece) continue;
      const side = piece > 0 ? 1 : -1;
      pieces++;
      if (piece * side === KING) {
        value += side * (KING_WORTH + 3 * MIDDLE[square]!);
        kings[side].push(square);
      } else {
        // Rows moved forward, 0 to 6. A man still at home keeps the other side from crowning.
        const forward = side === 1 ? 7 - (square >> 3) : square >> 3;
        value += side * (MAN_WORTH + 2 * forward + (forward === 0 ? 8 : 0) + MIDDLE[square]!);
      }
    }
    if (Math.abs(value) >= MAN_WORTH / 2) {
      // The side ahead gains by trading pieces and by closing in with its kings.
      const ahead = value > 0 ? 1 : -1;
      value += ahead * (24 - pieces) * 3;
      const chased = ahead === 1 ? kings[-1] : kings[1];
      if (chased.length) {
        for (const king of kings[ahead]) {
          value -= ahead * 2 * Math.min(...chased.map((other) => distance(king, other)));
        }
      }
    }
    return value * this.side;
  }
}

const distance = (a: number, b: number) =>
  Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a % 8) - (b % 8)));

function keyOf(cells: Cells, side: SideSign): number {
  let high = side === 1 ? 0 : LIGHT_TO_MOVE;
  let low = 0;
  for (let square = 0; square < 64; square++) {
    const piece = cells[square]!;
    if (!piece) continue;
    const index = (piece + 2) * 64 + square;
    high ^= HIGH[index]!;
    low ^= LOW[index]!;
  }
  return high * 2 ** 26 + low;
}

/** Puts a position from `seen`, dark squares only, back on a full board. */
function unpack(position: string) {
  let at = 0;
  const board = Array.from({ length: 64 }, (_, i) => (((i >> 3) + i) % 2 ? position[at++] : '.')).join('');
  return { cells: toCells(board), side: signOf(position.at(-1) === 'd' ? 'd' : 'l') };
}

/** The bot's move for the player whose turn it is. The game must not be over. */
export function chooseMove(view: CheckersView, level: BotLevel, random: () => number): CheckersMove {
  if (checkers.outcome(view)) throw new Error('The game is over');
  const effort = level === 'easy' && random() < SLIP_CHANCE ? SLIP : LEVELS[level];
  const board = new Board(toCells(view.board), signOf(view.toMove), view.quiet, view.seen.map(unpack));
  return search(board, effort, random)!;
}
