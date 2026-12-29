import { describe, expect, it } from 'vitest';
import { fullDeck, SUITS, type DeckCard, type Suit } from '../../src/games/cards';
import { chooseMove } from '../../src/games/crazy-eights/bot';
import {
  crazyEights,
  handValue,
  isCrazyEightsState,
  viewFor,
  type CrazyEightsState,
  type Move,
} from '../../src/games/crazy-eights/engine';
import { createRandom } from '../../src/lib/random';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const cards = (...ids: string[]) => ids.map(card);

/**
 * A position with the named cards where they matter. Cards named nowhere go under the top
 * discard, or into the stock when `stock` is 'rest'.
 */
const position = (p: {
  hands: string[][];
  top: string;
  suit?: Suit;
  stock?: string[] | 'rest';
  under?: string[] | 'rest';
  turn?: number;
  passes?: number;
  reshuffles?: number;
}): CrazyEightsState => {
  const stock = p.stock ?? [];
  const under = p.under ?? (stock === 'rest' ? [] : 'rest');
  const used = new Set([
    ...p.hands.flat(),
    p.top,
    ...(stock === 'rest' ? [] : stock),
    ...(under === 'rest' ? [] : under),
  ]);
  const rest = fullDeck().filter((c) => !used.has(c.id));
  return {
    hands: p.hands.map((h) => cards(...h)),
    stock: stock === 'rest' ? rest : cards(...stock),
    discard: [...(under === 'rest' ? rest : cards(...under)), card(p.top)],
    suit: p.suit ?? (p.top[0] as Suit),
    turn: p.turn ?? 0,
    passes: p.passes ?? 0,
    seed: 1,
    reshuffles: p.reshuffles ?? 0,
  };
};
/** Puts the leftover cards in a third hand so that the stock and discards can be exact. */
const exhausted = (hands: string[][], top: string, extra: Partial<Parameters<typeof position>[0]> = {}) => {
  const used = new Set([...hands.flat(), top]);
  const rest = fullDeck()
    .map((c) => c.id)
    .filter((id) => !used.has(id));
  return position({ ...extra, hands: [...hands, rest], top, under: [], stock: [] });
};

const play = (id: string, suit?: Suit): Move =>
  suit ? { type: 'play', card: id, suit } : { type: 'play', card: id };
const draw: Move = { type: 'draw' };
const pass: Move = { type: 'pass' };
const ids = (list: DeckCard[]) => list.map((c) => c.id);
const allCards = (s: CrazyEightsState) => [...s.hands.flat(), ...s.stock, ...s.discard];
const deal = (seed = 1, bots = 1) => crazyEights.create(seed, { bots });
const illegal = (s: CrazyEightsState, m: Move) => expect(crazyEights.apply(s, m)).toBe(s);
const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('deal', () => {
  it.each([
    [1, 7],
    [2, 5],
    [3, 5],
  ])('with %i bots gives %i cards each, seat 0 to start', (bots, size) => {
    const s = deal(4, bots);
    expect(s.hands.map((h) => h.length)).toEqual(Array(bots + 1).fill(size));
    expect(s.discard).toHaveLength(1);
    expect(s.stock).toHaveLength(52 - (bots + 1) * size - 1);
    expect(s.suit).toBe(s.discard[0]!.suit);
    expect(crazyEights.turn(s)).toBe(0);
    expect(crazyEights.outcome(s)).toBeNull();
    expect(new Set(ids(allCards(s))).size).toBe(52);
  });

  it('never starts with an eight', () => {
    for (let seed = 0; seed < 400; seed++) expect(deal(seed).discard[0]!.rank).not.toBe(8);
  });

  it('is repeatable for a seed and different for another', () => {
    expect(deal(5, 2)).toEqual(deal(5, 2));
    expect(deal(5)).not.toEqual(deal(6));
  });

  it.each([undefined, null, {}, { bots: 0 }, { bots: 4 }, { bots: '2' }])(
    'has one bot when the options are %j',
    (options) => {
      expect(crazyEights.create(1, options).hands).toHaveLength(2);
    },
  );
});

describe('playing', () => {
  const s = position({ hands: [['H9', 'S4', 'C8', 'D2'], ['C3', 'C4']], top: 'H4', stock: 'rest' });

  it('matches the suit or the rank and passes the turn clockwise', () => {
    const bySuit = crazyEights.apply(s, play('H9'));
    expect(bySuit.discard.at(-1)).toEqual(card('H9'));
    expect(bySuit.suit).toBe('H');
    expect(ids(bySuit.hands[0]!)).toEqual(['S4', 'C8', 'D2']);
    expect(bySuit.turn).toBe(1);
    expect(crazyEights.apply(s, play('S4')).suit).toBe('S');
  });

  it('goes round the table by seat number', () => {
    let t = position({
      hands: [['H1', 'C1'], ['H2', 'C2'], ['H3', 'C3'], ['H5', 'C5']],
      top: 'H4',
      stock: 'rest',
    });
    for (const [i, id] of ['H1', 'H2', 'H3', 'H5'].entries()) {
      expect(crazyEights.turn(t)).toBe(i);
      t = crazyEights.apply(t, play(id));
    }
    expect(t.turn).toBe(0);
  });

  it('lets an eight go on anything and names the suit', () => {
    for (const suit of SUITS) {
      const next = crazyEights.apply(s, play('C8', suit));
      expect(next.suit).toBe(suit);
      expect(next.discard.at(-1)).toEqual(card('C8'));
    }
  });

  it('follows the named suit, not the suit of the eight', () => {
    const t = position({ hands: [['H9', 'C2'], ['S1']], top: 'C8', suit: 'H', stock: 'rest' });
    expect(crazyEights.legalMoves(t)).toEqual([play('H9')]);
    illegal(t, play('C2'));
  });

  it.each<[string, Move]>([
    ['a card that matches neither', play('D2')],
    ['a card not in the hand', play('H10')],
    ['an eight with no suit', play('C8')],
    ['an eight with a bad suit', play('C8', 'X' as Suit)],
    ['a suit named for another card', play('H9', 'S')],
    ['drawing while able to play', draw],
    ['passing while able to play', pass],
    ['an unknown move', { type: 'fold' } as unknown as Move],
  ])('rejects %s', (_, m) => {
    illegal(s, m);
  });

  it('lists four moves for an eight and one for any other card', () => {
    expect(crazyEights.legalMoves(s)).toEqual([
      play('H9'),
      play('S4'),
      ...SUITS.map((suit) => play('C8', suit)),
    ]);
  });
});

describe('drawing', () => {
  it('takes one card at a time until a card can be played', () => {
    const s = position({ hands: [['S2'], ['C3']], top: 'H4', stock: ['H9', 'D5'] });
    expect(crazyEights.legalMoves(s)).toEqual([draw]);
    illegal(s, pass);
    const one = crazyEights.apply(s, draw);
    expect(ids(one.hands[0]!)).toEqual(['S2', 'D5']);
    expect(one.turn).toBe(0);
    const two = crazyEights.apply(one, draw);
    expect(ids(two.hands[0]!)).toEqual(['S2', 'D5', 'H9']);
    expect(crazyEights.legalMoves(two)).toEqual([play('H9')]);
    illegal(two, draw);
  });

  it('refills an empty stock from the discards under the top card, the same way every time', () => {
    const under = ['D5', 'D6', 'D7', 'D9', 'D10', 'D11'];
    const s = position({ hands: [['S2'], ['C3']], top: 'H4', under, stock: [] });
    // The other 43 cards are not in this position; drawing only needs stock and discards.
    const next = crazyEights.apply(s, draw);
    expect(next.discard).toEqual([card('H4')]);
    expect(next.reshuffles).toBe(1);
    expect(next.hands[0]).toHaveLength(2);
    expect(ids([...next.stock, next.hands[0]![1]!]).sort()).toEqual([...under].sort());
    expect(crazyEights.apply(JSON.parse(JSON.stringify(s)), draw)).toEqual(next);
  });

  it('shuffles differently for another seed', () => {
    const under = fullDeck()
      .filter((c) => c.suit === 'D' && c.rank !== 8)
      .map((c) => c.id);
    const s = position({ hands: [['S2'], ['C3']], top: 'H4', under, stock: [] });
    const order = (t: CrazyEightsState) => ids(crazyEights.apply(t, draw).stock);
    expect(order({ ...s, seed: 2 })).not.toEqual(order(s));
  });

  it('refills only once, so a person who cannot play then passes', () => {
    const under = ['D5', 'D6', 'D7'];
    let s = position({ hands: [['S2'], ['C3']], top: 'H4', under, stock: [] });
    for (let i = 0; i < under.length; i++) s = crazyEights.apply(s, draw);
    // The stock has run out a second time, with cards under the top discard once more.
    expect(s.stock).toEqual([]);
    const again = { ...s, discard: cards('D9', 'D10', 'H4'), hands: [cards('S2'), cards('C3')] };
    expect(crazyEights.legalMoves(again)).toEqual([pass]);
    illegal(again, draw);
    const next = crazyEights.apply(again, pass);
    expect(next.reshuffles).toBe(1);
    expect(next.discard).toEqual(again.discard);
    expect(next.turn).toBe(1);
  });

  it('still draws what is left of the refilled stock', () => {
    const s = position({ hands: [['S2'], ['C3']], top: 'H4', stock: ['D5'], reshuffles: 1 });
    expect(crazyEights.legalMoves(s)).toEqual([draw]);
  });

  it('passes when nothing is left to draw', () => {
    const s = exhausted([['S2'], ['C3']], 'H4');
    expect(crazyEights.legalMoves(s)).toEqual([pass]);
    illegal(s, draw);
    const next = crazyEights.apply(s, pass);
    expect(next.passes).toBe(1);
    expect(next.turn).toBe(1);
  });

  it('forgets the passes once someone plays', () => {
    const s = exhausted([['S2'], ['H3', 'C3']], 'H4');
    const next = crazyEights.apply(crazyEights.apply(s, pass), play('H3'));
    expect(next.passes).toBe(0);
  });
});

describe('ending', () => {
  it('counts eights 50, court cards 10, aces 1 and others their rank', () => {
    expect(handValue(cards('S8', 'H11', 'D12', 'C13', 'S1', 'H10', 'D7'))).toBe(50 + 30 + 1 + 10 + 7);
  });

  it('is won by going out, after which nothing can be done', () => {
    const s = position({ hands: [['H9'], ['C3']], top: 'H4', stock: 'rest' });
    const next = crazyEights.apply(s, play('H9'));
    expect(crazyEights.outcome(next)).toEqual({ winners: [0] });
    expect(crazyEights.result(next)).toBe('won');
    expect(crazyEights.legalMoves(next)).toEqual([]);
    illegal(next, draw);
    illegal(next, pass);
  });

  it('is lost when a bot goes out', () => {
    const s = position({ hands: [['S2'], ['H9']], top: 'H4', stock: 'rest', turn: 1 });
    const next = crazyEights.apply(s, play('H9'));
    expect(crazyEights.outcome(next)).toEqual({ winners: [1] });
    expect(crazyEights.result(next)).toBe('lost');
  });

  const passAll = (s: CrazyEightsState) => s.hands.reduce((t) => crazyEights.apply(t, pass), s);
  it('goes to the lowest hand when everyone passes in turn', () => {
    const two = position({ hands: [['S2'], ['C3']], top: 'H4', under: [], stock: [] });
    const done = passAll(two);
    expect(done.passes).toBe(2);
    expect(crazyEights.outcome(done)).toEqual({ winners: [0] });
    expect(crazyEights.result(done)).toBe('won');
    expect(crazyEights.legalMoves(done)).toEqual([]);
    illegal(done, pass);
  });

  it('scores the round when everyone passes after the one refill', () => {
    const s = position({
      hands: [['S9'], ['C3']],
      top: 'H4',
      stock: [],
      under: ['D5', 'D6'],
      reshuffles: 1,
    });
    const done = passAll(s);
    expect(crazyEights.outcome(done)).toEqual({ winners: [1] });
    expect(crazyEights.result(done)).toBe('lost');
  });

  it('shares a tie', () => {
    const two = position({ hands: [['S2'], ['C2']], top: 'H4', under: [], stock: [] });
    const done = passAll(two);
    expect(crazyEights.outcome(done)).toEqual({ winners: [0, 1] });
    expect(crazyEights.result(done)).toBe('draw');
  });
});

describe('viewFor', () => {
  const s = position({
    hands: [['S2', 'S3'], ['C3'], ['D4', 'D5', 'D6']],
    top: 'C8',
    suit: 'H',
    under: ['H4'],
    stock: ['H9', 'H10'],
    turn: 2,
  });

  it('holds what the seat can know and nothing else', () => {
    expect(viewFor(s, 1)).toEqual({
      seat: 1,
      hand: cards('C3'),
      handSizes: [2, 1, 3],
      top: card('C8'),
      suit: 'H',
      stockSize: 2,
      played: cards('H4', 'C8'),
      canRefill: true,
      turn: 2,
      passes: 0,
    });
    expect(viewFor({ ...s, reshuffles: 1 }, 1).canRefill).toBe(false);
    const text = JSON.stringify(viewFor(s, 1));
    for (const hidden of ['S2', 'S3', 'D4', 'D5', 'D6', 'H9', 'H10']) {
      expect(text).not.toContain(`"${hidden}"`);
    }
    expect(text).not.toContain('seed');
  });

  it('is a copy, so changing it cannot change the game', () => {
    const view = viewFor(s, 0);
    view.hand.pop();
    view.played.pop();
    expect(s.hands[0]).toHaveLength(2);
    expect(s.discard).toHaveLength(2);
  });
});

describe('bot', () => {
  const choose = (s: CrazyEightsState, seed = 1) =>
    chooseMove(viewFor(s, s.turn), 'normal', createRandom(seed));

  it('takes a winning play', () => {
    expect(choose(position({ hands: [['C8'], ['C3']], top: 'H4', stock: 'rest' }))).toMatchObject({
      card: 'C8',
    });
  });

  it('keeps an eight while something else can be played', () => {
    const s = position({ hands: [['C8', 'H2', 'D5'], ['C3', 'C4']], top: 'H4', stock: 'rest' });
    expect(choose(s)).toEqual(play('H2'));
  });

  it('names the suit it holds most of', () => {
    const s = position({ hands: [['C8', 'D2', 'D5', 'S3'], ['C3', 'C4']], top: 'H4', stock: 'rest' });
    expect(choose(s)).toEqual(play('C8', 'D'));
  });

  it('names the suit of its one other card', () => {
    for (const other of ['D2', 'S3', 'C5']) {
      const hand = ['C8', other];
      const made = choose(position({ hands: [hand, ['C3', 'C4']], top: 'H4', stock: 'rest' }));
      expect(made).toEqual(play('C8', other[0] as Suit));
    }
    const late = exhausted([['C8', 'D2'], ['C3', 'C4']], 'H4');
    for (let seed = 1; seed <= 20; seed++) expect(choose(late, seed)).toEqual(play('C8', 'D'));
  });

  it('gives the only legal move', () => {
    expect(choose(position({ hands: [['S2'], ['C3']], top: 'H4', stock: 'rest' }))).toEqual(draw);
    expect(choose(exhausted([['S2'], ['C3']], 'H4'))).toEqual(pass);
    expect(choose(position({ hands: [['C8'], ['C3']], top: 'H4', under: [], stock: [] }))).toMatchObject(
      { card: 'C8' },
    );
  });

  it.each([1, 2, 3])(
    'ends every game within 400 moves with %i bots, always with a legal move',
    (bots) => {
      let refills = 0;
      for (let seed = 1; seed <= 700; seed++) {
        const random = createRandom(seed);
        let s = deepFreeze(deal(seed, bots));
        for (let step = 0; !crazyEights.outcome(s); step++) {
          if (step === 400) throw new Error(`seed ${seed}: still going after 400 moves`);
          const m = chooseMove(viewFor(s, s.turn), 'normal', random);
          const next = crazyEights.apply(s, m);
          if (next === s) throw new Error(`seed ${seed}, step ${step}: ${JSON.stringify(m)}`);
          s = deepFreeze(next);
        }
        expect(s.reshuffles).toBeLessThanOrEqual(1);
        refills += s.reshuffles;
        if (!isCrazyEightsState(JSON.parse(JSON.stringify(s)))) {
          throw new Error(`seed ${seed}: rejected`);
        }
      }
      expect(refills).toBeGreaterThan(0);
    },
    30_000,
  );

  it('gives the same move for the same view and seed', () => {
    const s = deal(12, 3);
    expect(choose(s, 7)).toEqual(choose(s, 7));
  });
});

describe('random play', () => {
  it('keeps all 52 cards, never mutates, and legalMoves agrees with apply', () => {
    const everyMove: Move[] = [
      draw,
      pass,
      ...fullDeck().flatMap((c) => [play(c.id), ...SUITS.map((suit) => play(c.id, suit))]),
    ];
    for (let seed = 1; seed <= 150; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(deal(seed, 1 + (seed % 3)));
      for (let step = 0; step < 600; step++) {
        const moves = crazyEights.legalMoves(s);
        if (step % 25 === 0 || !moves.length) {
          const listed = new Set(moves.map((m) => JSON.stringify(m)));
          for (const m of everyMove) {
            if ((crazyEights.apply(s, m) !== s) !== listed.has(JSON.stringify(m))) {
              throw new Error(`seed ${seed}, step ${step}: disagree on ${JSON.stringify(m)}`);
            }
          }
        }
        if (!isCrazyEightsState(JSON.parse(JSON.stringify(s)))) {
          throw new Error(`seed ${seed}, step ${step}: rejected`);
        }
        if (!moves.length) break;
        const next = crazyEights.apply(s, moves[Math.floor(random() * moves.length)]!);
        if (next === s || new Set(ids(allCards(next))).size !== 52 || allCards(next).length !== 52) {
          throw new Error(`seed ${seed}, step ${step}: bad state`);
        }
        s = deepFreeze(next);
      }
    }
  }, 30_000);
});

describe('isCrazyEightsState', () => {
  const saved = () => JSON.parse(JSON.stringify(deal(3, 2))) as CrazyEightsState;

  it('accepts a saved game', () => {
    expect(isCrazyEightsState(saved())).toBe(true);
  });

  it.each([undefined, null, 0, 'save', true, [], {}])('rejects %j', (value) => {
    expect(isCrazyEightsState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['no hands', (s) => delete s.hands],
    ['one hand', (s) => s.stock.push(...s.hands.pop(), ...s.hands.pop())],
    ['five hands', (s) => s.hands.push([s.stock.pop()], [s.stock.pop()])],
    ['a hole for a hand', (s) => (s.hands = new Array(3))],
    ['a missing card', (s) => s.stock.pop()],
    ['a duplicated card', (s) => (s.stock[0] = { ...s.stock[1] })],
    ['a null card', (s) => (s.stock[0] = null)],
    ['a wrong id', (s) => (s.stock[0].id = 'x')],
    ['no discard', (s) => s.stock.push(s.discard.pop())],
    ['a bad suit', (s) => (s.suit = 'X')],
    ['a suit that is not the top card', (s) => (s.suit = s.suit === 'S' ? 'H' : 'S')],
    ['a turn off the table', (s) => (s.turn = 3)],
    ['a fractional turn', (s) => (s.turn = 0.5)],
    ['negative passes', (s) => (s.passes = -1)],
    ['too many passes', (s) => (s.passes = 4)],
    ['passes while cards can be drawn', (s) => (s.passes = 1)],
    ['two empty hands', (s) => s.stock.push(...s.hands[0].splice(0), ...s.hands[1].splice(0))],
    ['a seed as text', (s) => (s.seed = '3')],
    ['negative reshuffles', (s) => (s.reshuffles = -1)],
    ['a second refill', (s) => (s.reshuffles = 2)],
  ])('rejects %s', (_, change) => {
    const s = saved();
    change(s);
    expect(isCrazyEightsState(s)).toBe(false);
  });
});
