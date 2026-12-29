import { describe, expect, it } from 'vitest';
import {
  canAutoFinish,
  foundationMove,
  isSolitaireState,
  solitaire,
  type Move,
  type Pile,
  type PlayingCard,
  type SolitaireState,
} from '../../src/games/solitaire/engine';
import type { Suit } from '../../src/games/cards';
import { createRandom } from '../../src/lib/random';

const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

const card = (id: string, up = true): PlayingCard => ({
  id,
  suit: id[0] as Suit,
  rank: Number(id.slice(1)),
  up,
});
const down = (id: string) => card(id, false);
const run = (suit: Suit, length: number) => Array.from({ length }, (_, i) => card(`${suit}${i + 1}`));

/** A board holding only the cards a test cares about. */
const board = (parts: Partial<SolitaireState> = {}): SolitaireState => {
  const state: SolitaireState = {
    drawCount: 1,
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    moves: 0,
    ...parts,
  };
  const pad = (piles: PlayingCard[][], length: number) =>
    Array.from({ length }, (_, i) => piles[i] ?? []);
  return { ...state, foundations: pad(state.foundations, 4), tableau: pad(state.tableau, 7) };
};

const waste: Pile = { kind: 'waste' };
const tableau = (index: number): Pile => ({ kind: 'tableau', index });
const foundation = (index: number): Pile => ({ kind: 'foundation', index });
const move = (from: Pile, to: Pile, count = 1): Move => ({ type: 'move', from, count, to });
const draw: Move = { type: 'draw' };
const recycle: Move = { type: 'recycle' };

const allCards = (s: SolitaireState) => [s.stock, s.waste, ...s.foundations, ...s.tableau].flat();
const ids = (cards: PlayingCard[]) => cards.map((c) => c.id);
const deal = (seed = 1, drawCount: 1 | 3 = 1) => solitaire.create(seed, { drawCount });

const illegal = (s: SolitaireState, m: Move) => expect(solitaire.apply(s, m)).toBe(s);

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('deal', () => {
  it('lays out columns of 1 to 7 cards with only the last one up', () => {
    const { tableau } = deal();
    expect(tableau.map((c) => c.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const column of tableau) {
      expect(column.map((c) => c.up)).toEqual(column.map((_, i) => i === column.length - 1));
    }
  });

  it('puts 24 face-down cards in the stock and nothing elsewhere', () => {
    const s = deal();
    expect(s.stock).toHaveLength(24);
    expect(s.stock.every((c) => !c.up)).toBe(true);
    expect(s.waste).toEqual([]);
    expect(s.foundations).toEqual([[], [], [], []]);
    expect(s.moves).toBe(0);
  });

  it('uses all 52 cards once, each id matching its suit and rank', () => {
    const cards = allCards(deal());
    expect(cards).toHaveLength(52);
    expect(new Set(ids(cards)).size).toBe(52);
    for (const c of cards) {
      expect(c.id).toBe(`${c.suit}${c.rank}`);
      expect(SUITS).toContain(c.suit);
      expect(c.rank).toBeGreaterThanOrEqual(1);
      expect(c.rank).toBeLessThanOrEqual(13);
    }
  });

  it('is repeatable for a seed and different for another', () => {
    expect(deal(5)).toEqual(deal(5));
    expect(deal(5)).not.toEqual(deal(6));
  });

  it('takes the draw count from the options', () => {
    expect(deal(1, 3).drawCount).toBe(3);
    expect(deal(1, 1).drawCount).toBe(1);
  });

  it.each([undefined, null, 3, 'three', {}, { drawCount: 2 }, { drawCount: '3' }])(
    'draws 1 when the options are %j',
    (options) => {
      expect(solitaire.create(1, options).drawCount).toBe(1);
    },
  );
});

describe('draw', () => {
  const stock = ['S1', 'S2', 'S3', 'S4', 'S5'].map(down);

  it('turns one card onto the waste', () => {
    const next = solitaire.apply(board({ stock }), draw);
    expect(ids(next.stock)).toEqual(['S1', 'S2', 'S3', 'S4']);
    expect(next.waste).toEqual([card('S5')]);
    expect(next.moves).toBe(1);
  });

  it('turns three cards, the third drawn on top', () => {
    const next = solitaire.apply(board({ stock, drawCount: 3 }), draw);
    expect(ids(next.stock)).toEqual(['S1', 'S2']);
    expect(ids(next.waste)).toEqual(['S5', 'S4', 'S3']);
    expect(next.waste.every((c) => c.up)).toBe(true);
    expect(next.moves).toBe(1);
  });

  it('turns what is left when fewer than three remain', () => {
    const once = solitaire.apply(board({ stock, drawCount: 3 }), draw);
    const twice = solitaire.apply(once, draw);
    expect(twice.stock).toEqual([]);
    expect(ids(twice.waste)).toEqual(['S5', 'S4', 'S3', 'S2', 'S1']);
    expect(twice.moves).toBe(2);
  });

  it('is illegal with an empty stock', () => {
    illegal(board({ waste: [card('S1')] }), draw);
  });
});

describe('recycle', () => {
  it.each([1, 3] as const)('gives back the original stock order when drawing %i', (drawCount) => {
    const start = deal(9, drawCount);
    let s = start;
    while (s.stock.length) s = solitaire.apply(s, draw);
    const next = solitaire.apply(s, recycle);
    expect(next.stock).toEqual(start.stock);
    expect(next.waste).toEqual([]);
    expect(next.moves).toBe(s.moves + 1);
  });

  it('can be repeated without limit', () => {
    let s = board({ stock: [down('S1'), down('S2')] });
    for (let i = 0; i < 10; i++) {
      s = solitaire.apply(solitaire.apply(solitaire.apply(s, draw), draw), recycle);
    }
    expect(s.stock).toEqual([down('S1'), down('S2')]);
    expect(s.moves).toBe(30);
  });

  it('is illegal while the stock has cards', () => {
    illegal(board({ stock: [down('S1')], waste: [card('S2')] }), recycle);
  });

  it('is illegal when stock and waste are both empty', () => {
    illegal(board(), recycle);
  });
});

describe('tableau', () => {
  it('accepts the next lower rank of the other colour', () => {
    const s = board({ waste: [card('H6')], tableau: [[card('S7')]] });
    const next = solitaire.apply(s, move(waste, tableau(0)));
    expect(ids(next.tableau[0]!)).toEqual(['S7', 'H6']);
    expect(next.waste).toEqual([]);
    expect(next.moves).toBe(1);
  });

  it.each([
    ['the same colour', 'C6'],
    ['the same rank', 'H7'],
    ['a higher rank', 'H8'],
    ['a gap in rank', 'H5'],
  ])('rejects %s', (_, id) => {
    illegal(board({ waste: [card(id)], tableau: [[card('S7')]] }), move(waste, tableau(0)));
  });

  it('takes only a king on an empty column', () => {
    illegal(board({ waste: [card('H12')] }), move(waste, tableau(3)));
    const next = solitaire.apply(board({ waste: [card('H13')] }), move(waste, tableau(3)));
    expect(ids(next.tableau[3]!)).toEqual(['H13']);
  });

  it('moves a run of face-up cards together', () => {
    const s = board({ tableau: [[card('S7'), card('H6'), card('C5')], [card('D8')]] });
    const next = solitaire.apply(s, move(tableau(0), tableau(1), 3));
    expect(next.tableau[0]).toEqual([]);
    expect(ids(next.tableau[1]!)).toEqual(['D8', 'S7', 'H6', 'C5']);
    expect(next.moves).toBe(1);
  });

  it('will not move a face-down card', () => {
    const s = board({ tableau: [[down('S7'), card('H6')], [card('D8')]] });
    illegal(s, move(tableau(0), tableau(1), 2));
  });

  it('will not move face-up cards that are out of sequence', () => {
    const s = board({ tableau: [[card('S7'), card('C2')], [card('D8')]] });
    illegal(s, move(tableau(0), tableau(1), 2));
  });

  it('turns up the face-down card uncovered by a move, in the same move', () => {
    const s = board({ tableau: [[down('D2'), down('S9'), card('H6')], [card('S7')]] });
    const next = solitaire.apply(s, move(tableau(0), tableau(1)));
    expect(next.tableau[0]).toEqual([down('D2'), card('S9')]);
    expect(next.moves).toBe(1);
    expect(s.tableau[0]).toEqual([down('D2'), down('S9'), card('H6')]);
  });
});

describe('foundation', () => {
  it.each([0, 1, 2, 3])('lets any ace start empty foundation %i', (index) => {
    const next = solitaire.apply(board({ waste: [card('D1')] }), move(waste, foundation(index)));
    expect(ids(next.foundations[index]!)).toEqual(['D1']);
    expect(next.moves).toBe(1);
  });

  it('only starts with an ace', () => {
    illegal(board({ waste: [card('D2')] }), move(waste, foundation(0)));
  });

  it('builds upward in one suit', () => {
    const s = board({ foundations: [run('H', 2)], tableau: [[down('S9'), card('H3')]] });
    const next = solitaire.apply(s, move(tableau(0), foundation(0)));
    expect(ids(next.foundations[0]!)).toEqual(['H1', 'H2', 'H3']);
    expect(next.tableau[0]).toEqual([card('S9')]);
  });

  it.each(['D3', 'H4', 'H2'])('rejects %s on hearts up to two', (id) => {
    illegal(board({ foundations: [run('H', 2)], waste: [card(id)] }), move(waste, foundation(0)));
  });

  it('takes one card at a time', () => {
    const s = board({ tableau: [[card('S2'), card('H1')]] });
    illegal(s, move(tableau(0), foundation(0), 2));
  });

  it('gives a card back to the tableau', () => {
    const s = board({ foundations: [run('H', 3)], tableau: [[card('S4')]] });
    const next = solitaire.apply(s, move(foundation(0), tableau(0)));
    expect(ids(next.foundations[0]!)).toEqual(['H1', 'H2']);
    expect(ids(next.tableau[0]!)).toEqual(['S4', 'H3']);
    expect(next.moves).toBe(1);
  });

  it('does not shuffle cards between foundations', () => {
    illegal(board({ foundations: [run('H', 1)] }), move(foundation(0), foundation(1)));
  });
});

describe('illegal moves return the identical state', () => {
  const s = board({
    stock: [down('S9')],
    waste: [card('H6')],
    foundations: [run('C', 1)],
    tableau: [[card('S7')], [card('D13')]],
  });

  it.each<[string, Move]>([
    ['count 0', move(tableau(0), tableau(2), 0)],
    ['a negative count', move(tableau(0), tableau(2), -1)],
    ['a fractional count', move(tableau(1), tableau(2), 0.5)],
    ['too large a count', move(tableau(1), tableau(2), 2)],
    ['two cards from the waste', move(waste, tableau(0), 2)],
    ['two cards from a foundation', move(foundation(0), tableau(0), 2)],
    ['a column that does not exist', move(tableau(7), tableau(0))],
    ['a negative column', move(tableau(-1), tableau(0))],
    ['a fractional column', move(tableau(0.5), tableau(0))],
    ['a target column that does not exist', move(waste, tableau(7))],
    ['a foundation that does not exist', move(foundation(4), tableau(0))],
    ['a target foundation that does not exist', move(waste, foundation(4))],
    ['the waste as a target', move(tableau(0), waste)],
    ['the same column', move(tableau(1), tableau(1))],
    ['an empty source', move(tableau(6), tableau(2))],
  ])('for %s', (_, m) => {
    illegal(s, m);
  });
});

describe('legalMoves', () => {
  it('lists exactly the moves that change the state', () => {
    const s = board({
      stock: [down('S9')],
      waste: [card('H6')],
      tableau: [[card('S7')]],
    });
    expect(solitaire.legalMoves(s)).toEqual([draw, move(waste, tableau(0))]);
  });

  it('offers recycling once the stock is empty', () => {
    expect(solitaire.legalMoves(board({ waste: [card('H6')] }))).toEqual([recycle]);
  });
});

describe('foundationMove', () => {
  it('returns the first foundation that takes the card', () => {
    const s = board({ foundations: [run('S', 1), [], run('H', 1)], waste: [card('H2')] });
    expect(foundationMove(s, waste)).toEqual(move(waste, foundation(2)));
    const ace = board({ foundations: [run('S', 1)], tableau: [[card('D1')]] });
    expect(foundationMove(ace, tableau(0))).toEqual(move(tableau(0), foundation(1)));
  });

  it('returns null when no foundation takes it', () => {
    expect(foundationMove(board({ waste: [card('H2')] }), waste)).toBeNull();
    expect(foundationMove(board(), waste)).toBeNull();
    expect(foundationMove(board({ foundations: [run('H', 1)] }), foundation(0))).toBeNull();
  });
});

describe('canAutoFinish', () => {
  it('is true once stock and waste are empty and every card is up', () => {
    expect(canAutoFinish(board({ tableau: [[card('S2'), card('H1')]] }))).toBe(true);
  });

  it.each<[string, Partial<SolitaireState>]>([
    ['the stock has cards', { stock: [down('S1')] }],
    ['the waste has cards', { waste: [card('S1')] }],
    ['a card is face down', { tableau: [[down('S2'), card('H1')]] }],
  ])('is false while %s', (_, parts) => {
    expect(canAutoFinish(board(parts))).toBe(false);
  });
});

describe('result', () => {
  it('is won with all 52 cards on the foundations', () => {
    const s = board({ foundations: SUITS.map((suit) => run(suit, 13)) });
    expect(solitaire.result(s)).toBe('won');
  });

  it('is playing until then', () => {
    const s = board({
      foundations: [run('S', 13), run('H', 13), run('D', 13), run('C', 12)],
      tableau: [[card('C13')]],
    });
    expect(solitaire.result(s)).toBe('playing');
    expect(solitaire.result(solitaire.apply(s, move(tableau(0), foundation(3))))).toBe('won');
    expect(solitaire.result(deal())).toBe('playing');
  });
});

/** Every move that could be written down for a board, sensible or not. */
const everyMove = (s: SolitaireState): Move[] => {
  const piles = [waste, ...[0, 1, 2, 3].map(foundation), ...[0, 1, 2, 3, 4, 5, 6].map(tableau)];
  const size = (p: Pile) =>
    (p.kind === 'waste' ? s.waste : (p.kind === 'foundation' ? s.foundations : s.tableau)[p.index]!).length;
  return [
    draw,
    recycle,
    ...piles.flatMap((from) =>
      Array.from({ length: size(from) + 1 }, (_, i) => i + 1).flatMap((count) =>
        piles.map((to) => move(from, to, count)),
      ),
    ),
  ];
};
/** Seeds checked move by move, half drawing one and half drawing three. */
const CLOSELY = 20;

describe('random play', () => {
  it(
    'never loses or duplicates a card and never changes its input, seeds 1 to 1000',
    () => {
      for (let seed = 1; seed <= 1000; seed++) {
        const random = createRandom(seed);
        // Frozen states make any mutation by the engine throw.
        let s = deepFreeze(deal(seed, seed % 2 ? 1 : 3));
        for (let step = 0; step < 300; step++) {
          const moves = solitaire.legalMoves(s);
          if (seed <= CLOSELY) {
            if (!isSolitaireState(s)) throw new Error(`seed ${seed}, step ${step}: state rejected`);
            const state = s;
            const works = everyMove(s).filter((m) => solitaire.apply(state, m) !== state);
            expect(new Set(moves.map((m) => JSON.stringify(m)))).toEqual(
              new Set(works.map((m) => JSON.stringify(m))),
            );
            expect(moves).toHaveLength(works.length);
          }
          if (!moves.length) break;
          const next = solitaire.apply(s, moves[Math.floor(random() * moves.length)]!);
          const unique = new Set(ids(allCards(next))).size;
          if (next === s || next.moves !== s.moves + 1 || unique !== 52) {
            throw new Error(`seed ${seed}, step ${step}: bad state`);
          }
          s = deepFreeze(next);
        }
        if (!isSolitaireState(s)) throw new Error(`seed ${seed}: final state rejected`);
      }
    },
    120_000,
  );
});

describe('isSolitaireState', () => {
  const saved = (seed = 3) => JSON.parse(JSON.stringify(deal(seed))) as SolitaireState;
  const broken = (change: (s: any) => void) => {
    const s = saved();
    change(s);
    return s;
  };

  it('accepts a saved game', () => {
    expect(isSolitaireState(saved())).toBe(true);
    expect(isSolitaireState(solitaire.apply(deal(3, 3), draw))).toBe(true);
    expect(isSolitaireState(board({ foundations: SUITS.map((suit) => run(suit, 13)) }))).toBe(true);
  });

  it.each([undefined, null, 0, 'save', true, [], {}])('rejects %j', (value) => {
    expect(isSolitaireState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['a missing stock', (s) => delete s.stock],
    ['a waste that is not a list', (s) => (s.waste = {})],
    ['6 columns', (s) => s.stock.push(...s.tableau.pop().map((c: any) => ({ ...c, up: false })))],
    ['8 columns', (s) => s.tableau.push([])],
    ['3 foundations', (s) => s.foundations.pop()],
    ['5 foundations', (s) => s.foundations.push([])],
    ['a column that is not a list', (s) => (s.tableau[0] = null)],
    ['a hole among the foundations', (s) => (s.foundations = new Array(4))],
    ['a missing card', (s) => s.stock.pop()],
    ['an extra card', (s) => s.stock.push({ ...s.stock[0] })],
    ['a duplicated card', (s) => (s.stock[1] = { ...s.stock[0] })],
    ['a card that is null', (s) => (s.stock[0] = null)],
    ['an unknown suit', (s) => Object.assign(s.stock[0], { suit: 'X', id: `X${s.stock[0].rank}` })],
    ['a rank of 14', (s) => Object.assign(s.stock[0], { rank: 14, id: `${s.stock[0].suit}14` })],
    ['a rank as text', (s) => (s.stock[0].rank = String(s.stock[0].rank))],
    ['an id that disagrees with its rank', (s) => (s.stock[0].rank = (s.stock[0].rank % 13) + 1)],
    ['an id that disagrees with its suit', (s) => (s.stock[0].suit = s.stock[0].suit === 'S' ? 'H' : 'S')],
    ['a card without up', (s) => delete s.stock[0].up],
    ['a draw count of 2', (s) => (s.drawCount = 2)],
    ['negative moves', (s) => (s.moves = -1)],
    ['fractional moves', (s) => (s.moves = 1.5)],
    ['moves too large to count on from', (s) => (s.moves = 2 ** 53)],
    ['moves as text', (s) => (s.moves = '0')],
    ['a face-up stock card', (s) => (s.stock[0].up = true)],
    ['a face-down waste card', (s) => s.waste.push(s.stock.pop())],
    ['a face-down card above a face-up one', (s) => (s.tableau[6][2].up = true)],
    ['a column ending face down', (s) => (s.tableau[6][6].up = false)],
  ])('rejects %s', (_, change) => {
    expect(isSolitaireState(broken(change))).toBe(false);
  });

  it.each<[string, PlayingCard[]]>([
    ['not starting at the ace', ['S2', 'S3'].map((id) => card(id))],
    ['skipping a rank', ['S1', 'S3'].map((id) => card(id))],
    ['mixing suits', ['S1', 'H2'].map((id) => card(id))],
    ['with a face-down card', [down('S1')]],
  ])('rejects a foundation %s', (_, pile) => {
    const used = new Set(ids(pile));
    const rest = allCards(deal()).filter((c) => !used.has(c.id));
    const s = board({ stock: rest.map((c) => ({ ...c, up: false })), foundations: [pile] });
    expect(isSolitaireState(s)).toBe(false);
  });
});
