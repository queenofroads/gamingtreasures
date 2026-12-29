/**
 * Spades for the other three seats. A bot is given a view, never the state, so it knows only what
 * a person in its seat could. Easy has simple habits. Normal counts cards and minds the bids.
 * Hard deals the hidden cards out in many ways that fit everything seen, plays each to the end,
 * and takes the bid or card that did best.
 */
import type { DeckCard } from '../cards';
import { dealHidden, distinct, highest, idOf, indexOf, lowest, shownVoids, size } from '../tricks';
import type { BotLevel } from '../types';
import { legalCards, partnerOf, teamHand, type SpadesMove, type SpadesView } from './engine';

/** How many ways of dealing the hidden cards hard tries for one card and for one bid. */
const WORLDS = 120;
const BID_WORLDS = 80;
/** Of this many deals hard keeps the one whose hands best suit the bids made. */
const PICKED_FROM = 3;
/** Added to the expected tricks before rounding down to a bid. */
const LEAN = 0.6;
/** What a bag is worth to the side taking it: one point now against a tenth of 100 later. */
const BAG = 9;
/** What winning the whole game with this hand is worth beyond its points. */
const GAME = 80;
/** Points a nil, and each trick bid, has to be better by, as real partners and players differ. */
const NIL_DOUBT = 50;
const TRICK_DOUBT = 3;

const SPADES = 0;
const TRUMP = 13; // added to the strength of a spade, so that it beats every other suit
const ALL = 8191;

/** A hand being played out. Fast and mutable, unlike the engine; it never leaves this file. */
class Table {
  hands = new Int32Array(16);
  /** Cards played so far, by suit, the trick on the table included. */
  gone = new Int32Array(4);
  bids = new Int32Array(4);
  taken = new Int32Array(4);
  led = 0;
  count = 0;
  best = -1;
  bestSeat = 0;
  turn = 0;
  broken = false;

  copy(from: Table) {
    this.hands.set(from.hands);
    this.gone.set(from.gone);
    this.bids.set(from.bids);
    this.taken.set(from.taken);
    this.led = from.led;
    this.count = from.count;
    this.best = from.best;
    this.bestSeat = from.bestSeat;
    this.turn = from.turn;
    this.broken = from.broken;
  }

  play(card: number) {
    const suit = (card / 13) | 0;
    const strength = card % 13;
    if (!this.count) {
      this.led = suit;
      this.best = -1;
    }
    this.hands[this.turn * 4 + suit]! &= ~(1 << strength);
    this.gone[suit]! |= 1 << strength;
    if (suit === SPADES) this.broken = true;
    const worth = suit === SPADES ? strength + TRUMP : suit === this.led ? strength : -1;
    if (worth > this.best) {
      this.best = worth;
      this.bestSeat = this.turn;
    }
    if (++this.count === 4) {
      this.taken[this.bestSeat]!++;
      this.turn = this.bestSeat;
      this.count = 0;
    } else {
      this.turn = (this.turn + 1) & 3;
    }
  }

  /** True while the seat bid nil and has taken nothing. */
  private nil(seat: number) {
    return !this.bids[seat] && !this.taken[seat];
  }

  /** Cards of a suit that the other three still hold. */
  private out(suit: number) {
    return ALL & ~this.gone[suit]! & ~this.hands[this.turn * 4 + suit]!;
  }

  /** Tricks the seat's side still has to take for its contract. */
  private need(seat: number) {
    const other = seat ^ 2;
    return this.bids[seat]! + this.bids[other]! - this.taken[seat]! - this.taken[other]!;
  }

  /** Whether the seat to play gains from one more trick: for its contract, or to break the other. */
  private wants() {
    const at = this.turn * 4;
    const { hands } = this;
    const left = size(hands[at]!) + size(hands[at + 1]!) + size(hands[at + 2]!) + size(hands[at + 3]!);
    const need = this.need(this.turn);
    const theirs = this.need(this.turn ^ 1);
    return (need > 0 && need <= left) || (theirs > 0 && theirs >= left - 1);
  }

  /** A sensible card for the seat to play, judged only from its own hand and what is face up. */
  choose(): number {
    if (!this.count) return this.lead();
    const mine = this.hands[this.turn * 4 + this.led]!;
    return mine ? this.led * 13 + this.follow(mine) : this.discard();
  }

  private follow(mine: number): number {
    const { turn, led, bestSeat } = this;
    const partner = turn ^ 2;
    const last = this.count === 3;
    const best = led === SPADES ? this.best - TRUMP : this.best;
    // A trick that has been trumped is out of reach of the suit led.
    const over = best > 12 ? 0 : mine & ~((2 << best) - 1);
    const under = best > 12 ? mine : mine & ((1 << best) - 1);
    const duck = () => (under ? highest(under) : last ? highest(mine) : lowest(mine));
    if (this.nil(turn)) return duck();

    if (this.nil(partner)) {
      if (bestSeat === partner) return over ? (last ? lowest(over) : highest(over)) : lowest(mine);
      // Partner has still to play, and a high card here is what covers it.
      if (this.count < 2 && over) return highest(over);
    } else if (this.nil(bestSeat)) {
      return duck();
    }
    if (!this.wants()) return duck();
    if (!over) return lowest(mine);
    const top = highest(mine);
    const master = !(this.out(led) >> top);
    if (bestSeat === partner) {
      const safe = last || !(this.out(led) & ~((2 << best) - 1));
      return safe || !master ? lowest(mine) : top;
    }
    if (last) return lowest(over);
    return master || this.count === 2 ? top : lowest(mine);
  }

  private discard(): number {
    const { hands, turn, best, bestSeat } = this;
    const at = turn * 4;
    const partner = turn ^ 2;
    const last = this.count === 3;
    const trumps = hands[at]!;
    const above = best >= TRUMP ? trumps & ~((2 << (best - TRUMP)) - 1) : trumps;
    const below = trumps & ~above;
    const nil = this.nil(turn);
    const wants = !nil && this.wants();

    let win = false;
    if (!nil && above) {
      if (bestSeat === partner) {
        const safe = last || best >= TRUMP || !(this.out(this.led) >> best);
        win = this.nil(partner) || (wants && !safe && best < 9);
      } else {
        win = wants && !this.nil(bestSeat);
      }
    }
    if (win) return lowest(above);
    // A trump that loses to the one on the table is gone for nothing, which is what a nil hopes for.
    if (below && (nil || !wants)) return highest(below);

    let pick = -1;
    let most = -Infinity;
    for (let suit = 1; suit < 4; suit++) {
      const mine = hands[at + suit]!;
      if (!mine) continue;
      const card = wants ? lowest(mine) : highest(mine);
      const out = this.out(suit);
      const worth = wants
        ? -card * 2 - size(mine)
        : size(out & ((1 << card) - 1)) * 2 + card - size(mine);
      if (worth > most) {
        most = worth;
        pick = suit * 13 + card;
      }
    }
    return pick >= 0 ? pick : lowest(trumps);
  }

  private lead(): number {
    const { hands, turn } = this;
    const at = turn * 4;
    const nil = this.nil(turn);
    const wants = !nil && this.wants();
    const covering = !nil && this.nil(turn ^ 2);
    const hunting = !nil && (this.nil((turn + 1) & 3) || this.nil((turn + 3) & 3));
    const sides = hands[at + 1]! | hands[at + 2]! | hands[at + 3]!;
    let pick = -1;
    let most = -Infinity;
    const offer = (suit: number, card: number, worth: number) => {
      if (worth > most) {
        most = worth;
        pick = suit * 13 + card;
      }
    };
    for (let suit = 0; suit < 4; suit++) {
      const mine = hands[at + suit]!;
      if (!mine || (suit === SPADES && !this.broken && sides)) continue;
      const out = this.out(suit);
      const top = highest(mine);
      const low = lowest(mine);
      const about = size(out);
      const over = size(out >> low);
      const under = about - over;
      if (wants || covering) {
        const master = !(out >> top);
        if (master) {
          // A side suit wins best before the others run out of it.
          const early = suit === SPADES ? 9 : about >= 6 ? 20 : about >= 4 ? 10 : 3;
          offer(suit, top, early + (covering ? 10 : 0));
        } else if (covering) {
          offer(suit, top, top - 6);
        }
        if (!covering) {
          const short = suit !== SPADES && hands[at] ? Math.max(0, 3 - size(mine)) * 2 : 0;
          const bare = !master && top >= 10 ? 4 : 0; // leading away from a king or queen
          offer(suit, low, 4 + short - bare - (suit === SPADES ? 4 : 0) + (hunting ? 8 - under * 2 : 0));
        }
      } else {
        offer(suit, low, (over ? over * 2 : -20) - under * 2);
      }
    }
    return pick;
  }

  finish() {
    while (true) {
      if (!this.count) {
        const at = this.turn * 4;
        const { hands } = this;
        if (!(hands[at]! | hands[at + 1]! | hands[at + 2]! | hands[at + 3]!)) return;
      }
      this.play(this.choose());
    }
  }
}

function fill(cards: DeckCard[], into: Int32Array, at: number) {
  for (const index of cards.map(indexOf)) into[at + ((index / 13) | 0)]! |= 1 << index % 13;
}

/** The table as the view shows it: only the seat's own hand is filled in. */
function tableFor(view: SpadesView): Table {
  const t = new Table();
  fill(view.hand, t.hands, view.seat * 4);
  fill(view.tricks.flatMap((x) => x.plays.map((p) => p.card)), t.gone, 0);
  t.bids.set(view.bids.map((b) => b ?? 0));
  t.taken.set(view.taken);
  t.broken = view.tricks.some((x) => x.plays.some((p) => p.card.suit === 'S'));
  t.turn = view.trick[0]?.seat ?? view.turn;
  for (const p of view.trick) t.play(indexOf(p.card));
  return t;
}

/** Roughly how many tricks a full hand should take. */
function strengthOf(hands: Int32Array, at: number): number {
  const trumps = hands[at]!;
  const length = size(trumps);
  const has = (set: number, strength: number) => (set >> strength) & 1;
  let sum = 0;
  if (has(trumps, 12)) sum += 1;
  if (has(trumps, 11)) sum += length >= 2 ? 0.95 : 0.5;
  if (has(trumps, 10)) sum += length >= 3 ? 0.8 : 0.35;
  if (has(trumps, 9)) sum += length >= 4 ? 0.6 : 0.2;
  const small = size(trumps & 511);
  sum += Math.max(0, length - 4) * 0.7;
  let ruffs = 0;
  for (let suit = 1; suit < 4; suit++) {
    const mine = hands[at + suit]!;
    const n = size(mine);
    if (has(mine, 12)) sum += n >= 6 ? 0.7 : 0.95;
    if (has(mine, 11)) sum += n === 1 ? 0.2 : n >= 6 ? 0.4 : 0.7;
    if (has(mine, 10) && n >= 3 && n <= 5) sum += mine >> 11 ? 0.4 : 0.2;
    if (n <= 2) ruffs += n === 0 ? 1.3 : n === 1 ? 0.8 : 0.3;
  }
  return sum + Math.min(ruffs, small * 0.7);
}

/** How likely a nil is to go wrong, about 1 being the most worth risking. */
function nilRisk(hands: Int32Array, at: number): number {
  const trumps = hands[at]!;
  if (trumps >> 11) return 9;
  let risk = size(trumps) >= 4 ? 2 : size(trumps & (7 << 8)) * 0.4;
  for (let suit = 1; suit < 4; suit++) {
    const mine = hands[at + suit]!;
    // Each high card wants low ones to hide behind.
    const bare = size(mine & (15 << 9)) + size(mine & (3 << 7)) * 0.5 - size(mine & 31) * 0.7;
    if (mine) risk += Math.max(0, bare) * 0.6 + (mine >> 12 && size(mine) < 5 ? 0.3 : 0);
  }
  return risk;
}

const plainBid = (hands: Int32Array, at: number) =>
  Math.min(13, Math.max(1, Math.floor(strengthOf(hands, at) + LEAN)));

const usualBid = (hands: Int32Array, at: number) =>
  strengthOf(hands, at) < 2.2 && nilRisk(hands, at) < 0.8 ? 0 : plainBid(hands, at);

/** How good a finished hand is for `seat`'s side, bags at their price and the game itself included. */
function worthOf(t: Table, seat: number, scores: number[]): number {
  const record = { bids: t.bids as unknown as number[], taken: t.taken as unknown as number[] };
  const us = teamHand(record, seat & 1);
  const them = teamHand(record, (seat & 1) ^ 1);
  const ours = scores[seat & 1]! + us.points;
  const others = scores[(seat & 1) ^ 1]! + them.points;
  const ending = Math.max(ours, others) < 500 ? 0 : ours > others ? GAME : -GAME;
  return us.points - them.points - (us.bags - them.bags) * (BAG + 1) + ending;
}

/** Fills in the other hands one way they could lie, leaning towards what the bids suggest. */
function hiddenDealer(view: SpadesView, t: Table, random: () => number) {
  const { seat } = view;
  const unseen: number[] = [];
  for (let card = 0; card < 52; card++) {
    const suit = (card / 13) | 0;
    if (!((t.gone[suit]! | t.hands[seat * 4 + suit]!) & (1 << card % 13))) unseen.push(card);
  }
  const room = view.counts.map((n, i) => (i === seat ? 0 : n));
  const plays = [...view.tricks.map((x) => x.plays), view.trick];
  const voids = shownVoids(plays, 'S');
  const shown = new Int32Array(16);
  for (const p of plays.flat()) fill([p.card], shown, p.seat * 4);
  const whole = new Int32Array(16);

  return (into: Int32Array) => {
    let least = Infinity;
    for (let n = 0; n < PICKED_FROM; n++) {
      whole.set(shown);
      const hands = dealHidden(unseen, room, voids, random);
      hands.forEach((cards, i) => {
        for (const card of cards) whole[i * 4 + ((card / 13) | 0)]! |= 1 << card % 13;
      });
      let miss = 0;
      for (let i = 0; i < 4; i++) {
        const bid = view.bids[i];
        if (i === seat || bid === null || bid === undefined) continue;
        miss += bid ? Math.abs(strengthOf(whole, i * 4) - bid - 0.2) : nilRisk(whole, i * 4) * 1.5;
      }
      if (miss >= least) continue;
      least = miss;
      for (let i = 0; i < 16; i++) if (i >> 2 !== seat) into[i] = whole[i]! & ~shown[i]!;
    }
  };
}

const bestOf = (sums: number[]) => sums.indexOf(Math.max(...sums));

/** By suit, the cards that are neither in this hand nor in a collected trick. */
function othersFor(view: SpadesView, t: Table): number[] {
  const others = [0, 1, 2, 3].map((suit) => ALL & ~t.gone[suit]! & ~t.hands[view.seat * 4 + suit]!);
  for (const index of view.trick.map((p) => indexOf(p.card))) others[(index / 13) | 0]! |= 1 << index % 13;
  return others;
}

function hardCard(view: SpadesView, t: Table, random: () => number): number {
  const cards = distinct(legalCards(view.hand, view.trick, view.tricks).map(indexOf), othersFor(view, t));
  if (cards.length === 1) return cards[0]!;
  const sums = cards.map(() => 0);
  const deal = hiddenDealer(view, t, random);
  const world = new Table();
  world.copy(t);
  const run = new Table();
  for (let n = 0; n < WORLDS; n++) {
    deal(world.hands);
    cards.forEach((card, i) => {
      run.copy(world);
      run.play(card);
      run.finish();
      sums[i]! += worthOf(run, view.seat, view.scores);
    });
  }
  return cards[bestOf(sums)]!;
}

function hardBid(view: SpadesView, t: Table, random: () => number): number {
  const { seat } = view;
  const usual = plainBid(t.hands, seat * 4);
  const bids = [0, usual - 1, usual, usual + 1, usual + 2].filter((b, i) => (!i || b > 0) && b <= 13);
  const sums = bids.map(() => 0);
  const deal = hiddenDealer(view, t, random);
  const world = new Table();
  world.copy(t);
  const run = new Table();
  for (let n = 0; n < BID_WORLDS; n++) {
    deal(world.hands);
    for (let i = 0; i < 4; i++) world.bids[i] = view.bids[i] ?? usualBid(world.hands, i * 4);
    bids.forEach((bid, i) => {
      run.copy(world);
      run.bids[seat] = bid;
      run.turn = (view.dealer + 1) & 3;
      run.finish();
      sums[i]! += worthOf(run, seat, view.scores);
    });
  }
  const doubt = (bid: number) => (bid ? bid * TRICK_DOUBT : NIL_DOUBT);
  return bids[bestOf(sums.map((sum, i) => sum / BID_WORLDS - doubt(bids[i]!)))]!;
}

/** Counts its high cards and is often one out; never tries nil. */
function easyBid(view: SpadesView, random: () => number): number {
  const sure = view.hand.filter((c) => c.rank === 1 || c.rank === 13 || (c.suit === 'S' && c.rank > 10));
  return Math.max(1, sure.length + Math.floor(random() * 3) - 1);
}

/** Takes a trick when it can, whatever was bid, and forgets what has been played. */
function easyCard(view: SpadesView, random: () => number): DeckCard {
  const cards = legalCards(view.hand, view.trick, view.tricks);
  if (random() < 0.25) return cards[Math.floor(random() * cards.length)]!;
  const strength = (c: DeckCard) => (indexOf(c) % 13) + (c.suit === 'S' ? TRUMP : 0);
  const sorted = [...cards].sort((a, b) => strength(a) - strength(b));
  if (!view.trick.length) return sorted.filter((c) => c.suit !== 'S').at(-1) ?? sorted[0]!;
  const led = view.trick[0]!.card.suit;
  const worth = (c: DeckCard) => (c.suit === led || c.suit === 'S' ? strength(c) : -1);
  const best = view.trick.reduce((a, b) => (worth(b.card) > worth(a.card) ? b : a));
  if (best.seat === partnerOf(view.seat)) return sorted[0]!;
  return sorted.find((c) => worth(c) > worth(best.card)) ?? sorted[0]!;
}

/** The move for the seat whose turn the view says it is. */
export function chooseMove(view: SpadesView, level: BotLevel, random: () => number): SpadesMove {
  if (view.winners || view.turn !== view.seat) throw new Error('It is not this seat\'s move');
  if (view.phase === 'finished') return { type: 'nextHand' };
  if (view.trick.length === 4) return { type: 'collect' };

  if (view.phase === 'bidding') {
    if (level === 'easy') return { type: 'bid', tricks: easyBid(view, random) };
    const t = tableFor(view);
    const tricks = level === 'hard' ? hardBid(view, t, random) : usualBid(t.hands, view.seat * 4);
    return { type: 'bid', tricks };
  }

  if (level === 'easy') return { type: 'play', card: easyCard(view, random).id };
  const t = tableFor(view);
  return { type: 'play', card: idOf(level === 'hard' ? hardCard(view, t, random) : t.choose()) };
}
