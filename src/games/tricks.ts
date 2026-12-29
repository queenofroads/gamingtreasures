/** What Hearts and Spades share: dealing, following suit, who wins a trick, and guessing hidden hands. */
import { createRandom, shuffle } from '../lib/random';
import { shuffledDeck, SUITS, type DeckCard, type Suit } from './cards';

export const SEATS = 4;
export const HAND = 13;

export interface Play {
  seat: number;
  card: DeckCard;
}

/** A trick that has been collected. The leader is `plays[0].seat`. */
export interface Trick {
  plays: Play[];
  winner: number;
}

/** Aces are high here, though the shared card type counts them as 1. */
export const power = (card: DeckCard) => (card.rank === 1 ? 14 : card.rank);

export const nextSeat = (seat: number) => (seat + 1) % SEATS;

/** The deal passes one seat to the left each hand, and seat 0 sits left of the first dealer. */
export const dealerOf = (hand: number) => (hand + SEATS - 1) % SEATS;

export const sortHand = (cards: DeckCard[]) =>
  [...cards].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || power(a) - power(b));

/** Four sorted hands. Every hand of a game comes from the game's one seed and the hand's number. */
export function dealHands(seed: number, hand: number): DeckCard[][] {
  const deck = shuffledDeck(createRandom(seed ^ Math.imul(hand, 0x9e3779b1)));
  return Array.from({ length: SEATS }, (_, i) => sortHand(deck.slice(i * HAND, (i + 1) * HAND)));
}

/** The cards that follow suit, or the whole hand when none can. */
export function following(hand: DeckCard[], led: Suit): DeckCard[] {
  const same = hand.filter((c) => c.suit === led);
  return same.length ? same : hand;
}

/** The cards that may be led while `guarded` is not broken. */
export function leadable(hand: DeckCard[], guarded: Suit, broken: boolean): DeckCard[] {
  const others = broken ? hand : hand.filter((c) => c.suit !== guarded);
  return others.length ? others : hand;
}

export function trickWinner(plays: Play[], trump?: Suit): number {
  const worth = ({ card }: Play) =>
    card.suit === trump ? 100 + power(card) : card.suit === plays[0]!.card.suit ? power(card) : 0;
  return plays.reduce((best, p) => (worth(p) > worth(best) ? p : best)).seat;
}

// Views hand out copies, so nothing done to a view can reach the game it came from.
export const copyCards = (cards: DeckCard[]) => cards.map((c) => ({ ...c }));
export const copyPlays = (plays: Play[]) => plays.map((p) => ({ ...p, card: { ...p.card } }));
export const copyTricks = (tricks: Trick[]) => tricks.map((t) => ({ ...t, plays: copyPlays(t.plays) }));

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

/** True when `value` has everything `expected` has. Never throws on plain data. */
export function matches(expected: unknown, value: unknown): boolean {
  if (!isRecord(expected)) return expected === value;
  if (!isRecord(value) || Array.isArray(expected) !== Array.isArray(value)) return false;
  if (Array.isArray(expected) && expected.length !== (value as unknown as unknown[]).length) return false;
  return Object.entries(expected).every(([key, part]) => matches(part, value[key]));
}

/** The card ids of a saved list of plays, or null when it is not one. */
export function playedIds(plays: unknown): string[] | null {
  if (!Array.isArray(plays) || plays.length > SEATS) return null;
  const ids = Array.from(plays, (p) => (isRecord(p) && isRecord(p.card) ? p.card.id : null));
  return ids.every((id) => typeof id === 'string') ? (ids as string[]) : null;
}

// ---------------------------------------------------------------------------------------------
// For the bots. Cards are numbers, suit * 13 + strength, with the two at 0 and the ace at 12.
// A set of cards is one 13-bit number per suit; four hands are 16 of them, at seat * 4 + suit.

export const indexOf = (card: DeckCard) => SUITS.indexOf(card.suit) * 13 + power(card) - 2;
export const idOf = (index: number) => `${SUITS[(index / 13) | 0]}${index % 13 === 12 ? 1 : (index % 13) + 2}`;

export const highest = (set: number) => 31 - Math.clz32(set);
export const lowest = (set: number) => 31 - Math.clz32(set & -set);
export function size(set: number): number {
  let n = 0;
  for (; set; set &= set - 1) n++;
  return n;
}

/**
 * One card of each run of neighbours in a sorted hand. Two cards of a suit do the same work unless
 * one in `others` lies between them: a card another seat holds, or one on the table to be beaten.
 * The card `apart` is never the same as another.
 */
export function distinct(cards: number[], others: ArrayLike<number>, apart = -1): number[] {
  return cards.filter((card, i) => {
    const before = cards[i - 1];
    const suit = (card / 13) | 0;
    if (before === undefined || ((before / 13) | 0) !== suit) return true;
    if (before === apart || card === apart) return true;
    return (others[suit]! & ((1 << card % 13) - 1) & ~((2 << before % 13) - 1)) !== 0;
  });
}

/**
 * The suits each seat has shown it does not hold, as four bits per seat: by not following suit,
 * or by leading the guarded suit before it was broken, which is allowed only with nothing else.
 */
export function shownVoids(tricks: Play[][], guarded: Suit): number[] {
  const voids = [0, 0, 0, 0];
  let broken = false;
  for (const plays of tricks) {
    const led = plays[0]?.card.suit;
    if (led === guarded && !broken) voids[plays[0]!.seat] = 15 & ~(1 << SUITS.indexOf(guarded));
    for (const { seat, card } of plays) {
      if (card.suit !== led) voids[seat]! |= 1 << SUITS.indexOf(led!);
      if (card.suit === guarded) broken = true;
    }
  }
  return voids;
}

/**
 * One way the hidden cards could lie: `room[seat]` of them to each seat, none in a suit the seat
 * has shown it lacks. When a card fits nowhere, cards already placed are moved over to let it in.
 */
export function dealHidden(
  cards: readonly number[],
  room: readonly number[],
  voids: readonly number[],
  random: () => number,
): number[][] {
  const left = [...room];
  const placed: number[][] = room.map(() => []);
  const fits = (card: number, seat: number) => !(voids[seat]! & (1 << ((card / 13) | 0)));
  const choices = (card: number) => room.reduce((n, r, seat) => n + (r && fits(card, seat) ? 1 : 0), 0);

  const makeRoom = (seat: number, tried: number): boolean => {
    if (left[seat]! > 0) return true;
    tried |= 1 << seat;
    for (let i = 0; i < placed[seat]!.length; i++) {
      const card = placed[seat]![i]!;
      for (let to = 0; to < room.length; to++) {
        if (tried & (1 << to) || !room[to] || !fits(card, to) || !makeRoom(to, tried)) continue;
        // Making room elsewhere may have moved this very card, so look it up again.
        const at = placed[seat]!.indexOf(card);
        if (at < 0) return left[seat]! > 0;
        placed[seat]!.splice(at, 1);
        placed[to]!.push(card);
        left[seat]!++;
        left[to]!--;
        return true;
      }
    }
    return false;
  };

  const order = shuffle(cards, random)
    .map((card) => ({ card, n: choices(card) }))
    .sort((a, b) => a.n - b.n);
  for (const { card } of order) {
    let total = 0;
    for (let seat = 0; seat < room.length; seat++) if (fits(card, seat)) total += left[seat]!;
    let target = -1;
    if (total > 0) {
      let pick = random() * total;
      for (let seat = 0; seat < room.length; seat++) {
        if (!fits(card, seat) || !left[seat]) continue;
        target = seat;
        pick -= left[seat]!;
        if (pick < 0) break;
      }
    } else {
      target = room.findIndex((r, seat) => r > 0 && fits(card, seat) && makeRoom(seat, 0));
      // Only a view that contradicts itself gets here; the bot must still have some deal to play.
      if (target < 0) target = left.findIndex((r) => r > 0);
      if (target < 0) continue;
    }
    placed[target]!.push(card);
    left[target]!--;
  }
  return placed;
}
