/**
 * Hearts for the other three seats. A bot is given a view, never the state, so it knows only what
 * a person in its seat could. Easy has simple habits. Normal counts cards. Hard deals the hidden
 * cards out in many ways that fit everything seen, plays each to the end, and takes what did best.
 */
import type { DeckCard } from '../cards';
import { dealHidden, distinct, highest, idOf, indexOf, lowest, shownVoids, size } from '../tricks';
import type { BotLevel } from '../types';
import { cardPoints, legalCards, PASS, passOffset, type HeartsMove, type HeartsView } from './engine';

/** How many ways of dealing the hidden cards hard tries for one card and for one pass. */
const WORLDS = 120;
const PASS_WORLDS = 30;
/** Hard passes three of this many cards, those it most wants rid of. */
const PASS_CHOICES = 7;

const SPADES = 0;
const HEARTS = 1;
const CLUBS = 3;
const QUEEN = 10; // her strength within spades
const ALL_POINTS = 26;
/** From this many points in one hand, with none elsewhere, a player may be after all of them. */
const MOON_ALARM = 3;
/** Hard goes after all the points only when it gets them in at least this share of its tries. */
const MOON_SURE = 0.85;

const pointsOf = (card: number) => (((card / 13) | 0) === HEARTS ? 1 : card === QUEEN ? 13 : 0);

/** A hand being played out. Fast and mutable, unlike the engine; it never leaves this file. */
class Table {
  hands = new Int32Array(16);
  /** Cards played so far, by suit, the trick on the table included. */
  gone = new Int32Array(4);
  taken = new Int32Array(4);
  legal = new Int32Array(4);
  /** The trick on the table: the suit led, how many cards, the best so far and whose it is. */
  led = 0;
  count = 0;
  best = -1;
  bestSeat = 0;
  points = 0;
  turn = 0;
  first = false;
  broken = false;
  /** The seat trying to take every point, or -1. */
  shooter = -1;

  copy(from: Table) {
    this.hands.set(from.hands);
    this.gone.set(from.gone);
    this.taken.set(from.taken);
    this.led = from.led;
    this.count = from.count;
    this.best = from.best;
    this.bestSeat = from.bestSeat;
    this.points = from.points;
    this.turn = from.turn;
    this.first = from.first;
    this.broken = from.broken;
    this.shooter = from.shooter;
  }

  play(card: number) {
    const suit = (card / 13) | 0;
    const strength = card % 13;
    if (!this.count) {
      this.led = suit;
      this.best = -1;
      this.points = 0;
    }
    this.hands[this.turn * 4 + suit]! &= ~(1 << strength);
    this.gone[suit]! |= 1 << strength;
    if (suit === HEARTS) this.broken = true;
    this.points += pointsOf(card);
    if (suit === this.led && strength > this.best) {
      this.best = strength;
      this.bestSeat = this.turn;
    }
    if (++this.count === 4) {
      this.taken[this.bestSeat]! += this.points;
      this.turn = this.bestSeat;
      this.count = 0;
      this.first = false;
    } else {
      this.turn = (this.turn + 1) & 3;
    }
  }

  /** Fills `legal` for the seat to play. */
  findLegal() {
    const { hands, legal } = this;
    const at = this.turn * 4;
    for (let suit = 0; suit < 4; suit++) legal[suit] = hands[at + suit]!;
    if (!this.count) {
      if (this.first) {
        legal.fill(0);
        legal[CLUBS] = 1;
      } else if (!this.broken && legal[0]! | legal[2]! | legal[3]!) legal[HEARTS] = 0;
      return;
    }
    if (legal[this.led]) {
      for (let suit = 0; suit < 4; suit++) if (suit !== this.led) legal[suit] = 0;
    } else if (this.first && (legal[SPADES]! & ~(1 << QUEEN)) | legal[2]! | legal[3]!) {
      legal[SPADES]! &= ~(1 << QUEEN);
      legal[HEARTS] = 0;
    }
  }

  /** A sensible card for the seat to play, judged only from its own hand and what is face up. */
  choose(): number {
    this.findLegal();
    if (this.turn === this.shooter) return this.count ? this.shootFollow() : this.shootLead();
    if (!this.count) return this.lead();
    return this.legal[this.led] ? this.follow() : this.discard();
  }

  /** Cards of a suit that the other three still hold. */
  private out(suit: number) {
    return 8191 & ~this.gone[suit]! & ~this.hands[this.turn * 4 + suit]!;
  }

  private queenOut() {
    return (this.out(SPADES) & (1 << QUEEN)) !== 0;
  }

  /** Another seat that holds every point so far, and enough of them to be after the rest. */
  private threat() {
    const { taken } = this;
    for (let seat = 0; seat < 4; seat++) {
      if (seat !== this.turn && taken[seat]! >= MOON_ALARM) {
        return taken[0]! + taken[1]! + taken[2]! + taken[3]! === taken[seat] ? seat : -1;
      }
    }
    return -1;
  }

  private lead(): number {
    const { legal } = this;
    let pick = -1;
    let most = -Infinity;
    for (let suit = 0; suit < 4; suit++) {
      const mine = legal[suit]!;
      if (!mine) continue;
      const out = this.out(suit);
      const queen = suit === SPADES && (mine & (1 << QUEEN)) !== 0;
      const low = lowest(queen && mine !== 1 << QUEEN ? mine & ~(1 << QUEEN) : mine);
      const above = size(out >> low);
      let worth = above ? above * 2 - size(out & ((1 << low) - 1)) * 2 : -20;
      // Getting out of a short suit early leaves room to throw points away later.
      if (suit !== HEARTS) worth += Math.max(0, 4 - size(mine)) * 2;
      if (suit === SPADES) {
        if (queen) worth -= 15;
        else if (this.queenOut()) worth += mine >> QUEEN ? -10 : 6;
      }
      if (worth > most) {
        most = worth;
        pick = suit * 13 + low;
      }
    }
    return pick;
  }

  private follow(): number {
    const { led, best, points } = this;
    let mine = this.legal[led]!;
    const base = led * 13;
    const last = this.count === 3;
    const queen = 1 << QUEEN;
    if (led === SPADES && mine & queen) {
      if (best > QUEEN) return QUEEN;
      if (mine !== queen) mine &= ~queen;
    }
    if (this.first) return base + highest(mine);

    const over = mine & ~((2 << best) - 1);
    const under = mine & ((1 << best) - 1);
    if (points && over) {
      const threat = this.threat();
      // Points are worth taking when that is what stops somebody taking them all.
      if (threat >= 0 && threat === this.bestSeat) return base + highest(over);
    }
    if (last && !points) return base + highest(mine);
    if (!last && !points && led !== HEARTS && over) {
      // Early in a suit nobody is likely to be out of it, so a high card goes cheaply.
      const safe = size(this.out(led)) >= 7 && !(led === SPADES && this.queenOut());
      if (safe) return base + highest(mine);
    }
    if (under) return base + highest(under);
    return base + (last ? highest(mine) : lowest(mine));
  }

  private discard(): number {
    const { legal } = this;
    if (legal[SPADES]! & (1 << QUEEN)) return QUEEN;
    const threat = this.threat();
    const feeding = threat === this.bestSeat;
    let pick = -1;
    let most = -Infinity;
    for (let suit = 0; suit < 4; suit++) {
      const mine = legal[suit]!;
      if (!mine) continue;
      // Against somebody after all the points, a high heart is what will take one off them.
      const top = suit === HEARTS && threat >= 0 ? lowest(mine) : highest(mine);
      const out = this.out(suit);
      const under = size(out & ((1 << top) - 1));
      // What makes a card dangerous is how many lower ones are still about.
      let worth = under * 2 + top - size(mine) * 1.5;
      if (!out) worth = 0;
      if (suit === HEARTS) worth += feeding ? -30 : threat >= 0 ? 30 : 8;
      if (suit === SPADES && this.queenOut()) worth += top > QUEEN ? 25 : -10;
      if (worth > most) {
        most = worth;
        pick = suit * 13 + top;
      }
    }
    return pick;
  }

  private shootLead(): number {
    const { legal } = this;
    let pick = -1;
    let most = -Infinity;
    for (let suit = 0; suit < 4; suit++) {
      if (!legal[suit]) continue;
      const top = highest(legal[suit]!);
      const out = this.out(suit);
      const worth = size(legal[suit]!) - size(out >> top) * 10 - size(out) * 0.1;
      if (worth > most) {
        most = worth;
        pick = suit * 13 + top;
      }
    }
    return pick;
  }

  private shootFollow(): number {
    const { legal, led, best } = this;
    const mine = legal[led]!;
    if (mine) {
      const over = mine & ~((2 << best) - 1);
      if (!over) return led * 13 + lowest(mine);
      if (this.count === 3) return led * 13 + (this.points ? lowest(over) : lowest(mine));
      return led * 13 + highest(over);
    }
    let pick = -1;
    let least = Infinity;
    for (let suit = 0; suit < 4; suit++) {
      if (!legal[suit]) continue;
      const low = lowest(legal[suit]!);
      const cost = low + (suit === HEARTS ? 20 : 0) + (suit * 13 + low === QUEEN ? 40 : 0);
      if (cost < least) {
        least = cost;
        pick = suit * 13 + low;
      }
    }
    return pick;
  }

  /** Plays on to the end of the hand, or until nothing is left to win. */
  finish() {
    while (true) {
      if (!this.count) {
        const { taken, hands, turn } = this;
        if (taken[0]! + taken[1]! + taken[2]! + taken[3]! === ALL_POINTS) return;
        const at = turn * 4;
        if (!(hands[at]! | hands[at + 1]! | hands[at + 2]! | hands[at + 3]!)) return;
      }
      this.play(this.choose());
    }
  }
}

/** The table as the view shows it: only the seat's own hand is filled in. */
function tableFor(view: HeartsView): Table {
  const t = new Table();
  const put = (cards: DeckCard[], into: Int32Array, at: number) => {
    for (const index of cards.map(indexOf)) into[at + ((index / 13) | 0)]! |= 1 << index % 13;
  };
  put(view.hand, t.hands, view.seat * 4);
  put(view.tricks.flatMap((x) => x.plays.map((p) => p.card)), t.gone, 0);
  t.taken.set(view.taken);
  t.first = !view.tricks.length;
  t.broken = view.tricks.some((x) => x.plays.some((p) => p.card.suit === 'H'));
  t.turn = view.trick[0]?.seat ?? view.turn;
  for (const p of view.trick) t.play(indexOf(p.card));
  return t;
}

/** How much a card is worth passing on. */
function burden(card: number, hand: Int32Array): number {
  const suit = (card / 13) | 0;
  const strength = card % 13;
  const length = size(hand[suit]!);
  if (suit === SPADES) {
    if (strength < QUEEN) return -20 + strength;
    if (length >= 5) return strength === QUEEN ? 2 : -5;
    return strength === QUEEN ? 40 : 30 + strength;
  }
  const short = Math.max(0, 4 - length) * 2;
  // A low card under the high ones is what keeps a suit safe.
  const cover = size(hand[suit]! & 15);
  return strength * 2 + short - cover * 2 + (suit === HEARTS ? 3 : 0);
}

function cardsOf(hand: Int32Array, at = 0): number[] {
  const cards: number[] = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let set = hand[at + suit]!; set; set &= set - 1) cards.push(suit * 13 + lowest(set));
  }
  return cards;
}

function byBurden(hand: Int32Array): number[] {
  return cardsOf(hand)
    .map((card) => ({ card, worth: burden(card, hand) }))
    .sort((a, b) => b.worth - a.worth)
    .map((x) => x.card);
}

/** True when nearly every card left in the hand would take its trick, so that all 26 are likely. */
function couldShoot(view: HeartsView, t: Table): boolean {
  if (view.taken.some((n, seat) => n > 0 && seat !== view.seat)) return false;
  if (view.trick.length) return view.taken[view.seat]! >= MOON_ALARM;
  let losers = 0;
  for (let suit = 0; suit < 4; suit++) {
    const mine = t.hands[view.seat * 4 + suit]!;
    const out = 8191 & ~t.gone[suit]! & ~mine;
    // The top cards draw one opposing card each time they are led.
    let drawn = 0;
    for (let set = mine; set; ) {
      const top = highest(set);
      if (size(out >> top) > drawn) losers++;
      else drawn++;
      set &= ~(1 << top);
    }
  }
  return losers <= 1;
}

/** Another seat that has every point so far and enough tricks to look as if it wants them all. */
function rivalOf(view: HeartsView): number {
  const seat = view.taken.findIndex((n) => n > 0);
  if (seat < 0 || seat === view.seat || view.taken.some((n, i) => n > 0 && i !== seat)) return -1;
  const won = view.tricks.filter((t) => t.winner === seat).length;
  return view.taken[seat]! >= MOON_ALARM || won * 2 > view.tricks.length ? seat : -1;
}

/** How good a finished hand is for `seat`: the others' points against its own, and the game itself. */
function worthOf(t: Table, seat: number, scores: number[]): number {
  const moon = t.taken.indexOf(ALL_POINTS);
  let total = 0;
  let own = 0;
  let most = 0;
  let bestOther = Infinity;
  for (let i = 0; i < 4; i++) {
    const points = moon < 0 ? t.taken[i]! : i === moon ? 0 : ALL_POINTS;
    const score = scores[i]! + points;
    total += points;
    if (score > most) most = score;
    if (i === seat) own = points;
    else if (score < bestOther) bestOther = score;
  }
  const ending = most < 100 ? 0 : scores[seat]! + own < bestOther ? 25 : -25;
  return (total - own) / 3 - own + ending;
}

/** The cards no one else can see played or in this hand, and where they may lie. */
function hiddenDealer(view: HeartsView, t: Table, random: () => number) {
  const { seat } = view;
  const target = (seat + passOffset(view.handNumber)) % 4;
  const unseen: number[] = [];
  for (let card = 0; card < 52; card++) {
    const bit = 1 << card % 13;
    const suit = (card / 13) | 0;
    if (!((t.gone[suit]! | t.hands[seat * 4 + suit]!) & bit)) unseen.push(card);
  }
  const passing = view.phase === 'passing';
  // The cards this seat passed on are where it sent them until they are played.
  const sent = passing ? [] : (view.given ?? []).map(indexOf).filter((c) => unseen.includes(c));
  const loose = unseen.filter((c) => !sent.includes(c));
  const room = view.counts.map((n, i) => (i === seat ? 0 : passing ? 13 : n));
  room[target]! -= sent.length;
  const voids = shownVoids([...view.tricks.map((x) => x.plays), view.trick], 'H');
  return (into: Int32Array) => {
    const hands = dealHidden(loose, room, voids, random);
    hands[target]!.push(...sent);
    hands.forEach((cards, i) => {
      if (i === seat) return;
      into.fill(0, i * 4, i * 4 + 4);
      for (const card of cards) into[i * 4 + ((card / 13) | 0)]! |= 1 << card % 13;
    });
  };
}

/** By suit, the cards that are neither in this hand nor in a collected trick. */
function othersFor(view: HeartsView, t: Table): number[] {
  const others = [0, 1, 2, 3].map((suit) => 8191 & ~t.gone[suit]! & ~t.hands[view.seat * 4 + suit]!);
  for (const index of view.trick.map((p) => indexOf(p.card))) others[(index / 13) | 0]! |= 1 << index % 13;
  return others;
}

function hardCard(view: HeartsView, t: Table, random: () => number): number {
  const { seat, scores } = view;
  const cards = distinct(legalCards(view.hand, view.trick, view.tricks).map(indexOf), othersFor(view, t), QUEEN);
  if (cards.length === 1) return cards[0]!;
  // Each card is tried twice: playing on carefully, and, while it is possible, going for all 26.
  const moon = view.taken.every((n, i) => i === seat || !n);
  const rival = rivalOf(view);
  // The totals of both ways of playing on, and how often the second one brought in everything.
  const sums = cards.map(() => [0, 0, 0]);
  const deal = hiddenDealer(view, t, random);
  const world = new Table();
  world.copy(t);
  const run = new Table();
  for (let n = 0; n < WORLDS; n++) {
    deal(world.hands);
    cards.forEach((card, i) => {
      for (let mode = 0; mode < (moon ? 2 : 1); mode++) {
        run.copy(world);
        run.shooter = mode ? seat : rival;
        run.play(card);
        run.finish();
        sums[i]![mode]! += worthOf(run, seat, scores);
        if (mode && run.taken[seat] === ALL_POINTS) sums[i]![2]!++;
      }
    });
  }
  const worths = sums.map(([careful, bold, moons]) =>
    moons! >= MOON_SURE * WORLDS ? Math.max(careful!, bold!) : careful!,
  );
  return cards[worths.indexOf(Math.max(...worths))]!;
}

function hardPass(view: HeartsView, t: Table, random: () => number): number[] {
  const { seat, scores } = view;
  const offset = passOffset(view.handNumber);
  const own = t.hands.slice(seat * 4, seat * 4 + 4);
  const wanted = byBurden(own).slice(0, PASS_CHOICES);
  const choices = wanted.flatMap((a, i) =>
    wanted.slice(i + 1).flatMap((b, j) => wanted.slice(i + j + 2).map((c) => [a, b, c])),
  );
  const sums = choices.map(() => [0, 0, 0]);
  const deal = hiddenDealer(view, t, random);
  const world = new Table();
  world.copy(t);
  const run = new Table();
  const move = (cards: number[], from: number) => {
    const to = (from + offset) % 4;
    for (const card of cards) {
      const suit = (card / 13) | 0;
      run.hands[from * 4 + suit]! &= ~(1 << card % 13);
      run.hands[to * 4 + suit]! |= 1 << card % 13;
    }
  };
  for (let n = 0; n < PASS_WORLDS; n++) {
    deal(world.hands);
    const theirs = [0, 1, 2, 3].map((i) =>
      i === seat ? [] : byBurden(world.hands.slice(i * 4, i * 4 + 4)).slice(0, PASS),
    );
    choices.forEach((cards, i) => {
      for (let mode = 0; mode < 2; mode++) {
        run.copy(world);
        for (let from = 0; from < 4; from++) move(from === seat ? cards : theirs[from]!, from);
        run.first = true;
        run.turn = [0, 1, 2, 3].find((x) => run.hands[x * 4 + CLUBS]! & 1)!;
        run.shooter = mode ? seat : -1;
        run.finish();
        sums[i]![mode]! += worthOf(run, seat, scores);
        if (mode && run.taken[seat] === ALL_POINTS) sums[i]![2]!++;
      }
    });
  }
  const worths = sums.map(([careful, bold, moons]) =>
    moons! >= MOON_SURE * PASS_WORLDS ? Math.max(careful!, bold!) : careful!,
  );
  return choices[worths.indexOf(Math.max(...worths))]!;
}

/** Follows low, ducks when it can and throws points away, but forgets what has been played. */
function easyCard(view: HeartsView, random: () => number): DeckCard {
  const cards = legalCards(view.hand, view.trick, view.tricks);
  if (random() < 0.25) return cards[Math.floor(random() * cards.length)]!;
  const strength = (c: DeckCard) => indexOf(c) % 13;
  const low = cards.reduce((a, b) => (strength(b) < strength(a) ? b : a));
  const led = view.trick[0]?.card.suit;
  if (!led || cards[0]!.suit === led) return low;
  return cards.reduce((a, b) => {
    const gain = cardPoints(b) - cardPoints(a) || strength(b) - strength(a);
    return gain > 0 ? b : a;
  });
}

/** The move for the seat whose turn the view says it is. */
export function chooseMove(view: HeartsView, level: BotLevel, random: () => number): HeartsMove {
  if (view.winners || view.turn !== view.seat) throw new Error('It is not this seat\'s move');
  if (view.phase === 'finished') return { type: 'nextHand' };
  if (view.trick.length === 4) return { type: 'collect' };

  if (view.phase === 'passing') {
    if (level === 'easy') {
      const cards = [...view.hand].sort((a, b) => (indexOf(b) % 13) - (indexOf(a) % 13));
      return { type: 'pass', cards: cards.slice(0, PASS).map((c) => c.id) };
    }
    const t = tableFor(view);
    const cards =
      level === 'hard'
        ? hardPass(view, t, random)
        : byBurden(t.hands.slice(view.seat * 4, view.seat * 4 + 4)).slice(0, PASS);
    return { type: 'pass', cards: cards.map(idOf) };
  }

  if (level === 'easy') return { type: 'play', card: easyCard(view, random).id };
  const t = tableFor(view);
  if (level === 'hard') return { type: 'play', card: idOf(hardCard(view, t, random)) };
  if (couldShoot(view, t)) t.shooter = view.seat;
  return { type: 'play', card: idOf(t.choose()) };
}
