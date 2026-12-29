import { describe, expect, it } from 'vitest';
import {
  canAutoFinish,
  foundationMove,
  freecell,
  hasLegalMove,
  isFreeCellState,
  maxRun,
  type FreeCellState,
  type Move,
  type Pile,
} from '../../src/games/freecell/engine';
import { SUITS, type DeckCard, type Suit } from '../../src/games/cards';
import { createRandom } from '../../src/lib/random';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const cards = (...ids: string[]) => ids.map(card);
const run = (suit: Suit, length: number) => Array.from({ length }, (_, i) => card(`${suit}${i + 1}`));

/** A board holding only the cards a test cares about. */
const board = (
  parts: {
    cells?: (DeckCard | null)[];
    foundations?: DeckCard[][];
    tableau?: DeckCard[][];
  } = {},
): FreeCellState => ({
  cells: Array.from({ length: 4 }, (_, i) => parts.cells?.[i] ?? null),
  foundations: Array.from({ length: 4 }, (_, i) => parts.foundations?.[i] ?? []),
  tableau: Array.from({ length: 8 }, (_, i) => parts.tableau?.[i] ?? []),
  moves: 0,
});

const cell = (index: number): Pile => ({ kind: 'cell', index });
const tableau = (index: number): Pile => ({ kind: 'tableau', index });
const foundation = (index: number): Pile => ({ kind: 'foundation', index });
const move = (from: Pile, to: Pile, count = 1): Move => ({ type: 'move', from, count, to });

const allCards = (s: FreeCellState): DeckCard[] => [
  ...s.cells.filter((c): c is DeckCard => c !== null),
  ...s.foundations.flat(),
  ...s.tableau.flat(),
];
const ids = (list: DeckCard[]) => list.map((c) => c.id);
const deal = (seed = 1) => freecell.create(seed, undefined);
const illegal = (s: FreeCellState, m: Move) => expect(freecell.apply(s, m)).toBe(s);
const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

/** Kings filling the columns not named, so that no column is empty by accident. */
const KINGS = ['S13', 'H13', 'D13', 'C13'];

describe('deal', () => {
  it('deals 52 cards into columns of 7, 7, 7, 7, 6, 6, 6, 6', () => {
    const s = deal();
    expect(s.tableau.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(s.cells).toEqual([null, null, null, null]);
    expect(s.foundations).toEqual([[], [], [], []]);
    expect(s.moves).toBe(0);
    expect(new Set(ids(allCards(s))).size).toBe(52);
  });

  it('is repeatable for a seed and different for another', () => {
    expect(deal(5)).toEqual(deal(5));
    expect(deal(5)).not.toEqual(deal(6));
  });
});

describe('single cards', () => {
  it('stacks on the next higher rank of the other colour', () => {
    const s = board({ tableau: [cards('H6'), cards('S7')] });
    const next = freecell.apply(s, move(tableau(0), tableau(1)));
    expect(ids(next.tableau[1]!)).toEqual(['S7', 'H6']);
    expect(next.tableau[0]).toEqual([]);
    expect(next.moves).toBe(1);
  });

  it.each(['C6', 'H7', 'H5', 'H8'])('will not put %s on the seven of spades', (id) => {
    illegal(board({ tableau: [cards(id), cards('S7')] }), move(tableau(0), tableau(1)));
  });

  it('lets any card onto an empty column', () => {
    const next = freecell.apply(board({ cells: [card('H2')] }), move(cell(0), tableau(3)));
    expect(ids(next.tableau[3]!)).toEqual(['H2']);
    expect(next.cells[0]).toBeNull();
  });

  it('parks one card in an empty cell and takes it back', () => {
    const s = board({ tableau: [cards('S9', 'H2'), cards('S3')] });
    const parked = freecell.apply(s, move(tableau(0), cell(2)));
    expect(parked.cells).toEqual([null, null, card('H2'), null]);
    expect(ids(parked.tableau[0]!)).toEqual(['S9']);
    const back = freecell.apply(parked, move(cell(2), tableau(1)));
    expect(ids(back.tableau[1]!)).toEqual(['S3', 'H2']);
    expect(back.moves).toBe(2);
  });

  it('will not use a full cell, move between cells or park two cards', () => {
    const s = board({ cells: [card('D9')], tableau: [cards('S3', 'H2')] });
    illegal(s, move(tableau(0), cell(0)));
    illegal(s, move(cell(0), cell(1)));
    illegal(s, move(tableau(0), cell(1), 2));
  });
});

describe('foundations', () => {
  it('start with an ace and build up in suit', () => {
    const s = board({ cells: [card('H1')], tableau: [cards('H2')] });
    const one = freecell.apply(s, move(cell(0), foundation(2)));
    const two = freecell.apply(one, move(tableau(0), foundation(2)));
    expect(ids(two.foundations[2]!)).toEqual(['H1', 'H2']);
    illegal(board({ cells: [card('H2')] }), move(cell(0), foundation(0)));
    illegal(board({ foundations: [run('H', 2)], cells: [card('D3')] }), move(cell(0), foundation(0)));
  });

  it('never give a card back', () => {
    const s = board({ foundations: [run('H', 3)], tableau: [cards('S4')] });
    illegal(s, move(foundation(0), tableau(0)));
    illegal(s, move(foundation(0), tableau(1)));
    illegal(s, move(foundation(0), cell(0)));
    illegal(s, move(foundation(0), foundation(1)));
    expect(freecell.legalMoves(s).some((m) => m.from.kind === 'foundation')).toBe(false);
  });
});

describe('moving runs', () => {
  const sequence = ['S12', 'H11', 'C10', 'D9', 'S8', 'H7', 'C6', 'D5', 'S4', 'H3', 'C2', 'D1'];
  /** `length` cards on column 0, `free` empty cells and `empty` empty columns beside the target. */
  const setup = (length: number, free: number, empty: number, onto: 'card' | 'empty') => {
    const source = sequence.slice(-length);
    const rank = Number(source[0]!.slice(1));
    const red = source[0]![0] === 'H' || source[0]![0] === 'D';
    const target = onto === 'card' ? [`${red ? 'C' : 'D'}${rank + 1}`] : [];
    const used = new Set([...source, ...target]);
    const filler = SUITS.flatMap((s) => Array.from({ length: 13 }, (_, i) => `${s}${13 - i}`)).filter(
      (id) => !used.has(id),
    );
    const columns = [cards(...source), cards(...target)];
    const extraEmpty = empty;
    while (columns.length < 8 - extraEmpty) columns.push([card(filler.shift()!)]);
    const cells = Array.from({ length: 4 }, (_, i) => (i < free ? null : card(filler.shift()!)));
    return board({ cells, tableau: columns });
  };

  it.each([
    [0, 0, 1],
    [1, 0, 2],
    [4, 0, 5],
    [0, 1, 2],
    [2, 1, 6],
    [1, 2, 8],
  ])('with %i free cells and %i empty columns carries %i cards onto a card', (free, empty, most) => {
    const fits = setup(most, free, empty, 'card');
    expect(maxRun(fits, 1)).toBe(most);
    const next = freecell.apply(fits, move(tableau(0), tableau(1), most));
    expect(next.tableau[1]).toHaveLength(most + 1);
    illegal(setup(most + 1, free, empty, 'card'), move(tableau(0), tableau(1), most + 1));
  });

  it('does not count an empty target column', () => {
    // Two free cells and only the target empty: 3 cards, not 6.
    const fits = setup(3, 2, 0, 'empty');
    expect(maxRun(fits, 1)).toBe(3);
    expect(freecell.apply(fits, move(tableau(0), tableau(1), 3))).not.toBe(fits);
    illegal(setup(4, 2, 0, 'empty'), move(tableau(0), tableau(1), 4));
    // One more empty column doubles it.
    const two = setup(6, 2, 1, 'empty');
    expect(freecell.apply(two, move(tableau(0), tableau(1), 6))).not.toBe(two);
    illegal(setup(7, 2, 1, 'empty'), move(tableau(0), tableau(1), 7));
  });

  it('will not carry cards out of sequence', () => {
    illegal(board({ tableau: [cards('S7', 'C2'), cards('D8')] }), move(tableau(0), tableau(1), 2));
  });
});

describe('illegal moves return the identical state', () => {
  const s = board({ cells: [card('H6')], tableau: [cards('S7'), cards('D13')] });
  it.each<[string, Move]>([
    ['count 0', move(tableau(0), tableau(2), 0)],
    ['a negative count', move(tableau(0), tableau(2), -1)],
    ['a fractional count', move(tableau(0), tableau(2), 0.5)],
    ['too large a count', move(tableau(0), tableau(2), 2)],
    ['two cards from a cell', move(cell(0), tableau(0), 2)],
    ['an empty cell', move(cell(1), tableau(2))],
    ['an empty column', move(tableau(6), tableau(2))],
    ['the same column', move(tableau(0), tableau(0))],
    ['a column that does not exist', move(tableau(8), tableau(2))],
    ['a cell that does not exist', move(tableau(0), cell(4))],
    ['a foundation that does not exist', move(tableau(0), foundation(4))],
    ['an unknown pile', move({ kind: 'waste' } as unknown as Pile, tableau(2))],
    ['an unknown move', { type: 'draw' } as unknown as Move],
  ])('for %s', (_, m) => {
    illegal(s, m);
  });
});

describe('foundationMove', () => {
  it('returns the first foundation that takes a cell or column top card', () => {
    const s = board({ foundations: [run('S', 1), [], run('H', 1)], cells: [card('H2')] });
    expect(foundationMove(s, cell(0))).toEqual(move(cell(0), foundation(2)));
    const ace = board({ foundations: [run('S', 1)], tableau: [cards('D1')] });
    expect(foundationMove(ace, tableau(0))).toEqual(move(tableau(0), foundation(1)));
  });

  it('returns null when nothing takes it', () => {
    expect(foundationMove(board({ cells: [card('H2')] }), cell(0))).toBeNull();
    expect(foundationMove(board(), tableau(0))).toBeNull();
    expect(foundationMove(board({ foundations: [run('H', 1)] }), foundation(0))).toBeNull();
  });
});

describe('canAutoFinish', () => {
  it('is true when no card is buried under a higher one', () => {
    const s = board({ cells: [card('H3')], tableau: [cards('S5', 'H4', 'C2'), cards('D9', 'S9')] });
    expect(canAutoFinish(s)).toBe(true);
    expect(canAutoFinish(board())).toBe(true);
  });

  it('is false while a lower card is under a higher one', () => {
    expect(canAutoFinish(board({ tableau: [cards('S2', 'H4')] }))).toBe(false);
  });

  it('then finishes by foundation moves alone', () => {
    // Every suit in order, spread over columns so that equal ranks sit on one another.
    const columns = [
      SUITS.slice(0, 2),
      SUITS.slice(2),
    ].map((pair) =>
      Array.from({ length: 13 }, (_, i) => pair.map((suit) => card(`${suit}${13 - i}`))).flat(),
    );
    let s = board({ tableau: columns });
    expect(canAutoFinish(s)).toBe(true);
    for (let i = 0; i < 52; i++) {
      const next = s.tableau.map((_, c) => foundationMove(s, tableau(c))).find((m) => m !== null);
      s = freecell.apply(s, next!);
    }
    expect(freecell.result(s)).toBe('won');
  });
});

describe('result and hasLegalMove', () => {
  it('is won with all cards on the foundations, and then nothing is left to do', () => {
    const s = board({ foundations: SUITS.map((suit) => run(suit, 13)) });
    expect(freecell.result(s)).toBe('won');
    expect(hasLegalMove(s)).toBe(false);
  });

  it('stays playing but reports no move when stuck', () => {
    const s = board({
      cells: cards(...KINGS),
      tableau: ['S11', 'S9', 'S7', 'S5', 'C11', 'C9', 'C7', 'C5'].map((id) => cards(id)),
    });
    expect(freecell.legalMoves(s)).toEqual([]);
    expect(hasLegalMove(s)).toBe(false);
    expect(freecell.result(s)).toBe('playing');
    expect(hasLegalMove(deal())).toBe(true);
  });
});

describe('random play', () => {
  const piles: Pile[] = [
    ...[0, 1, 2, 3].map(cell),
    ...[0, 1, 2, 3].map(foundation),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(tableau),
  ];

  it('keeps all 52 cards, never mutates, and legalMoves agrees with apply', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(deal(seed));
      for (let step = 0; step < 200; step++) {
        const moves = freecell.legalMoves(s);
        if (step % 50 === 0) {
          const listed = new Set(moves.map((m) => JSON.stringify(m)));
          for (const from of piles) {
            for (const to of piles) {
              for (let count = 1; count <= 13; count++) {
                const m = move(from, to, count);
                if ((freecell.apply(s, m) !== s) !== listed.has(JSON.stringify(m))) {
                  throw new Error(`seed ${seed}: disagree on ${JSON.stringify(m)}`);
                }
              }
            }
          }
        }
        if (!moves.length) break;
        const next = freecell.apply(s, moves[Math.floor(random() * moves.length)]!);
        if (next === s || next.moves !== s.moves + 1 || new Set(ids(allCards(next))).size !== 52) {
          throw new Error(`seed ${seed}, step ${step}: bad state`);
        }
        s = deepFreeze(next);
        if (!isFreeCellState(JSON.parse(JSON.stringify(s)))) {
          throw new Error(`seed ${seed}, step ${step}: rejected`);
        }
      }
    }
  }, 30_000);
});

describe('isFreeCellState', () => {
  const saved = () => JSON.parse(JSON.stringify(deal(3))) as FreeCellState;

  it('accepts a saved and a finished game', () => {
    expect(isFreeCellState(saved())).toBe(true);
    expect(isFreeCellState(board({ foundations: SUITS.map((suit) => run(suit, 13)) }))).toBe(true);
  });

  it.each([undefined, null, 0, 'save', true, [], {}])('rejects %j', (value) => {
    expect(isFreeCellState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['no cells', (s) => delete s.cells],
    ['5 cells', (s) => s.cells.push(null)],
    ['a hole in the cells', (s) => (s.cells = new Array(4))],
    ['3 foundations', (s) => s.foundations.pop()],
    ['9 columns', (s) => s.tableau.push([])],
    ['a column that is not a list', (s) => (s.tableau[0] = null)],
    ['a missing card', (s) => s.tableau[0].pop()],
    ['a duplicated card', (s) => (s.tableau[0][0] = { ...s.tableau[0][1] })],
    ['a null card', (s) => (s.tableau[0][0] = null)],
    ['a rank of 14', (s) => Object.assign(s.tableau[0][0], { rank: 14, id: 'S14' })],
    ['a wrong id', (s) => (s.tableau[0][0].id = 'x')],
    ['negative moves', (s) => (s.moves = -1)],
    ['moves as text', (s) => (s.moves = '1')],
    ['a foundation not starting at the ace', (s) => s.foundations[0].push(s.tableau[0].pop())],
  ])('rejects %s', (_, change) => {
    const s = saved();
    // Seed 3 must not put an ace at the end of the first column, or the last case proves nothing.
    expect(s.tableau[0]!.at(-1)!.rank).not.toBe(1);
    change(s);
    expect(isFreeCellState(s)).toBe(false);
  });
});

// The numbers the page gives under "How many cards can move together".
describe('the run the page promises', () => {
  const full = (free: number, emptyColumns = 0) =>
    board({
      cells: cards('D11', 'D12', 'D13', 'H13').slice(0, 4 - free),
      tableau: [['S13'], ['S12'], ['S11'], ['S10'], ['S9'], ['S8'], ['S7'], ['S6']]
        .slice(0, 8 - emptyColumns)
        .map((ids) => cards(...ids)),
    });

  it('is five with four cells empty and three with two', () => {
    expect(maxRun(full(4), 0)).toBe(5);
    expect(maxRun(full(2), 0)).toBe(3);
  });

  it('doubles with an empty column, unless the cards are going there', () => {
    expect(maxRun(full(4, 1), 0)).toBe(10);
    expect(maxRun(full(2, 1), 0)).toBe(6);
    expect(maxRun(full(4, 1), 7)).toBe(5);
    expect(maxRun(full(2, 1), 7)).toBe(3);
  });
});
