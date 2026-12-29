import { describe, expect, it } from 'vitest';
import { chooseMove } from '../../src/games/four-in-a-row/bot';
import {
  columnName,
  fourInARow,
  isFourInARowState,
  landingCell,
  lastCell,
  takeBack,
  viewFor,
  winningCells,
  type FourMove,
  type FourState,
  type Seat,
} from '../../src/games/four-in-a-row/engine';
import type { BotLevel } from '../../src/games/types';
import { createRandom } from '../../src/lib/random';

const start = (first: Seat = 0) => fourInARow.create(1, { first });
const drop = (s: FourState, column: number) => fourInARow.apply(s, { column });
/** Plays columns given as digits, so '3344' is two discs in column 3, then two in 4. */
const play = (columns: string, first: Seat = 0) =>
  [...columns].reduce((s, c) => {
    const next = drop(s, Number(c));
    if (next === s) throw new Error(`column ${c} refused in ${columns}`);
    return next;
  }, start(first));

/** Fills the board with no four anywhere. */
const FULL = '010101101010232323323232454545545454666666';

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const botGame = (levels: [BotLevel, BotLevel], seed: number, first: Seat) => {
  const random = createRandom(seed);
  let s = start(first);
  while (!fourInARow.outcome(s)) {
    const seat = fourInARow.turn(s);
    const next = fourInARow.apply(s, chooseMove(viewFor(s, seat), levels[seat]!, random));
    if (next === s) throw new Error(`seed ${seed}: illegal bot move after ${s.moves}`);
    s = next;
  }
  return s;
};

describe('start', () => {
  it('is an empty 7 by 6 board', () => {
    expect(start().board).toEqual(Array(42).fill(null));
    expect(fourInARow.legalMoves(start())).toEqual([0, 1, 2, 3, 4, 5, 6].map((column) => ({ column })));
  });

  it('lets the chosen seat begin, seat 0 unless told otherwise', () => {
    expect(fourInARow.turn(start(0))).toBe(0);
    expect(fourInARow.turn(start(1))).toBe(1);
    for (const options of [undefined, null, {}, 1, { first: 2 }, { first: '1' }]) {
      expect(fourInARow.turn(fourInARow.create(1, options))).toBe(0);
    }
  });
});

describe('dropping a disc', () => {
  it('lands on the lowest free row and passes the turn', () => {
    const s = play('33', 1);
    expect(s.board[38]).toBe(1);
    expect(s.board[31]).toBe(0);
    expect(fourInARow.turn(s)).toBe(1);
    expect(lastCell(s)).toBe(31);
    expect(landingCell(s, 3)).toBe(24);
    expect(lastCell(start())).toBeNull();
  });

  it('is refused in a full column', () => {
    const s = play('000000');
    expect(drop(s, 0)).toBe(s);
    expect(landingCell(s, 0)).toBeNull();
    expect(fourInARow.legalMoves(s)).toHaveLength(6);
  });

  it.each([-1, 7, 0.5, NaN, '3', null, undefined])('is refused in column %s', (column) => {
    const s = start();
    expect(fourInARow.apply(s, { column } as FourMove)).toBe(s);
  });
});

describe('winning', () => {
  it.each([
    ['across', '0011223', [35, 36, 37, 38]],
    ['at the right edge', '6655443', [38, 39, 40, 41]],
    ['upward', '0101010', [14, 21, 28, 35]],
    ['diagonally up to the right', '01122323363', [17, 23, 29, 35]],
    ['diagonally up to the left', '65544343303', [17, 25, 33, 41]],
  ])('%s', (_, columns, cells) => {
    const before = play(columns.slice(0, -1));
    expect(fourInARow.outcome(before)).toBeNull();
    expect(winningCells(before)).toEqual([]);
    const s = play(columns);
    expect(fourInARow.outcome(s)).toEqual({ winners: [0] });
    expect(fourInARow.result(s)).toBe('won');
    expect(winningCells(s)).toEqual(cells);
    expect(fourInARow.legalMoves(s)).toEqual([]);
    expect(drop(s, 5)).toBe(s);
  });

  it('is a loss for seat 0 when seat 1 does it', () => {
    const s = play('0011223', 1);
    expect(fourInARow.outcome(s)).toEqual({ winners: [1] });
    expect(fourInARow.result(s)).toBe('lost');
  });

  it('does not run around the edge of the board', () => {
    // Seat 0 holds 5 and 6 on the bottom row and 0 and 1 on the row above.
    const s = play('5061');
    const wrapped = play('0516' + '0' + '2' + '1');
    expect(fourInARow.outcome(s)).toBeNull();
    expect(fourInARow.outcome(wrapped)).toBeNull();
  });

  it('counts every disc of a longer line', () => {
    const s = play('00112244' + '3');
    expect(winningCells(s)).toEqual([35, 36, 37, 38, 39]);
  });
});

describe('a full board', () => {
  it('is a draw', () => {
    const s = play(FULL);
    expect(s.board).not.toContain(null);
    expect(fourInARow.outcome(s)).toEqual({ winners: [] });
    expect(fourInARow.result(s)).toBe('draw');
    expect(fourInARow.legalMoves(s)).toEqual([]);
    expect(isFourInARowState(JSON.parse(JSON.stringify(s)))).toBe(true);
  });
});

describe('helpers', () => {
  it('names columns from 1', () => {
    expect(columnName(0)).toBe('column 1');
    expect(columnName(6)).toBe('column 7');
  });

  it('takes back turns', () => {
    const s = play('0123');
    expect(takeBack(s)).toEqual(play('012'));
    expect(takeBack(s, 2)).toEqual(play('01'));
    expect(takeBack(s, 9)).toEqual(start());
  });
});

describe('random play', () => {
  it('keeps every rule over 1000 games', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(start((seed % 2) as Seat));
      while (!fourInARow.outcome(s)) {
        const moves = fourInARow.legalMoves(s);
        for (let column = -1; column <= 7; column++) {
          const legal = moves.some((m) => m.column === column);
          if ((drop(s, column) !== s) !== legal) throw new Error(`seed ${seed}: disagreement`);
        }
        s = deepFreeze(fourInARow.apply(s, moves[Math.floor(random() * moves.length)]!));
        if (seed <= 50 && !isFourInARowState(JSON.parse(JSON.stringify(s)))) {
          throw new Error(`seed ${seed}: rejected`);
        }
      }
      if (!isFourInARowState(s)) throw new Error(`seed ${seed}: final state rejected`);
    }
  }, 60_000);
});

describe('isFourInARowState', () => {
  const broken = (change: (s: any) => void) => {
    const s = JSON.parse(JSON.stringify(play('3324')));
    change(s);
    return s;
  };

  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (value) => {
    expect(isFourInARowState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown first seat', (s) => (s.first = 2)],
    ['a short board', (s) => s.board.pop()],
    ['a floating disc', (s) => (s.board[0] = 1)],
    ['a missing disc', (s) => (s.board[38] = null)],
    ['a disc of another seat', (s) => (s.board[38] = 1)],
    ['moves that are not a list', (s) => (s.moves = '3324')],
    ['a move as text', (s) => (s.moves[0] = '3')],
    ['a move off the board', (s) => (s.moves[0] = 7)],
    ['a hole among the moves', (s) => (s.moves = new Array(4))],
    ['a missing move', (s) => s.moves.pop()],
    ['moves after the end', (s) => (s.moves = [0, 0, 1, 1, 2, 2, 3, 3])],
  ])('rejects %s', (_, change) => {
    expect(isFourInARowState(broken(change))).toBe(false);
  });
});

describe('bot', { timeout: 60_000 }, () => {
  const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

  it.each(LEVELS)('%s always takes a win on the spot', (level) => {
    for (let seed = 1; seed <= (level === 'hard' ? 3 : 50); seed++) {
      // Seat 0 may win in column 3; seat 1 is threatening in column 6 as well.
      expect(chooseMove(viewFor(play('061626'), 0), level, createRandom(seed)).column).toBe(3);
    }
  });

  it.each(['normal', 'hard'] as const)('%s always blocks a win on the spot', (level) => {
    for (let seed = 1; seed <= (level === 'hard' ? 3 : 50); seed++) {
      expect(chooseMove(viewFor(play('30303'), 1), level, createRandom(seed)).column).toBe(3);
    }
  });

  it('easy sometimes misses a block, but usually sees it', () => {
    let blocked = 0;
    for (let seed = 1; seed <= 200; seed++) {
      if (chooseMove(viewFor(play('30303'), 1), 'easy', createRandom(seed)).column === 3) blocked++;
    }
    expect(blocked).toBeGreaterThan(100);
    expect(blocked).toBeLessThan(195);
  });

  it.each(LEVELS)('%s repeats itself for the same view and seed, and leaves the view alone', (level) => {
    const view = deepFreeze(viewFor(play('332'), 1));
    expect(chooseMove(view, level, createRandom(7))).toEqual(chooseMove(view, level, createRandom(7)));
  });

  it('does not always open the same way', () => {
    const replies = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      replies.add(chooseMove(viewFor(play('30'), 0), 'normal', createRandom(seed)).column);
    }
    expect(replies.size).toBeGreaterThan(1);
  });

  it.each(LEVELS)('%s plays the only move left, and one that loses', (level) => {
    const last = play(FULL.slice(0, -1));
    expect(chooseMove(viewFor(last, fourInARow.turn(last)), level, createRandom(1)).column).toBe(6);
    // Seat 0 has an open three, so every reply loses.
    const lost = play('203' + '0' + '4');
    expect(fourInARow.apply(lost, chooseMove(viewFor(lost, 1), level, createRandom(1)))).not.toBe(lost);
  });

  it('finishes many full games legally', () => {
    for (let seed = 1; seed <= 100; seed++) {
      botGame([LEVELS[seed % 2]!, LEVELS[(seed >> 1) % 2]!], seed, (seed % 2) as Seat);
    }
  });

  it('hard beats easy in all of 6 games', () => {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const hard = (seed % 2) as Seat;
      const levels: [BotLevel, BotLevel] = hard === 0 ? ['hard', 'easy'] : ['easy', 'hard'];
      const s = botGame(levels, seed, (seed % 4 < 2 ? 0 : 1) as Seat);
      if (fourInARow.outcome(s)!.winners[0] === hard) wins++;
    }
    expect(wins).toBe(6);
  }, 120_000);
});
