import { describe, expect, it } from 'vitest';
import type { DeckCard, Suit } from '../../src/games/cards';
import {
  hearts,
  isHeartsState,
  passDirection,
  viewFor,
  type HeartsMove,
  type HeartsState,
} from '../../src/games/hearts/engine';
import { chooseMove } from '../../src/games/hearts/bot';
import type { Play } from '../../src/games/tricks';
import type { BotLevel } from '../../src/games/types';
import { createRandom, shuffle } from '../../src/lib/random';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const cards = (text: string) => text.split(' ').filter(Boolean).map(card);
const ids = (list: DeckCard[]) => list.map((c) => c.id);
const plays = (first: number, text: string): Play[] =>
  cards(text).map((c, i) => ({ seat: (first + i) % 4, card: c }));
const play = (id: string): HeartsMove => ({ type: 'play', card: id });
const collect: HeartsMove = { type: 'collect' };
const nextHand: HeartsMove = { type: 'nextHand' };

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const deal = (seed = 1) => hearts.create(seed, {});

/** A hand in progress with only the cards a test cares about. */
const table = (parts: Partial<HeartsState>): HeartsState => ({
  seed: 1,
  hand: 3,
  phase: 'playing',
  hands: [[], [], [], []],
  passed: [null, null, null, null],
  tricks: [],
  trick: [],
  history: [],
  ...parts,
});
/** An earlier trick with no points that `winner` took, so the first-trick rules are over. */
const quiet = (winner: number) => ({ plays: plays(winner, 'C1 C3 C4 C5'), winner });

const played = (s: HeartsState) =>
  hearts.legalMoves(s).map((m) => (m.type === 'play' ? m.card : m.type));

const randomMove = (s: HeartsState, random: () => number): HeartsMove => {
  const moves = hearts.legalMoves(s);
  return moves[Math.floor(random() * moves.length)]!;
};
const passAll = (s: HeartsState) => {
  while (s.phase === 'passing') s = hearts.apply(s, hearts.legalMoves(s)[0]!);
  return s;
};
const playUntil = (s: HeartsState, stop: (s: HeartsState) => boolean, random = createRandom(5)) => {
  while (!stop(s)) s = hearts.apply(s, randomMove(s, random));
  return s;
};

describe('deal', () => {
  it('gives every seat 13 different cards and starts with passing', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(s.phase).toBe('passing');
    expect(hearts.turn(s)).toBe(0);
    expect(hearts.result(s)).toBe('playing');
  });

  it('repeats for the same seed and differs for others, whatever the options', () => {
    expect(hearts.create(7, null)).toEqual(hearts.create(7, { odd: true }));
    expect(deal(7).hands).not.toEqual(deal(8).hands);
  });

  it('does not give a later hand of one seed as the first hand of a nearby seed', () => {
    const later = hearts.apply(playUntil(deal(1), (s) => s.phase === 'finished'), nextHand);
    for (let seed = 0; seed < 20; seed++) expect(deal(seed).hands).not.toEqual(later.hands);
  });

  it('always deals these cards for this seed, because saved games depend on it', () => {
    const text = (s: HeartsState) => s.hands.map((h) => h.map((c) => c.id).join(' '));
    expect(text(deal(12345))).toEqual([
      'S5 S8 H2 H10 H13 H1 D4 D5 D6 D11 C3 C8 C13',
      'S3 S6 S7 S9 S12 S1 H9 D2 D7 D8 C6 C7 C1',
      'S2 S10 S11 S13 H5 H6 H8 H11 D3 D12 D1 C9 C10',
      'S4 H3 H4 H7 H12 D9 D10 D13 C2 C4 C5 C11 C12',
    ]);
    // The second hand is dealt from the same seed.
    const second = hearts.apply(playUntil(deal(12345), (s) => s.phase === 'finished'), nextHand);
    expect(text(second)).toEqual([
      'S2 S6 S7 H3 H4 H6 H8 H11 D5 D7 D9 C2 C5',
      'S12 S13 H2 H10 H1 D4 D12 C3 C4 C6 C8 C9 C12',
      'S3 S8 S11 S1 H7 H9 H13 D2 D8 D13 C7 C13 C1',
      'S4 S5 S9 S10 H5 H12 D3 D6 D10 D11 D1 C10 C11',
    ]);
  });
});

describe('passing', () => {
  it('goes left, right, across, then none, and repeats', () => {
    expect([0, 1, 2, 3, 4].map(passDirection)).toEqual(['left', 'right', 'across', 'none', 'left']);
  });

  it.each([
    [0, 1],
    [1, 3],
    [2, 2],
  ])('in hand %i moves the cards %i seats round, once everybody has chosen', (hand, offset) => {
    let s: HeartsState = { ...deal(3), hand, history: Array(hand).fill([26, 0, 0, 0]) };
    const chosen = s.hands.map((h) => h.slice(0, 3));
    for (let seat = 0; seat < 4; seat++) {
      expect(s.phase).toBe('passing');
      expect(hearts.turn(s)).toBe(seat);
      expect(viewFor(s, seat).received).toBeNull();
      s = hearts.apply(s, { type: 'pass', cards: ids(chosen[seat]!) });
    }
    expect(s.phase).toBe('playing');
    for (let seat = 0; seat < 4; seat++) {
      const to = (seat + offset) % 4;
      expect(ids(s.hands[to]!)).toEqual(expect.arrayContaining(ids(chosen[seat]!)));
      expect(s.hands[to]).toHaveLength(13);
      expect(viewFor(s, to).received).toEqual(chosen[seat]);
      expect(viewFor(s, seat).given).toEqual(chosen[seat]);
    }
  });

  it('takes exactly three different cards of the hand, in any order', () => {
    const s = deal();
    const [a, b, c, d] = ids(s.hands[0]!) as [string, string, string, string];
    const other = s.hands[1]![0]!.id;
    for (const bad of [[a, b], [a, b, c, d], [a, a, b], [a, b, other], [a, b, 'X9'], 'abc', null]) {
      expect(hearts.apply(s, { type: 'pass', cards: bad } as HeartsMove)).toBe(s);
    }
    expect(hearts.apply(s, { type: 'pass', cards: [c, a, b] })).toEqual(
      hearts.apply(s, { type: 'pass', cards: [a, b, c] }),
    );
    expect(hearts.legalMoves(s)).toHaveLength(286);
  });

  it('is skipped in the fourth hand', () => {
    let s = deal(2);
    for (let i = 0; i < 3; i++) s = hearts.apply(playUntil(s, (x) => x.phase === 'finished'), nextHand);
    expect(s.hand).toBe(3);
    expect(s.phase).toBe('playing');
    expect(viewFor(s, 0)).toMatchObject({ direction: 'none', given: null, received: null });
  });
});

describe('playing', () => {
  it('starts with the two of clubs from whoever holds it', () => {
    const s = passAll(deal());
    const holder = s.hands.findIndex((h) => h.some((c) => c.id === 'C2'));
    expect(hearts.turn(s)).toBe(holder);
    expect(hearts.legalMoves(s)).toEqual([play('C2')]);
    expect(hearts.turn(hearts.apply(s, play('C2')))).toBe((holder + 1) % 4);
  });

  it('makes a player follow suit when able', () => {
    const s = table({
      tricks: [quiet(3)],
      trick: plays(3, 'D5'),
      hands: [cards('D2 D1 H4 S3'), [], [], []],
    });
    expect(played(s)).toEqual(['D2', 'D1']);
    expect(hearts.apply(s, play('H4'))).toBe(s);
    expect(hearts.apply(s, play('D9'))).toBe(s);
  });

  it('allows no points on the first trick unless there is no choice', () => {
    const first = (hand: string) =>
      played(table({ trick: plays(3, 'C2'), hands: [cards(hand), [], [], []] }));
    expect(first('H4 S12 D3 S1')).toEqual(['D3', 'S1']);
    expect(first('H4 S12')).toEqual(['H4', 'S12']);
    expect(first('H4 C9')).toEqual(['C9']);
  });

  it('keeps hearts from being led until broken, unless nothing else is left', () => {
    const lead = (hand: string, tricks = [quiet(0)]) =>
      played(table({ tricks, hands: [cards(hand), [], [], []] }));
    expect(lead('H4 S12 D3')).toEqual(['S12', 'D3']);
    expect(lead('H4 H9')).toEqual(['H4', 'H9']);
    expect(lead('H4 D3', [quiet(1), { plays: plays(1, 'D5 D6 H2 D7'), winner: 0 }])).toEqual([
      'H4',
      'D3',
    ]);
    // The queen of spades alone does not break hearts.
    expect(lead('H4 D3', [quiet(1), { plays: plays(1, 'D5 D6 S12 D7'), winner: 0 }])).toEqual(['D3']);
  });

  it('gives the trick to the highest card of the suit led, ace high, and keeps it until collected', () => {
    let s = table({
      tricks: [quiet(1)],
      trick: plays(1, 'D13 H1 D1'),
      hands: [cards('D3 S4'), cards('S5'), cards('S6'), cards('S7')],
    });
    s = hearts.apply(s, play('D3'));
    expect(ids(s.trick.map((p) => p.card))).toEqual(['D13', 'H1', 'D1', 'D3']);
    expect(hearts.turn(s)).toBe(0);
    expect(hearts.legalMoves(s)).toEqual([collect]);
    expect(viewFor(s, 0)).toMatchObject({ winner: 3, taken: [0, 0, 0, 0], broken: true });
    s = hearts.apply(s, collect);
    expect(s.trick).toEqual([]);
    expect(s.tricks.at(-1)!.winner).toBe(3);
    expect(hearts.turn(s)).toBe(3);
    expect(viewFor(s, 0)).toMatchObject({ winner: null, taken: [0, 0, 0, 1] });
  });

  it('refuses moves that belong to another moment, and nonsense', () => {
    const passing = deal();
    const playing = passAll(deal());
    for (const m of [play('C2'), collect, nextHand]) expect(hearts.apply(passing, m)).toBe(passing);
    for (const m of [
      collect,
      nextHand,
      { type: 'pass', cards: ids(playing.hands[0]!.slice(0, 3)) },
      null,
      undefined,
      {},
      { type: 'play' },
    ]) {
      expect(hearts.apply(playing, m as HeartsMove)).toBe(playing);
    }
  });
});

describe('scoring', () => {
  /** The last trick of a hand, with the points so far already in `tricks`. */
  const lastTrick = (earlier: { plays: Play[]; winner: number }[], final: Play[], history: number[][] = []) => {
    const tricks = [...Array.from({ length: 12 - earlier.length }, () => quiet(0)), ...earlier];
    return hearts.apply(
      table({ tricks, trick: final, history, hand: history.length }),
      collect,
    );
  };
  const allHearts = (winner: number) => [
    { plays: plays(winner, 'H1 H2 H3 H4'), winner },
    { plays: plays(winner, 'H13 H5 H6 H7'), winner },
    { plays: plays(winner, 'H12 H8 H9 H10'), winner },
  ];

  it('counts one for each heart and thirteen for the queen of spades', () => {
    const s = lastTrick(allHearts(2), plays(1, 'S13 S12 H11 S2'));
    expect(s.phase).toBe('finished');
    expect(s.history).toEqual([[0, 14, 12, 0]]);
    expect(hearts.legalMoves(s)).toEqual([nextHand]);
    expect(hearts.turn(s)).toBe(0);
  });

  it('gives the others 26 when one player takes everything', () => {
    const s = lastTrick(allHearts(2), plays(2, 'S13 S12 H11 S2'));
    expect(s.history).toEqual([[26, 26, 0, 26]]);
    expect(viewFor(s, 0)).toMatchObject({ taken: [0, 0, 26, 0], moon: 2, scores: [26, 26, 0, 26] });
  });

  const before = (...rows: number[][]) => rows;
  it('ends at 100 with the lowest score winning', () => {
    // 26 + 26 + 26 + 14 = 92, and 14 more is over 100.
    const s = lastTrick(
      allHearts(2),
      plays(1, 'S13 S12 H11 S2'),
      before([0, 26, 0, 0], [0, 26, 0, 0], [0, 26, 0, 0], [12, 14, 0, 0]),
    );
    expect(viewFor(s, 0).scores).toEqual([12, 106, 12, 0]);
    expect(hearts.outcome(s)).toEqual({ winners: [3] });
    expect(hearts.result(s)).toBe('lost');
    expect(hearts.legalMoves(s)).toEqual([]);
    expect(hearts.apply(s, nextHand)).toBe(s);
  });

  it('plays another hand when the lowest score is tied', () => {
    const s = lastTrick(
      allHearts(2),
      plays(1, 'S13 S12 H11 S2'),
      before([0, 26, 0, 0], [0, 26, 0, 0], [0, 26, 0, 0], [0, 26, 0, 0]),
    );
    expect(viewFor(s, 0).scores).toEqual([0, 118, 12, 0]);
    expect(hearts.outcome(s)).toBeNull();
    expect(hearts.legalMoves(s)).toEqual([nextHand]);
  });

  it('reports a win for seat 0', () => {
    const rows = before([0, 26, 0, 0], [0, 26, 0, 0], [0, 26, 0, 0], [0, 14, 0, 12]);
    expect(hearts.result(lastTrick(allHearts(2), plays(1, 'S13 S12 H11 S2'), rows))).toBe('won');
  });
});

describe('next hand', () => {
  it('deals a hand that the state alone decides', () => {
    const done = playUntil(deal(9), (s) => s.phase === 'finished');
    const again = hearts.apply(JSON.parse(JSON.stringify(done)) as HeartsState, nextHand);
    const next = hearts.apply(done, nextHand);
    expect(next).toEqual(again);
    expect(next).toMatchObject({ hand: 1, phase: 'passing', tricks: [], trick: [] });
    expect(next.hands).not.toEqual(deal(9).hands);
    expect(viewFor(next, 0).dealer).toBe((viewFor(done, 0).dealer + 1) % 4);
  });
});

describe('random play', () => {
  it('keeps every rule over many games', () => {
    for (let seed = 0; seed < 15; seed++) {
      const random = createRandom(seed + 1000);
      let s = deepFreeze(deal(seed));
      let steps = 0;
      while (!hearts.outcome(s)) {
        if (++steps > 6000) throw new Error('the game does not end');
        const moves = hearts.legalMoves(s);
        expect(moves.length).toBeGreaterThan(0);
        const seat = hearts.turn(s);
        if (s.phase === 'playing' && s.trick.length < 4) {
          // legalMoves and apply agree on every card of the deck.
          const legal = new Set(played(s));
          const wrong = s.hands.flat().filter((c) => (hearts.apply(s, play(c.id)) !== s) !== legal.has(c.id));
          expect(wrong).toEqual([]);
        } else {
          expect(s.phase === 'passing' || seat === 0).toBe(true);
        }
        const next = deepFreeze(hearts.apply(s, moves[Math.floor(random() * moves.length)]!));
        expect(next).not.toBe(s);
        s = next;
        if (s.phase !== 'finished') {
          const onTable = [s.hands, s.trick.map((p) => p.card), s.tricks.map((t) => t.plays.map((p) => p.card))];
          const inPassing = s.phase === 'passing' ? s.passed.flatMap((p) => p ?? []) : [];
          expect(new Set([...onTable.flat(3), ...inPassing].map((c) => (c as DeckCard).id)).size).toBe(52);
        }
        if (steps % 7 === 0) expect(isHeartsState(JSON.parse(JSON.stringify(s)))).toBe(true);
      }
      expect(Math.max(...viewFor(s, 0).scores)).toBeGreaterThanOrEqual(100);
      for (const row of s.history) expect([26, 78]).toContain(row.reduce((a, b) => a + b));
      expect(isHeartsState(s)).toBe(true);
    }
  }, 30_000);
});

describe('isHeartsState', () => {
  const passing = hearts.apply(deal(4), hearts.legalMoves(deal(4))[9]!);
  const middle = playUntil(deal(4), (s) => s.tricks.length === 5 && s.trick.length === 2);
  const second = playUntil(deal(4), (s) => s.hand === 1 && s.tricks.length === 2);
  const copy = (s: HeartsState) => JSON.parse(JSON.stringify(s));

  it('accepts reachable states', () => {
    for (const s of [deal(4), passing, middle, second]) expect(isHeartsState(copy(s))).toBe(true);
  });

  it('rejects anything else without throwing', () => {
    for (const bad of [null, undefined, 1, 'x', [], {}, { seed: 1 }]) expect(isHeartsState(bad)).toBe(false);
    for (const good of [passing, middle, second]) {
      const damage: ((s: any) => void)[] = [
        (s) => (s.seed += 1),
        (s) => (s.seed = 1.5),
        (s) => (s.seed = -1),
        (s) => (s.hand += 1),
        (s) => (s.hand = -1),
        (s) => (s.hand = null),
        (s) => (s.hand = false),
        (s) => (s.hand = String(s.hand)),
        (s) => (s.phase = 'finished'),
        (s) => (s.phase = 'x'),
        (s) => s.hands[0].pop(),
        (s) => s.hands[0].reverse(),
        (s) => (s.hands[0][0] = s.hands[1][0]),
        (s) => (s.hands[2][0] = null),
        (s) => s.hands.pop(),
        (s) => ([s.hands[1][0], s.hands[2][0]] = [s.hands[2][0], s.hands[1][0]]),
        (s) => (s.passed = null),
        (s) => (s.passed[0] = null),
        (s) => (s.passed[0] = [1, 2, 3]),
        (s) => (s.passed[0][0].id = { toString: 1, valueOf: 1 }),
        (s) => (s.passed[0][0].rank = 40),
        (s) => (s.trick = {}),
        (s) => (s.trick = [{ seat: 0 }]),
        (s) => (s.tricks = [null]),
        (s) => (s.tricks = null),
        (s) => s.tricks.push({ plays: [], winner: 0 }),
        (s) => (s.history = [[1, 2]]),
        (s) => (s.history = {}),
        (s) => s.history.push([26, 0, 0, 0]),
      ];
      for (const harm of damage) {
        const s = copy(good);
        harm(s);
        expect(isHeartsState(s), harm.toString()).toBe(false);
      }
      for (const key of Object.keys(good)) {
        const s = copy(good);
        delete s[key];
        expect(isHeartsState(s), key).toBe(false);
      }
    }
    for (const row of [[26, 1, 0, 0], [13, 13, 0], [-1, 27, 0, 0], [26, 26, 26, 26], ['26', 0, 0, 0], [52, 26, 0, 0]]) {
      expect(isHeartsState({ ...copy(second), history: [row] }), String(row)).toBe(false);
    }
    const winner = copy(second);
    winner.tricks[0].winner = (winner.tricks[0].winner + 1) % 4;
    expect(isHeartsState(winner)).toBe(false);
  });

  it('rejects a hand played on after the game was over', () => {
    const over = { ...hearts.create(4, {}), hand: 4, history: Array(4).fill([0, 26, 26, 26]) };
    expect(isHeartsState(over)).toBe(false);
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

  /** Mixes the other seats' hidden cards, keeping the number each holds. */
  const mixed = (s: HeartsState, seat: number, random: () => number): HeartsState => {
    const others = [0, 1, 2, 3].filter((x) => x !== seat);
    const waiting = (x: number) => (s.phase === 'passing' ? (s.passed[x] ?? []) : []);
    const pool = shuffle(others.flatMap((x) => [...s.hands[x]!, ...waiting(x)]), random);
    // Once the cards are passed everybody sees who is to lead, so who holds the two of clubs is known.
    const opener = s.phase === 'playing' && !s.tricks.length && !s.trick.length ? hearts.turn(s) : -1;
    const lead = pool.findIndex((c) => c.id === 'C2');
    const kept = opener >= 0 && lead >= 0 ? pool.splice(lead, 1) : [];
    const hands = s.hands.map((h, x) => {
      if (x === seat) return h;
      return x === opener ? [...kept, ...pool.splice(0, h.length - 1)] : pool.splice(0, h.length);
    });
    const passed = s.passed.map((p, x) =>
      x === seat || s.phase !== 'passing' || !p ? p : pool.splice(0, p.length),
    );
    return { ...s, seed: s.seed + 1, hands, passed };
  };

  it('never depends on what a person in that seat cannot know', () => {
    const random = createRandom(77);
    for (let seed = 0; seed < 6; seed++) {
      let s = deal(seed);
      for (let i = 0; i < 150; i++) {
        for (let seat = 0; seat < 4; seat++) {
          expect(viewFor(mixed(s, seat, random), seat)).toEqual(viewFor(s, seat));
        }
        s = hearts.apply(s, randomMove(s, random));
      }
    }
  });

  it('holds only cards that are the seat\'s own, passed by or to it, or played', () => {
    let s = deal(3);
    const random = createRandom(1);
    for (let i = 0; i < 60; i++) {
      for (let seat = 0; seat < 4; seat++) {
        const view = viewFor(s, seat);
        const known = new Set(
          [
            s.hands[seat]!,
            s.passed[seat] ?? [],
            s.phase === 'passing' ? [] : (s.passed[(seat + 3) % 4] ?? []),
            s.trick.map((p) => p.card),
            s.tricks.flatMap((t) => t.plays.map((p) => p.card)),
          ]
            .flat()
            .map((c) => c.id),
        );
        const shown = JSON.stringify(view).match(/"[SHDC]\d+"/g)!.map((x) => x.slice(1, -1));
        for (const id of shown) expect(known.has(id)).toBe(true);
        expect(JSON.stringify(view)).not.toContain('seed');
      }
      s = hearts.apply(s, randomMove(s, random));
    }
  });
});

describe('bots', () => {
  const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
  /** One hand played out by bots, one level per seat. Every move has to be legal. */
  const playHand = (start: HeartsState, levels: BotLevel[], random: () => number) => {
    let s = start;
    do {
      const seat = hearts.turn(s);
      const next = hearts.apply(s, chooseMove(viewFor(s, seat), levels[seat]!, random));
      expect(next).not.toBe(s);
      s = next;
    } while (s.phase !== 'finished');
    return s;
  };
  const playGame = (seed: number, levels: BotLevel[], random: () => number) => {
    let s = deal(seed);
    while (!hearts.outcome(s)) s = playHand(s, levels, random);
    return s;
  };
  const choose = (s: HeartsState, level: BotLevel, seed = 1) => {
    const seat = hearts.turn(s);
    return chooseMove(viewFor(s, seat), level, createRandom(seed));
  };

  it.each([
    ['easy', 60],
    ['normal', 60],
    ['hard', 2],
  ] as const)('%s finishes whole games legally', (level, games) => {
    for (let seed = 0; seed < games; seed++) {
      const s = playGame(seed, [level, level, level, level], createRandom(seed));
      expect(hearts.outcome(s)!.winners).toHaveLength(1);
      expect(isHeartsState(s)).toBe(true);
    }
  }, 60_000);

  it.each(LEVELS)('%s answers in positions no sensible game reaches', (level) => {
    for (let seed = 0; seed < 8; seed++) {
      const random = createRandom(seed);
      let s = deal(seed + 50);
      for (let i = 0; i < 140 && !hearts.outcome(s); i++) {
        expect(hearts.apply(s, choose(s, level, i))).not.toBe(s);
        s = hearts.apply(s, randomMove(s, random));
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

  it.each(['normal', 'hard'] as const)('%s throws the queen of spades on somebody else', (level) => {
    const s = table({
      tricks: [quiet(3)],
      trick: plays(1, 'D9 D13 D2'),
      hands: [cards('S12 H3 C9 C10'), cards('S2 S3 S4'), cards('S5 S6 S7'), cards('S8 S9 H2')],
    });
    expect(choose(s, level)).toEqual(play('S12'));
  });

  it.each(['normal', 'hard'] as const)('%s takes a cheap trick to stop a moon', (level) => {
    // Seat 1 holds all 25 other points and is winning the last heart.
    const heartsGone = [
      { plays: plays(1, 'H1 H2 H3 H4'), winner: 1 },
      { plays: plays(1, 'H13 H5 H6 H7'), winner: 1 },
      { plays: plays(1, 'H12 H8 H9 S12'), winner: 1 },
      { plays: plays(1, 'D1 D2 H10 D3'), winner: 1 },
    ];
    const s = table({
      tricks: [quiet(1), ...heartsGone],
      trick: plays(1, 'D11 D4 H11'),
      hands: [cards('D12 D5'), cards('C13'), cards('C6'), cards('C7')],
    });
    expect(choose(s, level)).toEqual(play('D12'));
  });

  it.each(['normal', 'hard'] as const)('%s tells apart two cards with the card to beat between them', (level) => {
    // Seat 1 has every point so far and leads the trick with the king: the ace stops it, the queen does not.
    const s = table({
      tricks: [
        quiet(1),
        { plays: plays(1, 'H1 H2 H3 H4'), winner: 1 },
        { plays: plays(1, 'H13 H5 H6 H7'), winner: 1 },
        { plays: plays(1, 'H12 H8 H9 S12'), winner: 1 },
        { plays: plays(1, 'S1 S2 H10 S3'), winner: 1 },
      ],
      trick: plays(1, 'D13 D4 H11'),
      hands: [cards('D12 D1'), cards('C13'), cards('C6'), cards('C7')],
    });
    expect(choose(s, level)).toEqual(play('D1'));
  });

  /** Average points a hand for seats of each level, over the same deals with the seats rotated. */
  const compare = (levels: BotLevel[], deals: number) => {
    const points = [0, 0, 0, 0];
    for (let seed = 0; seed < deals; seed++) {
      for (let turn = 0; turn < 4; turn++) {
        // Different hand numbers, so that every way of passing is played.
        const start = { ...deal(seed), hand: seed % 4, phase: seed % 4 === 3 ? 'playing' : 'passing' };
        const seats = levels.map((_, seat) => levels[(seat + turn) % 4]!);
        const s = playHand(start as HeartsState, seats, createRandom(seed));
        s.history.at(-1)!.forEach((n, seat) => (points[(seat + turn) % 4]! += n));
      }
    }
    return points.map((n) => n / (deals * 4));
  };

  it('normal takes far fewer points than easy', () => {
    const [normal, ...easy] = compare(['normal', 'easy', 'easy', 'easy'], 150);
    expect(normal!).toBeLessThan(Math.min(...easy) - 2);
  }, 60_000);

  it('hard takes far fewer points than easy, and fewer than normal', () => {
    const [hard, ...easy] = compare(['hard', 'easy', 'easy', 'easy'], 25);
    expect(hard!).toBeLessThan(Math.min(...easy) - 2);
    const [best, ...normal] = compare(['hard', 'normal', 'normal', 'normal'], 40);
    expect(best!).toBeLessThan(Math.min(...normal) - 1);
  }, 60_000);
});
