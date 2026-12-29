/** Spades for four in two teams: seats 0 and 2 against seats 1 and 3. Seat 0 is the person. */
import type { DeckCard } from '../cards';
import {
  copyCards,
  copyPlays,
  copyTricks,
  dealerOf,
  dealHands,
  following,
  HAND,
  isRecord,
  leadable,
  matches,
  nextSeat,
  playedIds,
  SEATS,
  trickWinner,
  type Play,
  type Trick,
} from '../tricks';
import type { TurnEngine } from '../types';

export type SpadesMove =
  | { type: 'bid'; tricks: number } // 0 is nil
  | { type: 'play'; card: string }
  | { type: 'collect' } // clears the finished trick away
  | { type: 'nextHand' };

/** A finished hand: what each seat bid and how many tricks it took. */
export interface HandRecord {
  bids: number[];
  taken: number[];
}

export interface SpadesState {
  seed: number;
  /** Counts from 0. */
  hand: number;
  phase: 'bidding' | 'playing' | 'finished';
  hands: DeckCard[][];
  bids: (number | null)[];
  /** The collected tricks of this hand. */
  tricks: Trick[];
  /** The trick on the table. All four cards stay until 'collect'. */
  trick: Play[];
  history: HandRecord[];
}

/** What a person in one seat can know. */
export interface SpadesView {
  seat: number;
  handNumber: number;
  phase: SpadesState['phase'];
  dealer: number;
  turn: number;
  hand: DeckCard[];
  /** How many cards each seat holds. */
  counts: number[];
  bids: (number | null)[];
  trick: Play[];
  /** Who takes the finished trick on the table; null while it is not finished. */
  winner: number | null;
  tricks: Trick[];
  /** How many tricks each seat has collected this hand. */
  taken: number[];
  broken: boolean;
  history: HandRecord[];
  /** By team: seats 0 and 2, then seats 1 and 3. */
  scores: number[];
  /** Bags by team that have not cost anything yet, 0 to 9. */
  bags: number[];
  winners: number[] | null;
}

const TARGET = 500;
const NIL = 100;
const BAG_LIMIT = 10;
const BAG_COST = 100;

export const teamOf = (seat: number) => seat % 2;
export const partnerOf = (seat: number) => (seat + 2) % SEATS;

/**
 * What one team makes of a hand, before any cost for ten bags. Each nil counts on its own. The
 * tricks of a nil that failed go to the team's contract like any others, so they can make it or
 * be bags. With two nils the contract is nothing, and any trick is a bag.
 */
export function teamHand({ bids, taken }: HandRecord, team: number): { points: number; bags: number } {
  const seats = [team, team + 2];
  const contract = bids[team]! + bids[team + 2]!;
  const tricks = taken[team]! + taken[team + 2]!;
  const nils = seats.reduce((sum, i) => sum + (bids[i] ? 0 : taken[i] ? -NIL : NIL), 0);
  const made = tricks >= contract;
  const bags = made ? tricks - contract : 0;
  return { points: nils + (made ? contract * 10 + bags : contract * -10), bags };
}

/** Team scores over the hands so far. They can fall below nothing, and there is no lower limit. */
export function totals(history: HandRecord[]): { scores: number[]; bags: number[] } {
  const scores = [0, 0];
  const bags = [0, 0];
  for (const record of history) {
    for (const team of [0, 1]) {
      const hand = teamHand(record, team);
      const total = bags[team]! + hand.bags;
      scores[team]! += hand.points - Math.floor(total / BAG_LIMIT) * BAG_COST;
      bags[team] = total % BAG_LIMIT;
    }
  }
  return { scores, bags };
}

function winnersOf(history: HandRecord[]): number[] | null {
  const [us, them] = totals(history).scores as [number, number];
  if (Math.max(us, them) < TARGET || us === them) return null;
  return us > them ? [0, 2] : [1, 3];
}

const isBroken = (tricks: Trick[], trick: Play[]) =>
  [...tricks.map((t) => t.plays), trick].some((plays) => plays.some((p) => p.card.suit === 'S'));

const tricksTaken = (tricks: Trick[]) =>
  [0, 1, 2, 3].map((seat) => tricks.filter((t) => t.winner === seat).length);

function startHand(seed: number, hand: number, history: HandRecord[]): SpadesState {
  return {
    seed,
    hand,
    phase: 'bidding',
    hands: dealHands(seed, hand),
    bids: [null, null, null, null],
    tricks: [],
    trick: [],
    history,
  };
}

function turn(s: SpadesState): number {
  const first = nextSeat(dealerOf(s.hand));
  if (s.phase === 'bidding') return (first + s.bids.filter((b) => b !== null).length) % SEATS;
  if (s.phase === 'finished' || s.trick.length === SEATS) return 0;
  if (s.trick.length) return (s.trick[0]!.seat + s.trick.length) % SEATS;
  return s.tricks.at(-1)?.winner ?? first;
}

/** The cards of `hand` that may be played next. */
export const legalCards = (hand: DeckCard[], trick: Play[], tricks: Trick[]): DeckCard[] =>
  trick.length
    ? following(hand, trick[0]!.card.suit)
    : leadable(hand, 'S', isBroken(tricks, trick));

const seatCards = (s: SpadesState) => legalCards(s.hands[turn(s)] ?? [], s.trick, s.tricks);

const outcome = (s: SpadesState) => {
  const winners = s.phase === 'finished' ? winnersOf(s.history) : null;
  return winners && { winners };
};

function legalMoves(s: SpadesState): SpadesMove[] {
  if (s.phase === 'finished') return outcome(s) ? [] : [{ type: 'nextHand' }];
  if (s.phase === 'bidding') {
    return Array.from({ length: HAND + 1 }, (_, tricks) => ({ type: 'bid', tricks }));
  }
  if (s.trick.length === SEATS) return [{ type: 'collect' }];
  return seatCards(s).map((c) => ({ type: 'play', card: c.id }));
}

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= HAND;

function apply(s: SpadesState, m: SpadesMove): SpadesState {
  switch (m?.type) {
    case 'bid': {
      if (s.phase !== 'bidding' || !isCount(m.tricks)) return s;
      const seat = turn(s);
      const bids = s.bids.map((b, i) => (i === seat ? m.tricks : b));
      return { ...s, bids, phase: bids.includes(null) ? 'bidding' : 'playing' };
    }
    case 'play': {
      if (s.phase !== 'playing' || s.trick.length === SEATS) return s;
      const card = seatCards(s).find((c) => c.id === m.card);
      if (!card) return s;
      const seat = turn(s);
      const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => c !== card) : h));
      return { ...s, hands, trick: [...s.trick, { seat, card }] };
    }
    case 'collect': {
      if (s.phase !== 'playing' || s.trick.length !== SEATS) return s;
      const tricks = [...s.tricks, { plays: s.trick, winner: trickWinner(s.trick, 'S') }];
      if (tricks.length < HAND) return { ...s, tricks, trick: [] };
      const record = { bids: s.bids as number[], taken: tricksTaken(tricks) };
      return { ...s, phase: 'finished', tricks, trick: [], history: [...s.history, record] };
    }
    case 'nextHand':
      if (s.phase !== 'finished' || outcome(s)) return s;
      return startHand(s.seed, s.hand + 1, s.history);
    default:
      return s;
  }
}

export const spades: TurnEngine<SpadesState, SpadesMove> = {
  version: 1,
  create: (seed) => startHand(seed >>> 0, 0, []),
  legalMoves,
  apply,
  turn,
  outcome,
  result: (s) => {
    const over = outcome(s);
    return !over ? 'playing' : over.winners.includes(0) ? 'won' : 'lost';
  },
};

export function viewFor(s: SpadesState, seat: number): SpadesView {
  return {
    seat,
    handNumber: s.hand,
    phase: s.phase,
    dealer: dealerOf(s.hand),
    turn: turn(s),
    hand: copyCards(s.hands[seat]!),
    counts: s.hands.map((h) => h.length),
    bids: [...s.bids],
    trick: copyPlays(s.trick),
    winner: s.trick.length === SEATS ? trickWinner(s.trick, 'S') : null,
    tricks: copyTricks(s.tricks),
    taken: tricksTaken(s.tricks),
    broken: isBroken(s.tricks, s.trick),
    history: s.history.map((h) => ({ bids: [...h.bids], taken: [...h.taken] })),
    ...totals(s.history),
    winners: outcome(s)?.winners ?? null,
  };
}

const isCounts = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length === SEATS && Array.from(v).every(isCount);

const isHandRecord = (v: unknown): v is HandRecord =>
  isRecord(v) && isCounts(v.bids) && isCounts(v.taken) && v.taken.reduce((a, b) => a + b) === HAND;

/**
 * Checks data of unknown origin, such as a saved game, before it is played. The seed decides every
 * deal, so the hand is played again from the start and has to come out the same.
 */
export function isSpadesState(d: unknown): d is SpadesState {
  if (!isRecord(d)) return false;
  const { seed, hand, phase, bids, tricks, trick, history } = d;
  if (!Number.isInteger(seed) || (seed as number) >>> 0 !== seed) return false;
  if (!Array.isArray(history) || !Array.from(history).every(isHandRecord)) return false;
  if (!Number.isInteger(hand) || (hand as number) < 0) return false;
  if (history.length !== (hand as number) + (phase === 'finished' ? 1 : 0)) return false;
  if (history.slice(0, hand as number).some((_, i) => winnersOf(history.slice(0, i + 1)))) return false;
  if (!Array.isArray(bids) || bids.length !== SEATS) return false;
  if (!Array.isArray(tricks) || tricks.length > HAND) return false;

  let s = startHand(seed as number, hand as number, history.slice(0, hand as number));
  const moves: SpadesMove[] = [];
  for (let i = 0; i < SEATS; i++) {
    const tricks = bids[(turn(s) + i) % SEATS];
    if (tricks === null) break;
    moves.push({ type: 'bid', tricks });
  }
  for (const t of tricks) {
    const ids = isRecord(t) ? playedIds(t.plays) : null;
    if (!ids) return false;
    moves.push(...ids.map((card): SpadesMove => ({ type: 'play', card })), { type: 'collect' });
  }
  const last = playedIds(trick);
  if (!last) return false;
  moves.push(...last.map((card): SpadesMove => ({ type: 'play', card })));

  for (const m of moves) {
    const next = apply(s, m);
    if (next === s) return false;
    s = next;
  }
  return matches(s, d);
}
