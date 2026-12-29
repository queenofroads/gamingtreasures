/** FreeCell rules. The last item of every pile is its top card. */
import { createRandom } from '../../lib/random';
import { shuffledDeck, SUITS, type DeckCard, type Suit } from '../cards';
import type { Engine } from '../types';

export type Pile =
  | { kind: 'cell'; index: number }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; index: number };

/** `count` is more than 1 only for a run from one column to another. */
export type Move = { type: 'move'; from: Pile; count: number; to: Pile };

export interface FreeCellState {
  cells: (DeckCard | null)[];
  /** Any ace may start any empty foundation. Cards never leave a foundation. */
  foundations: DeckCard[][];
  tableau: DeckCard[][];
  moves: number;
}

export const CELLS = 4;
export const FOUNDATIONS = 4;
export const COLUMNS = 8;
const RANKS = 13;
const CARDS = SUITS.length * RANKS;

const isRed = (c: DeckCard) => c.suit === 'H' || c.suit === 'D';

/** True when `card` may sit on `below` in a column. */
const stacks = (card: DeckCard, below: DeckCard) =>
  below.rank === card.rank + 1 && isRed(below) !== isRed(card);

function create(seed: number, _options: unknown): FreeCellState {
  const deck = shuffledDeck(createRandom(seed));
  // Dealt one card to each column in turn, so the first four columns get seven.
  const tableau = Array.from({ length: COLUMNS }, (_, column) =>
    deck.filter((_, i) => i % COLUMNS === column),
  );
  return {
    cells: Array.from({ length: CELLS }, () => null),
    foundations: Array.from({ length: FOUNDATIONS }, () => []),
    tableau,
    moves: 0,
  };
}

/** The cards of a pile (a cell holds none or one), or undefined for a pile that does not exist. */
function pileAt(s: FreeCellState, pile: Pile): DeckCard[] | undefined {
  if (!Number.isInteger(pile.index)) return undefined;
  if (pile.kind === 'cell') {
    const held = s.cells[pile.index];
    return held === undefined ? undefined : held ? [held] : [];
  }
  if (pile.kind === 'foundation') return s.foundations[pile.index];
  return pile.kind === 'tableau' ? s.tableau[pile.index] : undefined;
}

/** The longest run that can be moved to column `target` with the space now free. */
export function maxRun(s: FreeCellState, target: number): number {
  const free = s.cells.filter((c) => c === null).length;
  const empty = s.tableau.filter((column, i) => i !== target && !column.length).length;
  return (free + 1) * 2 ** empty;
}

/** The cards a move would carry, or null when the move breaks a rule. */
function carried(s: FreeCellState, from: Pile, count: number, to: Pile): DeckCard[] | null {
  const source = pileAt(s, from);
  const target = pileAt(s, to);
  if (!source || !target || from.kind === 'foundation') return null;
  if (from.kind === to.kind && (from.index === to.index || from.kind === 'cell')) return null;
  if (!Number.isInteger(count) || count < 1 || count > source.length) return null;
  if (count > 1 && (from.kind !== 'tableau' || to.kind !== 'tableau')) return null;

  const cards = source.slice(-count);
  if (!cards.every((c, i) => i === 0 || stacks(c, cards[i - 1]!))) return null;

  const first = cards[0]!;
  const top = target.at(-1);
  if (to.kind === 'cell') return top ? null : cards;
  if (to.kind === 'foundation') {
    const fits = top ? first.suit === top.suit && first.rank === top.rank + 1 : first.rank === 1;
    return fits ? cards : null;
  }
  if (count > maxRun(s, to.index)) return null;
  return !top || stacks(first, top) ? cards : null;
}

function apply(s: FreeCellState, m: Move): FreeCellState {
  if (m.type !== 'move') return s;
  const cards = carried(s, m.from, m.count, m.to);
  if (!cards) return s;

  const next: FreeCellState = {
    cells: [...s.cells],
    foundations: [...s.foundations],
    tableau: [...s.tableau],
    moves: s.moves + 1,
  };
  const put = (pile: Pile, value: DeckCard[]) => {
    if (pile.kind === 'cell') next.cells[pile.index] = value[0] ?? null;
    else if (pile.kind === 'foundation') next.foundations[pile.index] = value;
    else next.tableau[pile.index] = value;
  };
  put(m.from, pileAt(s, m.from)!.slice(0, -cards.length));
  put(m.to, [...pileAt(s, m.to)!, ...cards]);
  return next;
}

const pilesOf = (kind: Pile['kind'], length: number): Pile[] =>
  Array.from({ length }, (_, index) => ({ kind, index }));

function legalMoves(s: FreeCellState): Move[] {
  const sources = [...pilesOf('cell', CELLS), ...pilesOf('tableau', COLUMNS)];
  const targets = [...pilesOf('foundation', FOUNDATIONS), ...sources];
  const result: Move[] = [];
  for (const from of sources) {
    const length = pileAt(s, from)!.length;
    for (let count = 1; count <= length; count++) {
      for (const to of targets) {
        if (carried(s, from, count, to)) result.push({ type: 'move', from, count, to });
      }
    }
  }
  return result;
}

export const freecell: Engine<FreeCellState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  result: (s) => (s.foundations.flat().length === CARDS ? 'won' : 'playing'),
};

/** False once the player is stuck (and after winning). result() stays 'playing' when stuck. */
export const hasLegalMove = (s: FreeCellState): boolean => legalMoves(s).length > 0;

/** The move sending the top card of a cell or column to the first foundation that takes it. */
export function foundationMove(s: FreeCellState, from: Pile): Move | null {
  for (let index = 0; index < FOUNDATIONS; index++) {
    const to: Pile = { kind: 'foundation', index };
    if (carried(s, from, 1, to)) return { type: 'move', from, count: 1, to };
  }
  return null;
}

/**
 * True when no column has a card under a higher one. The lowest card left is then always free,
 * so repeating foundationMove over the cells and columns finishes the game.
 */
export function canAutoFinish(s: FreeCellState): boolean {
  return s.tableau.every((column) => column.every((c, i) => i === 0 || column[i - 1]!.rank >= c.rank));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function isCard(v: unknown): v is DeckCard {
  if (!isRecord(v)) return false;
  const { id, suit, rank } = v;
  return (
    SUITS.includes(suit as Suit) &&
    Number.isInteger(rank) &&
    (rank as number) >= 1 &&
    (rank as number) <= RANKS &&
    id === `${suit}${rank}`
  );
}

// Array.from turns holes into undefined, so a sparse array cannot slip past `every`.
const isListOf = <T>(v: unknown, item: (x: unknown) => x is T, length?: number): v is T[] =>
  Array.isArray(v) && (length === undefined || v.length === length) && Array.from(v).every(item);

const isPile = (v: unknown): v is DeckCard[] => isListOf(v, isCard);
const isCell = (v: unknown): v is DeckCard | null => v === null || isCard(v);

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isFreeCellState(d: unknown): d is FreeCellState {
  if (!isRecord(d)) return false;
  const { cells, foundations, tableau, moves } = d;
  if (!Number.isInteger(moves) || (moves as number) < 0) return false;
  if (!isListOf(cells, isCell, CELLS)) return false;
  if (!isListOf(foundations, isPile, FOUNDATIONS) || !isListOf(tableau, isPile, COLUMNS)) return false;

  const cards = [...cells.filter((c) => c !== null), ...foundations.flat(), ...tableau.flat()];
  if (cards.length !== CARDS || new Set(cards.map((c) => c.id)).size !== CARDS) return false;

  return foundations.every((pile) =>
    pile.every((c, i) => c.rank === i + 1 && c.suit === pile[0]!.suit),
  );
}
