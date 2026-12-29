import { createRandom } from '../../lib/random';
import { LOST, search, type Effort, type SearchBoard } from '../search';
import type { BotLevel } from '../types';
import { COLUMNS, LINES, ROWS, fourInARow, type FourMove, type FourView } from './engine';

const CELLS = COLUMNS * ROWS;

const LEVELS: Record<BotLevel, Effort> = {
  easy: { depth: 2, positions: 1_000, spread: 24, settle: false },
  normal: { depth: 4, positions: 5_000, spread: 4, settle: true },
  hard: { depth: CELLS, positions: 200_000, spread: 1, settle: true },
};

/** Now and then easy looks only at its own next disc, missing what the other player threatens. */
const SLIP_CHANCE = 0.4;
const SLIP: Effort = { depth: 1, positions: 100, spread: 40, settle: false };

const MIDDLE_FIRST = [3, 2, 4, 1, 5, 0, 6];

/** Worth of a line that only one player has discs in, by how many. */
const LINE_WORTH = [0, 1, 4, 12, 0];
/**
 * Extra for three with a gap this player tends to get. As the board fills up, the first
 * player gets the odd rows counted from the bottom and the second player the even ones.
 */
const GOOD_GAP = 20;

const LINES_AT = Array.from({ length: CELLS }, (_, cell) =>
  LINES.flatMap((line, index) => (line.includes(cell) ? [index] : [])),
);

const random = createRandom(4);
const part = () => Math.floor(random() * 2 ** 26);
/** Two random numbers per disc and cell; together they name a position. */
const HIGH = Array.from({ length: 2 * CELLS }, part);
const LOW = Array.from({ length: 2 * CELLS }, part);

class Board implements SearchBoard<number> {
  readonly mustCapture = false;
  private readonly filled = new Int8Array(COLUMNS);
  /** Discs in each line, for the first and second player in turn. */
  private readonly counts = new Uint8Array(LINES.length * 2);
  /** The empty cells of each line, combined with ^, so a single one left is its own number. */
  private readonly gaps = Uint8Array.from(LINES, (line) => line.reduce((all, cell) => all ^ cell, 0));
  private readonly played: number[] = [];
  private value = 0; // from the first player's side
  private won = false;
  private high = 0;
  private low = 0;

  /** A careful board sees at once that a win must be taken or stopped. */
  constructor(private readonly careful: boolean) {}

  moves(): number[] {
    const urgent = this.careful ? this.urgent() : null;
    if (urgent !== null) return [urgent];
    return MIDDLE_FIRST.filter((column) => this.filled[column]! < ROWS);
  }

  captures(): number[] {
    return [];
  }

  make(column: number): boolean {
    const cell = (ROWS - 1 - this.filled[column]!) * COLUMNS + column;
    const side = this.played.length % 2;
    this.filled[column]!++;
    this.played.push(column);
    this.place(cell, side, 1);
    return true;
  }

  unmake(): void {
    const column = this.played.pop()!;
    this.filled[column]!--;
    this.place((ROWS - 1 - this.filled[column]!) * COLUMNS + column, this.played.length % 2, -1);
    this.won = false;
  }

  private place(cell: number, side: number, change: 1 | -1): void {
    this.high ^= HIGH[side * CELLS + cell]!;
    this.low ^= LOW[side * CELLS + cell]!;
    for (const line of LINES_AT[cell]!) {
      this.value -= this.worth(line);
      const count = (this.counts[line * 2 + side]! += change);
      this.gaps[line]! ^= cell;
      this.value += this.worth(line);
      if (count === 4) this.won = true;
    }
  }

  private worth(line: number): number {
    const mine = this.counts[line * 2]!;
    const theirs = this.counts[line * 2 + 1]!;
    if (mine && theirs) return 0;
    const value = LINE_WORTH[mine]! - LINE_WORTH[theirs]!;
    if (mine !== 3 && theirs !== 3) return value;
    const oddRow = (ROWS - Math.floor(this.gaps[line]! / COLUMNS)) % 2 === 1;
    if (mine) return oddRow ? value + GOOD_GAP : value;
    return oddRow ? value : value - GOOD_GAP;
  }

  decided(): number | null {
    if (this.won) return LOST;
    return this.played.length === CELLS ? 0 : null;
  }

  stuck(): number {
    return 0;
  }

  score(): number {
    return this.played.length % 2 ? -this.value : this.value;
  }

  threatened(): boolean {
    return this.urgent() !== null;
  }

  /** The column that wins now, or failing that the one where the other player would. */
  private urgent(): number | null {
    const side = this.played.length % 2;
    let stop: number | null = null;
    for (const column of MIDDLE_FIRST) {
      const filled = this.filled[column]!;
      if (filled === ROWS) continue;
      for (const line of LINES_AT[(ROWS - 1 - filled) * COLUMNS + column]!) {
        if (this.counts[line * 2 + side] === 3) return column;
        if (this.counts[line * 2 + 1 - side] === 3) stop = column;
      }
    }
    return stop;
  }

  key(): number {
    return this.high * 2 ** 26 + this.low;
  }
}

/** The bot's move for the player whose turn it is. The game must not be over. */
export function chooseMove(view: FourView, level: BotLevel, random: () => number): FourMove {
  if (fourInARow.outcome(view)) throw new Error('The game is over');
  const effort = level === 'easy' && random() < SLIP_CHANCE ? SLIP : LEVELS[level];
  const board = new Board(effort !== SLIP);
  for (const column of view.moves) board.make(column);
  return { column: search(board, effort, random)! };
}
