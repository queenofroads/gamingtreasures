import { describe, expect, it } from 'vitest';
import {
  adjacentMines,
  isMinesweeperState,
  minesLeft,
  minesweeper,
  neighbours,
  SIZES,
  type MinesweeperSize,
  type MinesweeperState,
  type Move,
} from '../../src/games/minesweeper/engine';
import { createRandom } from '../../src/lib/random';

const SIZE_NAMES: MinesweeperSize[] = ['small', 'medium', 'large'];
const deal = (seed = 1, size: MinesweeperSize = 'small') => minesweeper.create(seed, { size });
const reveal = (cell: number): Move => ({ type: 'reveal', cell });
const flag = (cell: number): Move => ({ type: 'flag', cell });
const chord = (cell: number): Move => ({ type: 'chord', cell });
const count = (list: boolean[]) => list.filter(Boolean).length;
const at = (row: number, col: number) => row * 9 + col;

/** A small board with mines where the test wants them and nothing open. */
const rigged = (mineCells: number[]): MinesweeperState => {
  const s = deal();
  const mines = s.mines.map(() => false);
  for (const c of mineCells) mines[c] = true;
  return { ...s, mines };
};
/** Ten mines filling the bottom row and one more above it. */
const bottom = [...Array.from({ length: 9 }, (_, i) => at(8, i)), at(7, 0)];

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const illegal = (s: MinesweeperState, m: Move) => expect(minesweeper.apply(s, m)).toBe(s);

describe('create', () => {
  it.each([
    ['small', 9, 9, 10],
    ['medium', 16, 16, 40],
    ['large', 16, 30, 99],
  ] as const)('makes a %s board', (size, width, height, mines) => {
    const s = deal(1, size);
    expect(SIZES[size]).toEqual({ width, height, mines });
    expect([s.width, s.height]).toEqual([width, height]);
    for (const list of [s.mines, s.open, s.flags]) {
      expect(list).toHaveLength(width * height);
      expect(count(list)).toBe(0);
    }
    expect(minesLeft(s)).toBe(mines);
    expect(minesweeper.result(s)).toBe('playing');
  });

  it.each([undefined, null, {}, { size: 'huge' }, { size: 'toString' }])('is small for %j', (o) => {
    expect(minesweeper.create(1, o).size).toBe('small');
  });
});

describe('neighbours', () => {
  it('stops at the edges', () => {
    const s = deal();
    expect(neighbours(s, 0).sort((a, b) => a - b)).toEqual([1, 9, 10]);
    expect(neighbours(s, at(4, 4))).toHaveLength(8);
    expect(neighbours(s, at(4, 8))).toHaveLength(5);
  });
});

describe('first reveal', () => {
  it.each(SIZE_NAMES)('clears the cell and its neighbours on %s', (size) => {
    for (let seed = 1; seed <= 200; seed++) {
      const start = deal(seed, size);
      const cell = Math.floor(createRandom(seed)() * start.mines.length);
      const s = minesweeper.apply(start, reveal(cell));
      expect(count(s.mines)).toBe(SIZES[size].mines);
      for (const c of [cell, ...neighbours(s, cell)]) {
        expect(s.mines[c]).toBe(false);
        expect(s.open[c]).toBe(true);
      }
      expect(s.moves).toBe(1);
    }
  });

  it('is repeatable for a seed and first cell', () => {
    expect(minesweeper.apply(deal(4), reveal(40))).toEqual(minesweeper.apply(deal(4), reveal(40)));
    expect(minesweeper.apply(deal(4), reveal(40))).not.toEqual(
      minesweeper.apply(deal(5), reveal(40)),
    );
  });
});

describe('reveal', () => {
  it('opens outward from a zero, stopping at numbers', () => {
    const s = minesweeper.apply(rigged([...bottom.slice(1), at(0, 0)]), reveal(at(4, 4)));
    expect(s.open[at(0, 1)]).toBe(true);
    expect(adjacentMines(s, at(0, 1))).toBe(1);
    expect(s.open[at(0, 0)]).toBe(false);
    expect(s.open[at(7, 4)]).toBe(true);
    expect(s.open[at(8, 4)]).toBe(false);
  });

  it('opens one numbered cell only', () => {
    const s = minesweeper.apply(rigged(bottom), reveal(at(7, 4)));
    expect(count(s.open)).toBe(1);
  });

  it('does not open a flagged cell, directly or by spreading', () => {
    const flagged = minesweeper.apply(rigged(bottom), flag(at(0, 0)));
    illegal(flagged, reveal(at(0, 0)));
    expect(minesweeper.apply(flagged, reveal(at(4, 4))).open[at(0, 0)]).toBe(false);
  });

  it('loses on a mine, after which nothing moves', () => {
    const first = minesweeper.apply(rigged(bottom), reveal(at(7, 4)));
    const s = minesweeper.apply(first, reveal(at(8, 4)));
    expect(minesweeper.result(s)).toBe('lost');
    expect(s.exploded).toBe(at(8, 4));
    expect(minesweeper.legalMoves(s)).toEqual([]);
    illegal(s, reveal(0));
    illegal(s, flag(0));
  });

  it('wins when every safe cell is open', () => {
    let s = minesweeper.apply(rigged(bottom), reveal(at(0, 0)));
    for (let c = 0; c < 81; c++) if (!s.mines[c]) s = minesweeper.apply(s, reveal(c));
    expect(minesweeper.result(s)).toBe('won');
    expect(minesweeper.legalMoves(s)).toEqual([]);
  });
});

describe('flag', () => {
  it('toggles on a closed cell and counts down', () => {
    const on = minesweeper.apply(deal(), flag(3));
    expect(on.flags[3]).toBe(true);
    expect(minesLeft(on)).toBe(9);
    expect(minesweeper.apply(on, flag(3)).flags[3]).toBe(false);
  });

  it('is illegal on an open cell', () => {
    const s = minesweeper.apply(rigged(bottom), reveal(at(7, 4)));
    illegal(s, flag(at(7, 4)));
  });
});

describe('chord', () => {
  // at(7, 4) touches the three mines below it.
  const open = () => minesweeper.apply(rigged(bottom), reveal(at(7, 4)));
  const flagged = (cells: number[]) => cells.reduce((s, c) => minesweeper.apply(s, flag(c)), open());

  it('needs as many flags as the number', () => {
    illegal(open(), chord(at(7, 4)));
    illegal(flagged([at(8, 3), at(8, 4)]), chord(at(7, 4)));
  });

  it('opens the other neighbours', () => {
    const s = minesweeper.apply(flagged([at(8, 3), at(8, 4), at(8, 5)]), chord(at(7, 4)));
    expect(s.open[at(7, 3)]).toBe(true);
    expect(s.open[at(6, 4)]).toBe(true);
    expect(minesweeper.result(s)).not.toBe('lost');
  });

  it('loses when a flag is wrong', () => {
    const s = minesweeper.apply(flagged([at(8, 3), at(8, 4), at(6, 4)]), chord(at(7, 4)));
    expect(minesweeper.result(s)).toBe('lost');
    expect(s.exploded).toBe(at(8, 5));
  });

  it('is illegal on a closed cell or with nothing left to open', () => {
    illegal(open(), chord(at(7, 3)));
    const s = minesweeper.apply(flagged([at(8, 3), at(8, 4), at(8, 5)]), chord(at(7, 4)));
    illegal(s, chord(at(7, 4)));
  });
});

describe('bad moves', () => {
  it.each([-1, 81, 0.5, NaN])('ignores cell %s', (cell) => {
    illegal(deal(), reveal(cell));
    illegal(deal(), flag(cell));
    illegal(deal(), chord(cell));
  });

  it('ignores an unknown type', () => {
    illegal(deal(), { type: 'dig', cell: 0 } as unknown as Move);
  });
});

describe('random play', () => {
  const all = (s: MinesweeperState): Move[] =>
    s.mines.flatMap((_, c) => [reveal(c), flag(c), chord(c)]);
  const key = (m: Move) => `${m.type} ${m.cell}`;

  it('keeps legalMoves and apply in agreement and every state valid', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(deal(seed, seed % 30 === 0 ? 'large' : seed % 10 === 0 ? 'medium' : 'small'));
      for (let step = 0; step < 60; step++) {
        const moves = minesweeper.legalMoves(s);
        if (step % 7 === 0) {
          const changing = all(s).filter((m) => minesweeper.apply(s, m) !== s);
          expect(moves.map(key).sort()).toEqual(changing.map(key).sort());
        }
        if (!moves.length) break;
        // Mostly open safe cells, so games last long enough to be interesting.
        const safe = moves.filter((m) => m.type !== 'reveal' || !s.mines[m.cell]);
        const from = safe.length && random() < 0.97 ? safe : moves;
        const next = minesweeper.apply(s, from[Math.floor(random() * from.length)]!);
        expect(next).not.toBe(s);
        s = deepFreeze(next);
        expect(isMinesweeperState(JSON.parse(JSON.stringify(s)))).toBe(true);
      }
    }
  });
});

describe('isMinesweeperState', () => {
  const played = () => minesweeper.apply(rigged(bottom), reveal(at(7, 4)));

  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (v) => {
    expect(isMinesweeperState(v)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown size', (s) => (s.size = 'huge')],
    ['a wrong width', (s) => (s.width = 10)],
    ['a missing seed', (s) => delete s.seed],
    ['a short list', (s) => s.open.pop()],
    ['a hole', (s) => (s.flags = new Array(81))],
    ['a number for a boolean', (s) => (s.mines[0] = 1)],
    ['the wrong number of mines', (s) => (s.mines[0] = true)],
    ['an open flagged cell', (s) => (s.flags[at(7, 4)] = true)],
    ['an open mine without a loss', (s) => (s.open[at(8, 0)] = true)],
    ['a loss on a safe cell', (s) => (s.exploded = at(7, 4))],
    ['a loss out of range', (s) => (s.exploded = 200)],
    ['open cells with no mines', (s) => s.mines.fill(false)],
    ['mines with no open cell', (s) => s.open.fill(false)],
    ['negative moves', (s) => (s.moves = -1)],
  ])('rejects %s', (_, change) => {
    const s = JSON.parse(JSON.stringify(played()));
    change(s);
    expect(isMinesweeperState(s)).toBe(false);
  });
});
