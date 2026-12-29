/** Crazy Eights rules. Seat 0 is the person; play goes round by seat number. */
import { createRandom, shuffle } from '../../lib/random';
import { shuffledDeck, SUITS, type DeckCard, type Suit } from '../cards';
import type { TurnEngine } from '../types';

export interface CrazyEightsOptions {
  bots: 1 | 2 | 3;
}

export type Move =
  /** `suit` is the suit named with an eight, and is given for eights only. */
  { type: 'play'; card: string; suit?: Suit } | { type: 'draw' } | { type: 'pass' };

export interface CrazyEightsState {
  /** One hand per seat, newest card last. */
  hands: DeckCard[][];
  /** Face down; the last card is drawn next. */
  stock: DeckCard[];
  /** The last card is on top. */
  discard: DeckCard[];
  /** The suit to follow: that of the top card, or the one named with an eight. */
  suit: Suit;
  turn: number;
  /** Passes in a row. As many as there are seats ends the game. */
  passes: number;
  /** Fixes the order of the refilled stock. */
  seed: number;
  /** An empty stock is refilled once per round, so this is 0 or 1. */
  reshuffles: number;
}

/** What one seat may know. Holds no hidden card and nothing that predicts one. */
export interface CrazyEightsView {
  seat: number;
  hand: DeckCard[];
  /** Cards held by every seat, this one included, by seat number. */
  handSizes: number[];
  top: DeckCard;
  suit: Suit;
  stockSize: number;
  /** True while the one refill of the stock is still to come. */
  canRefill: boolean;
  /** The discard pile, oldest first. Cards shuffled back into the stock are no longer in it. */
  played: DeckCard[];
  turn: number;
  passes: number;
}

const RANKS = 13;
const EIGHT = 8;
const CARDS = SUITS.length * RANKS;

const top = (s: CrazyEightsState) => s.discard[s.discard.length - 1]!;

/** True when `card` may be played on `below` while `suit` is to be followed. */
export const isPlayable = (card: DeckCard, below: DeckCard, suit: Suit): boolean =>
  card.rank === EIGHT || card.suit === suit || card.rank === below.rank;

/** What a hand costs: eights 50, court cards 10, aces 1, others their rank. */
export const handValue = (hand: readonly DeckCard[]): number =>
  hand.reduce((sum, c) => sum + (c.rank === EIGHT ? 50 : Math.min(c.rank, 10)), 0);

function create(seed: number, options: unknown): CrazyEightsState {
  const asked = (options as Partial<CrazyEightsOptions> | null | undefined)?.bots;
  const bots = asked === 2 || asked === 3 ? asked : 1;
  const stock = shuffledDeck(createRandom(seed));
  const size = bots === 1 ? 7 : 5;
  const hands = Array.from({ length: bots + 1 }, () => stock.splice(-size));
  // The topmost card that is not an eight starts the discards.
  const first = stock.findLastIndex((c) => c.rank !== EIGHT);
  const discard = stock.splice(first, 1);
  return {
    hands,
    stock,
    discard,
    suit: discard[0]!.suit,
    turn: 0,
    passes: 0,
    seed: seed >>> 0,
    reshuffles: 0,
  };
}

/** The winning seats, or null while the game goes on. */
function winners(s: CrazyEightsState): number[] | null {
  const out = s.hands.findIndex((h) => !h.length);
  if (out >= 0) return [out];
  if (s.passes < s.hands.length) return null;
  const values = s.hands.map(handValue);
  const lowest = Math.min(...values);
  return values.flatMap((v, seat) => (v === lowest ? [seat] : []));
}

const REFILLS = 1;

const canDraw = (stockSize: number, discardSize: number, canRefill: boolean) =>
  stockSize > 0 || (canRefill && discardSize > 1);

/** The moves open to a hand, from nothing but what its holder can see. */
export function movesFor(
  view: Pick<CrazyEightsView, 'hand' | 'top' | 'suit' | 'stockSize' | 'played' | 'canRefill'>,
): Move[] {
  const moves = view.hand
    .filter((c) => isPlayable(c, view.top, view.suit))
    .flatMap((c): Move[] =>
      c.rank === EIGHT
        ? SUITS.map((suit) => ({ type: 'play', card: c.id, suit }))
        : [{ type: 'play', card: c.id }],
    );
  if (moves.length) return moves;
  return [{ type: canDraw(view.stockSize, view.played.length, view.canRefill) ? 'draw' : 'pass' }];
}

function legalMoves(s: CrazyEightsState): Move[] {
  if (winners(s)) return [];
  return movesFor({
    hand: s.hands[s.turn]!,
    top: top(s),
    suit: s.suit,
    stockSize: s.stock.length,
    canRefill: s.reshuffles < REFILLS,
    played: s.discard,
  });
}

function apply(s: CrazyEightsState, m: Move): CrazyEightsState {
  const legal = legalMoves(s).some(
    (l) =>
      l.type === m.type &&
      (l.type !== 'play' || (m.type === 'play' && l.card === m.card && l.suit === m.suit)),
  );
  if (!legal) return s;
  const next = (s.turn + 1) % s.hands.length;
  const withHand = (hand: DeckCard[]) => s.hands.map((h, i) => (i === s.turn ? hand : h));

  if (m.type === 'pass') return { ...s, turn: next, passes: s.passes + 1 };

  const hand = s.hands[s.turn]!;
  if (m.type === 'draw') {
    let { stock, discard, reshuffles } = s;
    if (!stock.length) {
      // Mixed so that the refill does not repeat the order of the deal.
      const mixed = (s.seed ^ 0x9e3779b9) >>> 0;
      stock = shuffle(discard.slice(0, -1), createRandom(mixed));
      discard = [top(s)];
      reshuffles++;
    }
    return {
      ...s,
      hands: withHand([...hand, stock[stock.length - 1]!]),
      stock: stock.slice(0, -1),
      discard,
      reshuffles,
      passes: 0,
    };
  }

  const card = hand.find((c) => c.id === m.card)!;
  const rest = hand.filter((c) => c !== card);
  return {
    ...s,
    hands: withHand(rest),
    discard: [...s.discard, card],
    suit: m.suit ?? card.suit,
    // Whoever goes out keeps the turn; it means nothing once the game is over.
    turn: rest.length ? next : s.turn,
    passes: 0,
  };
}

export const crazyEights: TurnEngine<CrazyEightsState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  // A shared first place counts as a draw for the person.
  result: (s) => {
    const won = winners(s);
    if (!won) return 'playing';
    if (!won.includes(0)) return 'lost';
    return won.length > 1 ? 'draw' : 'won';
  },
  turn: (s) => s.turn,
  outcome: (s) => {
    const won = winners(s);
    return won && { winners: won };
  },
};

export function viewFor(s: CrazyEightsState, seat: number): CrazyEightsView {
  return {
    seat,
    hand: [...s.hands[seat]!],
    handSizes: s.hands.map((h) => h.length),
    top: top(s),
    suit: s.suit,
    stockSize: s.stock.length,
    canRefill: s.reshuffles < REFILLS,
    played: [...s.discard],
    turn: s.turn,
    passes: s.passes,
  };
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
const isPile = (v: unknown): v is DeckCard[] => Array.isArray(v) && Array.from(v).every(isCard);

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isCrazyEightsState(d: unknown): d is CrazyEightsState {
  if (!isRecord(d)) return false;
  const { hands, stock, discard, suit, turn, passes, seed, reshuffles } = d;
  if (!Array.isArray(hands) || hands.length < 2 || hands.length > 4) return false;
  if (!Array.from(hands).every(isPile) || !isPile(stock) || !isPile(discard)) return false;
  if (!discard.length || !SUITS.includes(suit as Suit)) return false;
  if (![turn, passes, seed, reshuffles].every(isCount)) return false;
  const seats = hands.length;
  if ((turn as number) >= seats || (passes as number) > seats) return false;
  if ((reshuffles as number) > REFILLS) return false;

  const cards = [...(hands as DeckCard[][]).flat(), ...stock, ...discard];
  if (cards.length !== CARDS || new Set(cards.map((c) => c.id)).size !== CARDS) return false;

  const shown = discard[discard.length - 1]!;
  if (shown.rank !== EIGHT && suit !== shown.suit) return false;
  const empty = (hands as DeckCard[][]).filter((h) => !h.length).length;
  if (empty > 1) return false;
  // Passing happens only with nothing to draw, and ends any chance of going out.
  const refill = (reshuffles as number) < REFILLS;
  return passes === 0 || (empty === 0 && !canDraw(stock.length, discard.length, refill));
}
