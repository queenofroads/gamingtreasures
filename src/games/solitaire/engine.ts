/** Klondike solitaire rules. The last item of every pile is its top card. */
import { createRandom } from '../../lib/random';
import { shuffledDeck, SUITS, type DeckCard, type Suit } from '../cards';
import type { Engine } from '../types';

export interface PlayingCard extends DeckCard {
  up: boolean;
}

export type Pile =
  | { kind: 'waste' }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; index: number };

export type Move =
  | { type: 'draw' }
  | { type: 'recycle' }
  | { type: 'move'; from: Pile; count: number; to: Pile };

export interface SolitaireState {
  drawCount: 1 | 3;
  stock: PlayingCard[];
  waste: PlayingCard[];
  foundations: PlayingCard[][];
  tableau: PlayingCard[][];
  moves: number;
}

const RANKS = 13;
const FOUNDATIONS = 4;
const COLUMNS = 7;
const CARDS = SUITS.length * RANKS;

const isRed = (c: PlayingCard) => c.suit === 'H' || c.suit === 'D';

/** True when `card` may sit on `below` in the tableau. */
const stacks = (card: PlayingCard, below: PlayingCard) =>
  below.rank === card.rank + 1 && isRed(below) !== isRed(card);

function create(seed: number, options: unknown): SolitaireState {
  const drawCount = (options as { drawCount?: unknown } | null | undefined)?.drawCount === 3 ? 3 : 1;
  const cards = shuffledDeck(createRandom(seed)).map((c) => ({ ...c, up: false }));
  const tableau = Array.from({ length: COLUMNS }, (_, column) =>
    cards.splice(0, column + 1).map((c, i) => (i === column ? { ...c, up: true } : c)),
  );
  return {
    drawCount,
    stock: cards,
    waste: [],
    foundations: Array.from({ length: FOUNDATIONS }, () => []),
    tableau,
    moves: 0,
  };
}

function pileAt(s: SolitaireState, pile: Pile): PlayingCard[] | undefined {
  if (pile.kind === 'waste') return s.waste;
  const piles =
    pile.kind === 'foundation' ? s.foundations : pile.kind === 'tableau' ? s.tableau : undefined;
  return piles && Number.isInteger(pile.index) ? piles[pile.index] : undefined;
}

/** The cards a move would carry, or null when the move breaks a rule. */
function carried(s: SolitaireState, from: Pile, count: number, to: Pile): PlayingCard[] | null {
  const source = pileAt(s, from);
  const target = pileAt(s, to);
  if (!source || !target || source === target || to.kind === 'waste') return null;
  if (!Number.isInteger(count) || count < 1 || count > source.length) return null;
  if (count > 1 && (from.kind !== 'tableau' || to.kind !== 'tableau')) return null;

  const cards = source.slice(-count);
  if (!cards.every((c, i) => c.up && (i === 0 || stacks(c, cards[i - 1]!)))) return null;

  const first = cards[0]!;
  const top = target.at(-1);
  if (to.kind === 'foundation') {
    // Moving an ace from one foundation to another changes nothing in the game.
    if (from.kind === 'foundation') return null;
    const fits = top ? first.suit === top.suit && first.rank === top.rank + 1 : first.rank === 1;
    return fits ? cards : null;
  }
  const fits = top ? top.up && stacks(first, top) : first.rank === RANKS;
  return fits ? cards : null;
}

function apply(s: SolitaireState, m: Move): SolitaireState {
  const moves = s.moves + 1;

  if (m.type === 'draw') {
    if (!s.stock.length) return s;
    const drawn = s.stock
      .slice(-s.drawCount)
      .reverse()
      .map((c) => ({ ...c, up: true }));
    return { ...s, stock: s.stock.slice(0, -drawn.length), waste: [...s.waste, ...drawn], moves };
  }

  if (m.type === 'recycle') {
    if (s.stock.length || !s.waste.length) return s;
    const stock = [...s.waste].reverse().map((c) => ({ ...c, up: false }));
    return { ...s, stock, waste: [], moves };
  }

  if (m.type !== 'move') return s;
  const cards = carried(s, m.from, m.count, m.to);
  if (!cards) return s;

  const next = { ...s, foundations: [...s.foundations], tableau: [...s.tableau], moves };
  const put = (pile: Pile, value: PlayingCard[]) => {
    if (pile.kind === 'waste') next.waste = value;
    else if (pile.kind === 'foundation') next.foundations[pile.index] = value;
    else next.tableau[pile.index] = value;
  };

  const rest = pileAt(s, m.from)!.slice(0, -cards.length);
  const uncovered = rest.at(-1);
  if (uncovered && !uncovered.up) rest[rest.length - 1] = { ...uncovered, up: true };
  put(m.from, rest);
  put(m.to, [...pileAt(s, m.to)!, ...cards]);
  return next;
}

function legalMoves(s: SolitaireState): Move[] {
  const result: Move[] = [];
  if (s.stock.length) result.push({ type: 'draw' });
  else if (s.waste.length) result.push({ type: 'recycle' });

  const foundations = s.foundations.map((_, index): Pile => ({ kind: 'foundation', index }));
  const columns = s.tableau.map((_, index): Pile => ({ kind: 'tableau', index }));
  const targets = [...foundations, ...columns];

  for (const from of [{ kind: 'waste' } as Pile, ...targets]) {
    const length = pileAt(s, from)!.length;
    for (let count = 1; count <= (from.kind === 'tableau' ? length : Math.min(length, 1)); count++) {
      for (const to of targets) {
        if (carried(s, from, count, to)) result.push({ type: 'move', from, count, to });
      }
    }
  }
  return result;
}

export const solitaire: Engine<SolitaireState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  result: (s) => (s.foundations.flat().length === CARDS ? 'won' : 'playing'),
};

/** The move sending the top card of `from` to the first foundation that takes it. */
export function foundationMove(s: SolitaireState, from: Pile): Move | null {
  for (let index = 0; index < FOUNDATIONS; index++) {
    const to: Pile = { kind: 'foundation', index };
    if (carried(s, from, 1, to)) return { type: 'move', from, count: 1, to };
  }
  return null;
}

export function canAutoFinish(s: SolitaireState): boolean {
  return !s.stock.length && !s.waste.length && s.tableau.every((column) => column.every((c) => c.up));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function isCard(v: unknown): v is PlayingCard {
  if (!isRecord(v)) return false;
  const { id, suit, rank, up } = v;
  return (
    SUITS.includes(suit as Suit) &&
    Number.isInteger(rank) &&
    (rank as number) >= 1 &&
    (rank as number) <= RANKS &&
    id === `${suit}${rank}` &&
    typeof up === 'boolean'
  );
}

// Array.from turns holes into undefined, so a sparse array cannot slip past `every`.
const isPile = (v: unknown): v is PlayingCard[] => Array.isArray(v) && Array.from(v).every(isCard);

const isPiles = (v: unknown, length: number): v is PlayingCard[][] =>
  Array.isArray(v) && v.length === length && Array.from(v).every(isPile);

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isSolitaireState(d: unknown): d is SolitaireState {
  if (!isRecord(d)) return false;
  const { drawCount, stock, waste, foundations, tableau, moves } = d;
  if (drawCount !== 1 && drawCount !== 3) return false;
  if (!Number.isSafeInteger(moves) || (moves as number) < 0) return false;
  if (!isPile(stock) || !isPile(waste)) return false;
  if (!isPiles(foundations, FOUNDATIONS) || !isPiles(tableau, COLUMNS)) return false;

  // Every card passed isCard, so 52 distinct ids means exactly the full deck.
  const cards = [stock, waste, ...foundations, ...tableau].flat();
  if (cards.length !== CARDS || new Set(cards.map((c) => c.id)).size !== CARDS) return false;

  return (
    stock.every((c) => !c.up) &&
    waste.every((c) => c.up) &&
    foundations.every((pile) =>
      pile.every((c, i) => c.up && c.rank === i + 1 && c.suit === pile[0]!.suit),
    ) &&
    tableau.every(
      (column) =>
        (column.at(-1)?.up ?? true) && column.every((c, i) => c.up || !column[i - 1]?.up),
    )
  );
}
