/** Hearts for four, each alone. Seats run clockwise, and seat 0 is the person at the device. */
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
  playedIds,
  SEATS,
  sortHand,
  trickWinner,
  type Play,
  type Trick,
} from '../tricks';
import type { TurnEngine } from '../types';

export type PassDirection = 'left' | 'right' | 'across' | 'none';

export type HeartsMove =
  | { type: 'pass'; cards: string[] } // three card ids, in any order
  | { type: 'play'; card: string }
  | { type: 'collect' } // clears the finished trick away
  | { type: 'nextHand' };

export interface HeartsState {
  seed: number;
  /** Counts from 0. */
  hand: number;
  phase: 'passing' | 'playing' | 'finished';
  hands: DeckCard[][];
  /** What each seat gave away this hand; null until it has chosen, and in a hand without passing. */
  passed: (DeckCard[] | null)[];
  /** The collected tricks of this hand. */
  tricks: Trick[];
  /** The trick on the table. All four cards stay until 'collect'. */
  trick: Play[];
  /** The points each seat scored in every finished hand. */
  history: number[][];
}

/** What a person in one seat can know. */
export interface HeartsView {
  seat: number;
  handNumber: number;
  phase: HeartsState['phase'];
  dealer: number;
  turn: number;
  hand: DeckCard[];
  /** How many cards each seat holds. */
  counts: number[];
  direction: PassDirection;
  /** Which seats have chosen their three cards. */
  hasPassed: boolean[];
  /** The cards this seat gave away. */
  given: DeckCard[] | null;
  /** The cards this seat was given, once everybody has passed. */
  received: DeckCard[] | null;
  trick: Play[];
  /** Who takes the finished trick on the table; null while it is not finished. */
  winner: number | null;
  tricks: Trick[];
  /** Points in the tricks each seat has collected this hand, before any moon. */
  taken: number[];
  /** Who took all 26 points in a finished hand. */
  moon: number | null;
  broken: boolean;
  history: number[][];
  scores: number[];
  winners: number[] | null;
}

export const PASS = 3;
const TARGET = 100;
const ALL_POINTS = 26;
const OPENING = 'C2';
const QUEEN = 'S12';

const DIRECTIONS: readonly PassDirection[] = ['left', 'right', 'across', 'none'];
const OFFSETS: Record<PassDirection, number> = { left: 1, right: 3, across: 2, none: 0 };

export const passDirection = (hand: number): PassDirection => DIRECTIONS[hand % DIRECTIONS.length]!;

/** How many seats clockwise the passed cards travel; 0 when nothing is passed. */
export const passOffset = (hand: number) => OFFSETS[passDirection(hand)];

export const cardPoints = (card: DeckCard) => (card.suit === 'H' ? 1 : card.id === QUEEN ? 13 : 0);

const isBroken = (tricks: Trick[], trick: Play[]) =>
  [...tricks.map((t) => t.plays), trick].some((plays) => plays.some((p) => p.card.suit === 'H'));

function pointsTaken(tricks: Trick[]): number[] {
  const taken = [0, 0, 0, 0];
  for (const { plays, winner } of tricks) for (const p of plays) taken[winner]! += cardPoints(p.card);
  return taken;
}

/** What a finished hand scores: the points taken, or 26 for everybody else after a moon. */
function handScores(taken: number[]): number[] {
  const moon = taken.indexOf(ALL_POINTS);
  return moon < 0 ? taken : taken.map((_, seat) => (seat === moon ? 0 : ALL_POINTS));
}

const totals = (history: number[][]) =>
  history.reduce((sum, row) => sum.map((n, seat) => n + row[seat]!), [0, 0, 0, 0]);

function winnersOf(scores: number[]): number[] | null {
  if (Math.max(...scores) < TARGET) return null;
  const best = Math.min(...scores);
  const winners = scores.flatMap((n, seat) => (n === best ? [seat] : []));
  return winners.length === 1 ? winners : null;
}

function startHand(seed: number, hand: number, history: number[][]): HeartsState {
  return {
    seed,
    hand,
    phase: passOffset(hand) ? 'passing' : 'playing',
    hands: dealHands(seed, hand),
    passed: [null, null, null, null],
    tricks: [],
    trick: [],
    history,
  };
}

function turn(s: HeartsState): number {
  if (s.phase === 'passing') return s.passed.indexOf(null);
  if (s.phase === 'finished' || s.trick.length === SEATS) return 0;
  if (s.trick.length) return (s.trick[0]!.seat + s.trick.length) % SEATS;
  const last = s.tricks.at(-1);
  return last ? last.winner : s.hands.findIndex((hand) => hand.some((c) => c.id === OPENING));
}

/** The cards of `hand` that may be played next. */
export function legalCards(hand: DeckCard[], trick: Play[], tricks: Trick[]): DeckCard[] {
  if (!trick.length) {
    if (!tricks.length) return hand.filter((c) => c.id === OPENING);
    return leadable(hand, 'H', isBroken(tricks, trick));
  }
  const cards = following(hand, trick[0]!.card.suit);
  if (tricks.length) return cards;
  const harmless = cards.filter((c) => !cardPoints(c));
  return harmless.length ? harmless : cards;
}

const seatCards = (s: HeartsState) => legalCards(s.hands[turn(s)] ?? [], s.trick, s.tricks);

const outcome = (s: HeartsState) => {
  const winners = s.phase === 'finished' ? winnersOf(totals(s.history)) : null;
  return winners && { winners };
};

function legalMoves(s: HeartsState): HeartsMove[] {
  if (s.phase === 'finished') return outcome(s) ? [] : [{ type: 'nextHand' }];
  if (s.phase === 'passing') {
    const ids = s.hands[turn(s)]!.map((c) => c.id);
    return ids.flatMap((a, i) =>
      ids.slice(i + 1).flatMap((b, j) =>
        ids.slice(i + j + 2).map((c): HeartsMove => ({ type: 'pass', cards: [a, b, c] })),
      ),
    );
  }
  if (s.trick.length === SEATS) return [{ type: 'collect' }];
  return seatCards(s).map((c) => ({ type: 'play', card: c.id }));
}

function pass(s: HeartsState, chosen: unknown): HeartsState {
  if (s.phase !== 'passing' || !Array.isArray(chosen) || chosen.length !== PASS) return s;
  const seat = turn(s);
  const cards = s.hands[seat]!.filter((c) => chosen.includes(c.id));
  if (cards.length !== PASS) return s;

  const passed = s.passed.map((p, i) => (i === seat ? cards : p));
  const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => !cards.includes(c)) : h));
  if (passed.includes(null)) return { ...s, passed, hands };
  const from = (i: number) => (i + SEATS - passOffset(s.hand)) % SEATS;
  return {
    ...s,
    phase: 'playing',
    passed,
    hands: hands.map((h, i) => sortHand([...h, ...passed[from(i)]!])),
  };
}

function collect(s: HeartsState): HeartsState {
  if (s.phase !== 'playing' || s.trick.length !== SEATS) return s;
  const tricks = [...s.tricks, { plays: s.trick, winner: trickWinner(s.trick) }];
  if (tricks.length < HAND) return { ...s, tricks, trick: [] };
  const history = [...s.history, handScores(pointsTaken(tricks))];
  return { ...s, phase: 'finished', tricks, trick: [], history };
}

function apply(s: HeartsState, m: HeartsMove): HeartsState {
  switch (m?.type) {
    case 'pass':
      return pass(s, m.cards);
    case 'play': {
      if (s.phase !== 'playing' || s.trick.length === SEATS) return s;
      const card = seatCards(s).find((c) => c.id === m.card);
      if (!card) return s;
      const seat = turn(s);
      const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => c !== card) : h));
      return { ...s, hands, trick: [...s.trick, { seat, card }] };
    }
    case 'collect':
      return collect(s);
    case 'nextHand':
      if (s.phase !== 'finished' || outcome(s)) return s;
      return startHand(s.seed, s.hand + 1, s.history);
    default:
      return s;
  }
}

export const hearts: TurnEngine<HeartsState, HeartsMove> = {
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

export function viewFor(s: HeartsState, seat: number): HeartsView {
  const offset = passOffset(s.hand);
  const given = s.passed[seat]!;
  // No seat sees what it was passed until everybody has chosen.
  const received = s.phase === 'passing' ? null : s.passed[(seat + SEATS - offset) % SEATS]!;
  const taken = pointsTaken(s.tricks);
  const moon = s.phase === 'finished' ? taken.indexOf(ALL_POINTS) : -1;
  return {
    seat,
    handNumber: s.hand,
    phase: s.phase,
    dealer: dealerOf(s.hand),
    turn: turn(s),
    hand: copyCards(s.hands[seat]!),
    counts: s.hands.map((h) => h.length),
    direction: passDirection(s.hand),
    hasPassed: s.passed.map((p) => p !== null),
    given: given && copyCards(given),
    received: received && copyCards(received),
    trick: copyPlays(s.trick),
    winner: s.trick.length === SEATS ? trickWinner(s.trick) : null,
    tricks: copyTricks(s.tricks),
    taken,
    moon: moon < 0 ? null : moon,
    broken: isBroken(s.tricks, s.trick),
    history: s.history.map((row) => [...row]),
    scores: totals(s.history),
    winners: outcome(s)?.winners ?? null,
  };
}

/** True for the points of a hand that could have been played: 26 shared out, or a moon. */
function isHandRow(row: unknown): row is number[] {
  if (!Array.isArray(row) || row.length !== SEATS) return false;
  if (!Array.from(row).every((n) => Number.isInteger(n) && n >= 0 && n <= ALL_POINTS)) return false;
  const sum = row.reduce((a, b) => a + b);
  const most = Math.max(...row);
  return sum === ALL_POINTS ? most >= 13 && most < ALL_POINTS : sum === 3 * ALL_POINTS && row.includes(0);
}

/**
 * Checks data of unknown origin, such as a saved game, before it is played. The seed decides every
 * deal, so the hand is played again from the start and has to come out the same.
 */
export function isHeartsState(d: unknown): d is HeartsState {
  if (!isRecord(d)) return false;
  const { seed, hand, phase, passed, tricks, trick, history } = d;
  if (!Number.isInteger(seed) || (seed as number) >>> 0 !== seed) return false;
  if (!Array.isArray(history) || !Array.from(history).every(isHandRow)) return false;
  if (!Number.isInteger(hand) || (hand as number) < 0) return false;
  if (history.length !== (hand as number) + (phase === 'finished' ? 1 : 0)) return false;
  if (history.slice(0, hand as number).some((_, i) => winnersOf(totals(history.slice(0, i + 1))))) return false;
  if (!Array.isArray(passed) || !Array.isArray(tricks) || tricks.length > HAND) return false;

  const moves: HeartsMove[] = [];
  for (const cards of passed) {
    if (cards === null) continue;
    if (!Array.isArray(cards)) return false;
    moves.push({ type: 'pass', cards: Array.from(cards, (c) => (isRecord(c) && typeof c.id === 'string' ? c.id : '')) });
  }
  for (const t of tricks) {
    const ids = isRecord(t) ? playedIds(t.plays) : null;
    if (!ids) return false;
    moves.push(...ids.map((card): HeartsMove => ({ type: 'play', card })), { type: 'collect' });
  }
  const last = playedIds(trick);
  if (!last) return false;
  moves.push(...last.map((card): HeartsMove => ({ type: 'play', card })));

  let s = startHand(seed as number, hand as number, history.slice(0, hand as number));
  for (const m of moves) {
    const next = apply(s, m);
    if (next === s) return false;
    s = next;
  }
  return matches(s, d);
}
