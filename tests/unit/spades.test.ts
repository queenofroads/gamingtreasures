import { describe, expect, it } from 'vitest';
import { fullDeck, type DeckCard, type Suit } from '../../src/games/cards';
import {
  isSpadesState,
  spades,
  totals,
  viewFor,
  type HandRecord,
  type SpadesMove,
  type SpadesState,
} from '../../src/games/spades/engine';
import { chooseMove } from '../../src/games/spades/bot';
import type { Play } from '../../src/games/tricks';
import type { BotLevel } from '../../src/games/types';
import { createRandom, shuffle } from '../../src/lib/random';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const cards = (text: string) => text.split(' ').filter(Boolean).map(card);
const plays = (first: number, text: string): Play[] =>
  cards(text).map((c, i) => ({ seat: (first + i) % 4, card: c }));
const play = (id: string): SpadesMove => ({ type: 'play', card: id });
const bid = (tricks: number): SpadesMove => ({ type: 'bid', tricks });
const collect: SpadesMove = { type: 'collect' };
const nextHand: SpadesMove = { type: 'nextHand' };

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const deal = (seed = 1) => spades.create(seed, {});

/** A hand in progress with only the cards a test cares about. */
const table = (parts: Partial<SpadesState>): SpadesState => ({
  seed: 1,
  hand: 0,
  phase: 'playing',
  hands: [[], [], [], []],
  bids: [3, 3, 3, 3],
  tricks: [],
  trick: [],
  history: [],
  ...parts,
});
const quiet = (winner: number) => ({ plays: plays(winner, 'C6 C3 C4 C5'), winner });

const played = (s: SpadesState) =>
  spades.legalMoves(s).map((m) => (m.type === 'play' ? m.card : m.type));
const randomMove = (s: SpadesState, random: () => number): SpadesMove => {
  const moves = spades.legalMoves(s);
  // Low bids, so that random games gain points and come to an end.
  if (s.phase === 'bidding') return bid(1 + Math.floor(random() * 3));
  return moves[Math.floor(random() * moves.length)]!;
};
const playUntil = (s: SpadesState, stop: (s: SpadesState) => boolean, random = createRandom(5)) => {
  while (!stop(s)) s = spades.apply(s, randomMove(s, random));
  return s;
};

describe('deal', () => {
  it('gives every seat 13 different cards and starts with bidding', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(s).toMatchObject({ phase: 'bidding', bids: [null, null, null, null], tricks: [], trick: [] });
    expect(spades.result(s)).toBe('playing');
  });

  it('repeats for the same seed and differs for others, whatever the options', () => {
    expect(spades.create(7, null)).toEqual(spades.create(7, 'odd'));
    expect(deal(7).hands).not.toEqual(deal(8).hands);
  });

  it('always deals these cards for this seed, because saved games depend on it', () => {
    const text = (s: SpadesState) => s.hands.map((h) => h.map((c) => c.id).join(' '));
    expect(text(deal(12345))).toEqual([
      'S5 S8 H2 H10 H13 H1 D4 D5 D6 D11 C3 C8 C13',
      'S3 S6 S7 S9 S12 S1 H9 D2 D7 D8 C6 C7 C1',
      'S2 S10 S11 S13 H5 H6 H8 H11 D3 D12 D1 C9 C10',
      'S4 H3 H4 H7 H12 D9 D10 D13 C2 C4 C5 C11 C12',
    ]);
    // The second hand is dealt from the same seed.
    const second = spades.apply(playUntil(deal(12345), (s) => s.phase === 'finished'), nextHand);
    expect(text(second)).toEqual([
      'S2 S6 S7 H3 H4 H6 H8 H11 D5 D7 D9 C2 C5',
      'S12 S13 H2 H10 H1 D4 D12 C3 C4 C6 C8 C9 C12',
      'S3 S8 S11 S1 H7 H9 H13 D2 D8 D13 C7 C13 C1',
      'S4 S5 S9 S10 H5 H12 D3 D6 D10 D11 D1 C10 C11',
    ]);
  });
});

describe('bidding', () => {
  it('starts left of the dealer and goes round once', () => {
    let s = deal();
    expect(viewFor(s, 0).dealer).toBe(3);
    for (const [seat, tricks] of [3, 0, 13, 4].entries()) {
      expect(spades.turn(s)).toBe(seat);
      expect(spades.legalMoves(s)).toEqual(Array.from({ length: 14 }, (_, n) => bid(n)));
      s = spades.apply(s, bid(tricks));
      expect(viewFor(s, 2).bids[seat]).toBe(tricks);
    }
    expect(s).toMatchObject({ phase: 'playing', bids: [3, 0, 13, 4] });
    // The player left of the dealer also leads.
    expect(spades.turn(s)).toBe(0);
  });

  it('moves round with the deal', () => {
    const next = spades.apply(playUntil(deal(), (s) => s.phase === 'finished'), nextHand);
    expect(viewFor(next, 0).dealer).toBe(0);
    expect(spades.turn(next)).toBe(1);
    const playing = playUntil(next, (s) => s.phase === 'playing');
    expect(playing.bids.every((b) => b !== null)).toBe(true);
    expect(spades.turn(playing)).toBe(1);
  });

  it('refuses anything but a whole number from 0 to 13', () => {
    const s = deal();
    for (const bad of [-1, 14, 2.5, NaN, '3', null, undefined]) {
      expect(spades.apply(s, { type: 'bid', tricks: bad } as SpadesMove)).toBe(s);
    }
  });
});

describe('playing', () => {
  it('makes a player follow suit when able, and otherwise allows any card', () => {
    const s = (hand: string) =>
      table({ trick: plays(3, 'D5'), hands: [cards(hand), [], [], []] });
    expect(played(s('D2 D1 H4 S3'))).toEqual(['D2', 'D1']);
    expect(played(s('H4 S3 C9'))).toEqual(['H4', 'S3', 'C9']);
    expect(spades.apply(s('D2 H4'), play('H4'))).toEqual(s('D2 H4'));
  });

  it('keeps spades from being led until broken, unless nothing else is left', () => {
    const lead = (hand: string, tricks = [quiet(0)]) =>
      played(table({ tricks, hands: [cards(hand), [], [], []] }));
    expect(lead('S4 S12 D3')).toEqual(['D3']);
    expect(lead('S4 D3', [])).toEqual(['D3']);
    expect(lead('S4 S9')).toEqual(['S4', 'S9']);
    expect(lead('S4 D3', [{ plays: plays(0, 'D5 S6 H2 D7'), winner: 1 }, quiet(0)])).toEqual(['S4', 'D3']);
  });

  it('lets the highest spade win, and keeps the trick until collected', () => {
    let s = table({
      trick: plays(1, 'D13 S2 D1'),
      hands: [cards('S3 H4'), cards('C5'), cards('C6'), cards('C7')],
    });
    s = spades.apply(s, play('S3'));
    expect(s.trick).toHaveLength(4);
    expect(spades.turn(s)).toBe(0);
    expect(spades.legalMoves(s)).toEqual([collect]);
    expect(viewFor(s, 1)).toMatchObject({ winner: 0, taken: [0, 0, 0, 0], broken: true });
    s = spades.apply(s, collect);
    expect(spades.turn(s)).toBe(0);
    expect(viewFor(s, 1)).toMatchObject({ winner: null, trick: [], taken: [1, 0, 0, 0] });
  });

  it('refuses moves that belong to another moment, and nonsense', () => {
    const bidding = deal();
    const playing = playUntil(deal(), (s) => s.phase === 'playing');
    for (const m of [play(bidding.hands[0]![0]!.id), collect, nextHand]) {
      expect(spades.apply(bidding, m)).toBe(bidding);
    }
    for (const m of [bid(3), collect, nextHand, null, undefined, {}, { type: 'play' }]) {
      expect(spades.apply(playing, m as SpadesMove)).toBe(playing);
    }
  });
});

describe('scoring', () => {
  const hand = (bids: number[], taken: number[]): HandRecord => ({ bids, taken });
  /** Seats 0 and 2 against 1 and 3. The other side bids and takes the rest unless a test says so. */
  const score = (...history: HandRecord[]) => totals(history);

  it('gives ten a trick for a made contract and one for each extra', () => {
    expect(score(hand([4, 3, 2, 3], [5, 3, 2, 3]))).toEqual({ scores: [61, 60], bags: [1, 0] });
  });

  it('takes ten a trick for a missed contract, with no bags', () => {
    expect(score(hand([4, 3, 4, 3], [5, 3, 2, 3]))).toEqual({ scores: [-80, 60], bags: [0, 0] });
  });

  it('judges a nil by that player alone', () => {
    expect(score(hand([0, 4, 5, 4], [0, 4, 5, 4]))).toEqual({ scores: [150, 80], bags: [0, 0] });
    // The two tricks of the failed nil make the partner's contract, with one to spare.
    expect(score(hand([0, 4, 5, 3], [2, 4, 4, 3]))).toEqual({ scores: [-49, 70], bags: [1, 0] });
    expect(score(hand([0, 4, 5, 4], [1, 5, 3, 4]))).toEqual({ scores: [-150, 81], bags: [0, 1] });
  });

  it('judges two nils on one side separately, their tricks being bags', () => {
    expect(score(hand([0, 6, 0, 6], [0, 6, 1, 6]))).toEqual({ scores: [1, 120], bags: [1, 0] });
    expect(score(hand([0, 6, 0, 7], [0, 6, 0, 7])).scores).toEqual([200, 130]);
  });

  it('takes 100 for every ten bags and keeps the rest', () => {
    const six = hand([1, 3, 1, 3], [4, 3, 3, 3]); // five bags
    expect(score(six)).toEqual({ scores: [25, 60], bags: [5, 0] });
    expect(score(six, six)).toEqual({ scores: [-50, 120], bags: [0, 0] });
    const seven = hand([1, 3, 1, 2], [5, 3, 3, 2]); // six bags
    expect(score(seven, seven)).toEqual({ scores: [-48, 100], bags: [2, 0] });
  });

  const lastTrick = (parts: Partial<SpadesState>) =>
    spades.apply(
      table({ tricks: Array.from({ length: 12 }, (_, i) => quiet(i % 4)), trick: plays(0, 'H2 H3 H4 H5'), ...parts }),
      collect,
    );

  it('records the hand and waits for the next one', () => {
    const s = lastTrick({});
    expect(s.phase).toBe('finished');
    expect(s.history).toEqual([hand([3, 3, 3, 3], [3, 3, 3, 4])]);
    expect(viewFor(s, 0)).toMatchObject({ scores: [60, 61], bags: [0, 1], winners: null });
    expect(spades.turn(s)).toBe(0);
    expect(spades.legalMoves(s)).toEqual([nextHand]);
  });

  const rich = (us: number, them: number) =>
    Array.from({ length: 4 }, () => hand([us, them, 0, 0], [us, them, 0, 0]));

  it('ends at 500, the higher score winning when both are there', () => {
    // Four hands: 4 x (60 + 100) = 640 against 4 x (70 + 100) = 680.
    const s = lastTrick({ history: rich(6, 7), hand: 4 });
    expect(viewFor(s, 0).scores).toEqual([700, 741]);
    expect(spades.outcome(s)).toEqual({ winners: [1, 3] });
    expect(spades.result(s)).toBe('lost');
    expect(spades.legalMoves(s)).toEqual([]);
    expect(spades.apply(s, nextHand)).toBe(s);
    expect(spades.result(lastTrick({ history: rich(7, 6), hand: 4 }))).toBe('won');
  });

  it('plays another hand when both are over 500 and level', () => {
    const over = lastTrick({ history: rich(6, 6), hand: 4 });
    expect(spades.outcome(over)).not.toBeNull();
    const tied = { ...over, history: [...rich(6, 6), hand([3, 3, 3, 3], [3, 3, 3, 3])] };
    expect(viewFor(tied, 0).scores).toEqual([700, 700]);
    expect(spades.outcome(tied)).toBeNull();
    expect(spades.legalMoves(tied)).toEqual([nextHand]);
  });
});

describe('next hand', () => {
  it('deals a hand that the state alone decides', () => {
    const done = playUntil(deal(9), (s) => s.phase === 'finished');
    const next = spades.apply(done, nextHand);
    expect(next).toEqual(spades.apply(JSON.parse(JSON.stringify(done)) as SpadesState, nextHand));
    expect(next).toMatchObject({ hand: 1, phase: 'bidding', tricks: [], bids: [null, null, null, null] });
    expect(next.hands).not.toEqual(deal(9).hands);
  });
});

describe('random play', () => {
  it('keeps every rule over many games', () => {
    for (let seed = 0; seed < 10; seed++) {
      const random = createRandom(seed + 1000);
      let s = deepFreeze(deal(seed));
      let steps = 0;
      while (!spades.outcome(s)) {
        if (++steps > 20_000) throw new Error('the game does not end');
        if (s.phase === 'playing' && s.trick.length < 4) {
          const legal = new Set(played(s));
          expect(legal.size).toBeGreaterThan(0);
          const wrong = s.hands.flat().filter((c) => (spades.apply(s, play(c.id)) !== s) !== legal.has(c.id));
          expect(wrong).toEqual([]);
        } else if (s.phase !== 'bidding') {
          expect(spades.turn(s)).toBe(0);
        }
        const next = deepFreeze(spades.apply(s, randomMove(s, random)));
        expect(next).not.toBe(s);
        s = next;
        if (steps % 11 === 0) expect(isSpadesState(JSON.parse(JSON.stringify(s)))).toBe(true);
      }
      expect(Math.max(...viewFor(s, 0).scores)).toBeGreaterThanOrEqual(500);
      expect(spades.outcome(s)!.winners).toHaveLength(2);
      expect(isSpadesState(s)).toBe(true);
    }
  }, 30_000);
});

describe('isSpadesState', () => {
  const bidding = spades.apply(deal(4), bid(3));
  const middle = playUntil(deal(4), (s) => s.tricks.length === 5 && s.trick.length === 2);
  const second = playUntil(deal(4), (s) => s.hand === 1 && s.tricks.length === 2 && s.trick.length === 4);
  const copy = (s: SpadesState) => JSON.parse(JSON.stringify(s));

  it('accepts reachable states', () => {
    for (const s of [deal(4), bidding, middle, second]) expect(isSpadesState(copy(s))).toBe(true);
  });

  it('rejects anything else without throwing', () => {
    for (const bad of [null, undefined, 1, 'x', [], {}, { seed: 1 }]) expect(isSpadesState(bad)).toBe(false);
    for (const good of [bidding, middle, second]) {
      const damage: ((s: any) => void)[] = [
        (s) => (s.seed += 1),
        (s) => (s.seed = null),
        (s) => (s.hand += 1),
        (s) => (s.hand = -1),
        (s) => (s.hand = null),
        (s) => (s.hand = false),
        (s) => (s.hand = String(s.hand)),
        (s) => (s.phase = 'finished'),
        (s) => (s.phase = 'x'),
        (s) => s.hands[0].pop(),
        (s) => (s.hands[2][0] = null),
        (s) => s.hands.pop(),
        (s) => ([s.hands[1][0], s.hands[2][0]] = [s.hands[2][0], s.hands[1][0]]),
        (s) => (s.bids = [3, 3, 3]),
        (s) => (s.bids = [3, 3, 3, 14]),
        (s) => (s.bids = [null, 3, 3, 3]),
        (s) => (s.bids = 'abcd'),
        (s) => (s.trick = {}),
        (s) => (s.trick = [{ seat: 0, card: {} }]),
        (s) => (s.tricks = [null]),
        (s) => s.tricks.push({ plays: [], winner: 0 }),
        (s) => (s.history = {}),
        (s) => s.history.push(null),
        (s) => s.history.push({ bids: [1, 1, 1, 1], taken: [13, 0, 0, 0] }),
      ];
      for (const harm of damage) {
        const s = copy(good);
        harm(s);
        expect(isSpadesState(s), harm.toString()).toBe(false);
      }
      for (const key of Object.keys(good)) {
        const s = copy(good);
        delete s[key];
        expect(isSpadesState(s), key).toBe(false);
      }
    }
    for (const row of [
      { bids: [1, 1, 1, 1], taken: [13, 1, 0, 0] },
      { bids: [1, 1, 1, 14], taken: [13, 0, 0, 0] },
      { bids: [1, 1, 1, null], taken: [13, 0, 0, 0] },
      { bids: [1, 1, 1, 1], taken: [14, -1, 0, 0] },
      { bids: [1, 1, 1, 1] },
      [],
    ]) {
      expect(isSpadesState({ ...copy(second), history: [row] }), JSON.stringify(row)).toBe(false);
    }
  });

  it('rejects a hand played on after the game was over', () => {
    const row = { bids: [0, 6, 7, 0], taken: [0, 6, 7, 0] }; // 170 to 160 a hand
    const after = (n: number) => ({ ...deal(4), ...dealtHand(n), history: Array(n).fill(row) });
    const dealtHand = (n: number) => {
      let s = deal(4);
      for (let i = 0; i < n; i++) s = spades.apply(playUntil(s, (x) => x.phase === 'finished'), nextHand);
      return { hand: n, hands: s.hands };
    };
    expect(isSpadesState(after(2))).toBe(true);
    expect(isSpadesState(after(3))).toBe(false);
  });
});

describe('viewFor', () => {
  it('shares nothing with the state that a change to the view could reach', () => {
    const s = playUntil(deal(3), (x) => x.hand === 1 && x.tricks.length === 2 && x.trick.length === 2);
    const before = JSON.stringify(s);
    const wreck = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      Object.values(value).forEach(wreck);
      if (Array.isArray(value)) value.length = 0;
      else for (const key of Object.keys(value)) delete (value as Record<string, unknown>)[key];
    };
    for (let seat = 0; seat < 4; seat++) wreck(viewFor(s, seat));
    expect(JSON.stringify(s)).toBe(before);
  });

  it('never depends on what a person in that seat cannot know', () => {
    const random = createRandom(77);
    for (let seed = 0; seed < 6; seed++) {
      let s = deal(seed);
      for (let i = 0; i < 150; i++) {
        for (let seat = 0; seat < 4; seat++) {
          const pool = shuffle(s.hands.flatMap((h, x) => (x === seat ? [] : h)), random);
          const hands = s.hands.map((h, x) => (x === seat ? h : pool.splice(0, h.length)));
          const view = viewFor({ ...s, seed: s.seed + 1, hands }, seat);
          expect(view).toEqual(viewFor(s, seat));
          expect(JSON.stringify(view)).not.toContain('seed');
        }
        s = spades.apply(s, randomMove(s, random));
      }
    }
  });

  it('holds only the seat\'s own cards and those played', () => {
    const s = playUntil(deal(3), (x) => x.tricks.length === 4 && x.trick.length === 3);
    const open = [...s.trick, ...s.tricks.flatMap((t) => t.plays)].map((p) => p.card.id);
    for (let seat = 0; seat < 4; seat++) {
      const known = new Set([...open, ...s.hands[seat]!.map((c) => c.id)]);
      const shown = JSON.stringify(viewFor(s, seat)).match(/"[SHDC]\d+"/g)!;
      for (const id of shown) expect(known.has(id.slice(1, -1))).toBe(true);
    }
  });
});

describe('bots', () => {
  const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
  const choose = (s: SpadesState, level: BotLevel, seed = 1) => {
    const seat = spades.turn(s);
    return chooseMove(viewFor(s, seat), level, createRandom(seed));
  };
  /** One hand played out by bots, one level per seat. Every move has to be legal. */
  const playHand = (start: SpadesState, levels: BotLevel[], random: () => number) => {
    let s = start;
    do {
      const seat = spades.turn(s);
      const next = spades.apply(s, chooseMove(viewFor(s, seat), levels[seat]!, random));
      if (next === s) throw new Error(`${levels[seat]} made an illegal move`);
      s = next;
    } while (s.phase !== 'finished');
    return s;
  };

  it.each([
    ['easy', 40],
    ['normal', 40],
    ['hard', 1],
  ] as const)('%s finishes whole games legally', (level, games) => {
    for (let seed = 0; seed < games; seed++) {
      const random = createRandom(seed);
      let s = deal(seed);
      while (!spades.outcome(s)) {
        s = playHand(s, [level, level, level, level], random);
        if (s.hand > 200) throw new Error('the game does not end');
      }
      expect(spades.outcome(s)!.winners).toHaveLength(2);
      expect(isSpadesState(s)).toBe(true);
    }
  }, 60_000);

  it.each(LEVELS)('%s answers in positions no sensible game reaches', (level) => {
    for (let seed = 0; seed < 8; seed++) {
      const random = createRandom(seed);
      let s = deal(seed + 50);
      for (let i = 0; i < 140; i++) {
        expect(spades.apply(s, choose(s, level, i))).not.toBe(s);
        const moves = spades.legalMoves(s);
        s = spades.apply(s, moves[Math.floor(random() * moves.length)]!);
      }
    }
  }, 60_000);

  it.each(LEVELS)('%s gives the same move for the same view and seed, and leaves the view alone', (level) => {
    const s = deepFreeze(playUntil(deal(6), (x) => x.tricks.length === 3 && x.trick.length === 1));
    expect(choose(s, level, 5)).toEqual(choose(s, level, 5));
    expect(choose(deepFreeze(deal(6)), level, 5)).toEqual(choose(deal(6), level, 5));
  });

  it.each(LEVELS)('%s refuses to move out of turn', (level) => {
    expect(() => chooseMove(viewFor(deal(), 1), level, createRandom(1))).toThrow();
  });

  const bidOn = (hand: string, level: BotLevel) => {
    const own = cards(hand);
    const rest = fullDeck().filter((c) => !own.some((o) => o.id === c.id));
    const hands = [own, rest.slice(0, 13), rest.slice(13, 26), rest.slice(26)];
    const m = choose({ ...deal(), hands }, level);
    return m.type === 'bid' ? m.tricks : -1;
  };

  it('bids high on a strong hand and nil on a helpless one', () => {
    for (const level of LEVELS) {
      expect(bidOn('S1 S13 S12 S11 S9 S5 H1 H13 D1 D13 C1 C4 C3', level)).toBeGreaterThanOrEqual(7);
    }
    for (const level of ['normal', 'hard'] as const) {
      expect(bidOn('S2 S4 H2 H3 H5 H8 D2 D4 D6 D9 C3 C5 C7', level)).toBe(0);
    }
  });

  it.each(['normal', 'hard'] as const)('%s covers a partner who bid nil', (level) => {
    // Partner, seat 2, is winning with the ten, and this seat plays last.
    const s = table({
      bids: [4, 4, 0, 4],
      tricks: [quiet(1)],
      trick: plays(1, 'D3 D10 D4'),
      hands: [cards('D2 D13 C9'), cards('S5 C10'), cards('H2 H3'), cards('S6 C11')],
    });
    expect(choose(s, level)).toEqual(play('D13'));
  });

  it.each(['normal', 'hard'] as const)('%s tells apart two cards with the card to beat between them', (level) => {
    // Seats 0 and 2 need one more trick, and this is the last they can hope for.
    const s = table({
      bids: [3, 5, 3, 1],
      tricks: Array.from({ length: 11 }, (_, i) => quiet(i < 5 ? 0 : 1)),
      trick: plays(1, 'D13 D4 D5'),
      hands: [cards('D12 D1'), cards('S5'), cards('H2'), cards('S6')],
    });
    expect(choose(s, level)).toEqual(play('D1'));
  });

  it.each(['normal', 'hard'] as const)('%s ducks when its own nil is at stake', (level) => {
    const s = table({
      bids: [0, 4, 4, 4],
      tricks: [quiet(1)],
      trick: plays(3, 'D9'),
      hands: [cards('D2 D8 D13'), cards('S5 C10 H4'), cards('H2 H3 D1'), cards('S6 C11')],
    });
    expect(choose(s, level)).not.toEqual(play('D13'));
  });

  it.each([
    ['normal', 200],
    ['hard', 25],
  ] as const)('%s bids contracts it mostly makes, without bidding far too little', (level, deals) => {
    let made = 0;
    let contracts = 0;
    let bags = 0;
    for (let seed = 0; seed < deals; seed++) {
      const s = playHand(deal(seed), [level, level, level, level], createRandom(seed));
      const { bids, taken } = s.history[0]!;
      for (const team of [0, 1]) {
        const contract = bids[team]! + bids[team + 2]!;
        if (!contract) continue;
        const tricks = taken[team]! + taken[team + 2]!;
        contracts++;
        if (tricks >= contract) made++;
        bags += Math.max(0, tricks - contract);
      }
    }
    expect(made / contracts).toBeGreaterThan(0.6);
    expect(made / contracts).toBeLessThan(0.97);
    expect(bags / contracts).toBeLessThan(2);
  }, 60_000);

  /** How far the first team's level beats the other's, in points a hand, each deal played both ways. */
  const margin = (us: BotLevel, them: BotLevel, deals: number) => {
    let sum = 0;
    for (let seed = 0; seed < deals; seed++) {
      for (const side of [0, 1]) {
        const seats = [0, 1, 2, 3].map((seat) => (seat % 2 === side ? us : them));
        const { scores } = totals(playHand(deal(seed), seats, createRandom(seed)).history);
        sum += scores[side]! - scores[1 - side]!;
      }
    }
    return sum / (deals * 2);
  };

  it('normal scores far more than easy', () => {
    expect(margin('normal', 'easy', 300)).toBeGreaterThan(25);
  }, 60_000);

  it('hard scores clearly more than normal', () => {
    expect(margin('hard', 'normal', 35)).toBeGreaterThan(10);
  }, 60_000);

  it('hard beats easy at whole games', () => {
    let won = 0;
    for (let seed = 0; seed < 8; seed++) {
      const side = seed % 2;
      const random = createRandom(seed);
      let s = deal(seed >> 1);
      const seats = [0, 1, 2, 3].map((seat): BotLevel => (seat % 2 === side ? 'hard' : 'easy'));
      while (!spades.outcome(s)) s = playHand(s, seats, random);
      if (spades.outcome(s)!.winners.includes(side)) won++;
    }
    expect(won).toBeGreaterThanOrEqual(7);
  }, 60_000);
});
