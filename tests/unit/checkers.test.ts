import { describe, expect, it } from 'vitest';
import { chooseMove } from '../../src/games/checkers/bot';
import {
  captured,
  checkers,
  endReason,
  isCheckersState,
  movesFrom,
  squareName,
  takeBack,
  viewFor,
  type CheckersMove,
  type CheckersState,
  type Seat,
  type Side,
} from '../../src/games/checkers/engine';
import type { BotLevel } from '../../src/games/types';
import { createRandom } from '../../src/lib/random';

const start = (dark: Seat = 0) => checkers.create(1, { first: dark });

/** The square with a name such as 'a1', the bottom left. */
const at = (name: string) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);
const move = (from: string, ...path: string[]): CheckersMove => ({ from: at(from), path: path.map(at) });

/** A game holding only the named pieces: 'd' and 'l' are men, 'D' and 'L' kings. */
const place = (pieces: Record<string, string>, toMove: Side = 'd', quiet = 0): CheckersState => {
  const cells = Array<string>(64).fill('.');
  for (const [name, piece] of Object.entries(pieces)) cells[at(name)] = piece;
  const board = cells.join('');
  return { dark: 0, board, toMove, quiet, seen: [key(board, toMove)], moves: [] };
};
const key = (board: string, toMove: Side) =>
  [...board].filter((_, i) => (Math.floor(i / 8) + i) % 2).join('') + toMove;

const names = (moves: CheckersMove[]) => moves.map((m) => [m.from, ...m.path].map(squareName).join('-')).sort();
const illegal = (s: CheckersState, m: CheckersMove) => expect(checkers.apply(s, m)).toBe(s);
const pieceAt = (s: CheckersState, name: string) => s.board[at(name)];

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const botGame = (levels: [BotLevel, BotLevel], seed: number, dark: Seat) => {
  const random = createRandom(seed);
  let s = start(dark);
  while (!checkers.outcome(s)) {
    const seat = checkers.turn(s);
    const next = checkers.apply(s, chooseMove(viewFor(s, seat), levels[seat]!, random));
    if (next === s) throw new Error(`seed ${seed}: illegal bot move`);
    s = next;
  }
  return s;
};

describe('start', () => {
  it('has 12 men a side on the dark squares, dark at the bottom', () => {
    const { board } = start();
    expect(board).toBe(
      '.l.l.l.l' + 'l.l.l.l.' + '.l.l.l.l' + '........' + '........' + 'd.d.d.d.' + '.d.d.d.d' + 'd.d.d.d.',
    );
  });

  it('gives the dark pieces and the first move to the chosen seat', () => {
    expect(checkers.turn(start(0))).toBe(0);
    expect(checkers.turn(start(1))).toBe(1);
    expect(start(1).dark).toBe(1);
    for (const options of [undefined, null, {}, 1, { first: 2 }]) {
      expect(checkers.create(1, options).dark).toBe(0);
    }
  });

  it('has the known number of positions after each turn', () => {
    const count = (s: CheckersState, depth: number): number => {
      const moves = checkers.legalMoves(s);
      if (depth === 1) return moves.length;
      return moves.reduce((sum, m) => sum + count(checkers.apply(s, m), depth - 1), 0);
    };
    expect([1, 2, 3, 4, 5, 6].map((depth) => count(start(), depth))).toEqual([7, 49, 302, 1469, 7361, 36768]);
  });
});

describe('steps', () => {
  it('take a man forward to a free diagonal square', () => {
    expect(names(movesFrom(start(), at('c3')))).toEqual(['c3-b4', 'c3-d4']);
    expect(movesFrom(start(), at('b2'))).toEqual([]);
    expect(movesFrom(start(), at('b6'))).toEqual([]);
    const s = checkers.apply(start(), move('c3', 'd4'));
    expect(pieceAt(s, 'c3')).toBe('.');
    expect(pieceAt(s, 'd4')).toBe('d');
    expect(checkers.turn(s)).toBe(1);
    expect(names(movesFrom(s, at('b6')))).toEqual(['b6-a5', 'b6-c5']);
  });

  it('take a king one square any way', () => {
    const s = place({ d4: 'D', a7: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['d4-c3', 'd4-c5', 'd4-e3', 'd4-e5']);
  });

  it.each<[string, CheckersMove]>([
    ['backward with a man', move('d4', 'c3')],
    ['two squares', move('d4', 'f6')],
    ['straight up', move('d4', 'd5')],
    ['from an empty square', move('a1', 'b2')],
    ['with the other side', move('a7', 'b6')],
    ['nowhere', move('d4')],
    ['off the board', { from: at('d4'), path: [-1] }],
    ['a second step', move('d4', 'e5', 'f6')],
  ])('are refused %s', (_, m) => {
    illegal(place({ d4: 'd', a7: 'l' }), m);
  });
});

describe('captures', () => {
  it('are forced', () => {
    const s = place({ d4: 'd', h2: 'd', e5: 'l', a7: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['d4-f6']);
    illegal(s, move('h2', 'g3'));
    const next = checkers.apply(s, move('d4', 'f6'));
    expect(pieceAt(next, 'e5')).toBe('.');
    expect(pieceAt(next, 'f6')).toBe('d');
  });

  it('may be chosen freely, even a shorter one', () => {
    const s = place({ a1: 'd', b2: 'l', d4: 'l', h2: 'd', g3: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['a1-c3-e5', 'h2-f4']);
  });

  it('must be finished, naming every landing square', () => {
    const s = place({ a1: 'd', b2: 'l', d4: 'l', d6: 'l', h8: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['a1-c3-e5-c7']);
    illegal(s, move('a1', 'c3'));
    illegal(s, move('a1', 'c7'));
    const jump = move('a1', 'c3', 'e5', 'c7');
    expect(captured(jump).map(squareName)).toEqual(['b2', 'd4', 'd6']);
    const next = checkers.apply(s, jump);
    expect(next.board.replaceAll('.', '')).toHaveLength(2);
    expect(next.moves).toEqual([[at('a1'), at('c3'), at('e5'), at('c7')]]);
    expect(captured(move('c3', 'd4'))).toEqual([]);
  });

  it('go only forward for a man and either way for a king', () => {
    expect(names(checkers.legalMoves(place({ d4: 'd', c3: 'l' })))).toEqual(['d4-c5', 'd4-e5']);
    expect(names(checkers.legalMoves(place({ d4: 'D', c3: 'l' })))).toEqual(['d4-b2']);
  });

  it('need a free square behind and an opposing piece', () => {
    const blocked = place({ d4: 'd', e5: 'l', f6: 'l' });
    expect(names(checkers.legalMoves(blocked))).toEqual(['d4-c5']);
    expect(names(movesFrom(place({ d4: 'd', e5: 'd', a7: 'l' }), at('d4')))).toEqual(['d4-c5']);
    expect(names(movesFrom(place({ g5: 'd', h6: 'l' }), at('g5')))).toEqual(['g5-f6']);
  });

  it('can bring a king round to where it started, taking each piece once', () => {
    const s = place({ c3: 'D', d4: 'l', f4: 'l', f2: 'l', d2: 'l', a7: 'l' });
    const moves = checkers.legalMoves(s);
    expect(names(moves)).toEqual(['c3-e1-g3-e5-c3', 'c3-e5-g3-e1-c3']);
    const next = checkers.apply(s, moves[0]!);
    expect(pieceAt(next, 'c3')).toBe('D');
    expect(next.board.replaceAll('.', '')).toHaveLength(2);
  });

  it('offer both ways where a jump divides', () => {
    const s = place({ d2: 'd', e3: 'l', e5: 'l', g5: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['d2-f4-d6', 'd2-f4-h6']);
  });
});

describe('crowning', () => {
  it('happens on the far row', () => {
    expect(pieceAt(checkers.apply(place({ c7: 'd', a5: 'l' }), move('c7', 'b8')), 'b8')).toBe('D');
    expect(pieceAt(checkers.apply(place({ b2: 'l', h4: 'd' }, 'l'), move('b2', 'a1')), 'a1')).toBe('L');
  });

  it('ends the turn, even when a king could jump on', () => {
    const s = place({ b6: 'd', c7: 'l', e7: 'l' });
    expect(names(checkers.legalMoves(s))).toEqual(['b6-d8']);
    const next = checkers.apply(s, move('b6', 'd8'));
    expect(pieceAt(next, 'd8')).toBe('D');
    expect(pieceAt(next, 'e7')).toBe('l');
    expect(next.toMove).toBe('l');
  });
});

describe('the end', () => {
  it('comes when the last piece is taken', () => {
    const s = checkers.apply(place({ d4: 'd', e5: 'l' }), move('d4', 'f6'));
    expect(checkers.outcome(s)).toEqual({ winners: [0] });
    expect(checkers.result(s)).toBe('won');
    expect(endReason(s)).toBe('captured');
    expect(checkers.legalMoves(s)).toEqual([]);
  });

  it('comes when a side cannot move', () => {
    const s = place({ a5: 'd', b6: 'l', c7: 'l' });
    expect(checkers.outcome(s)).toEqual({ winners: [1] });
    expect(checkers.result(s)).toBe('lost');
    expect(endReason(s)).toBe('blocked');
    expect(checkers.result({ ...s, dark: 1 })).toBe('won');
  });

  it('is a draw after 80 turns without a capture or a man moving', () => {
    const s = place({ a1: 'D', h8: 'L', a3: 'd', h6: 'l' }, 'd', 79);
    expect(checkers.outcome(s)).toBeNull();
    const drawn = checkers.apply(s, move('a1', 'b2'));
    expect(drawn.quiet).toBe(80);
    expect(checkers.outcome(drawn)).toEqual({ winners: [] });
    expect(checkers.result(drawn)).toBe('draw');
    expect(endReason(drawn)).toBe('quiet');
    expect(checkers.legalMoves(drawn)).toEqual([]);
    illegal(drawn, move('h8', 'g7'));
    const pushed = checkers.apply(s, move('a3', 'b4'));
    expect(pushed.quiet).toBe(0);
    expect(checkers.outcome(pushed)).toBeNull();
  });

  it('is a loss, not a draw, when the 80th turn leaves no move', () => {
    const s = checkers.apply(place({ a5: 'l', a3: 'D', c3: 'd' }, 'd', 79), move('a3', 'b4'));
    expect(s.quiet).toBe(80);
    expect(checkers.outcome(s)).toEqual({ winners: [0] });
    expect(endReason(s)).toBe('blocked');
  });

  it('is a draw when a position comes up the third time', () => {
    let s = place({ a1: 'D', h8: 'L' });
    const round = [move('a1', 'b2'), move('h8', 'g7'), move('b2', 'a1'), move('g7', 'h8')];
    for (const m of [...round, ...round]) {
      expect(checkers.outcome(s)).toBeNull();
      s = checkers.apply(s, m);
    }
    expect(checkers.outcome(s)).toEqual({ winners: [] });
    expect(endReason(s)).toBe('repetition');
  });
});

describe('helpers', () => {
  it('name squares', () => {
    expect([0, 7, 56, 63].map(squareName)).toEqual(['a8', 'h8', 'a1', 'h1']);
  });

  it('take back turns', () => {
    const one = checkers.apply(start(1), move('c3', 'd4'));
    const two = checkers.apply(one, move('b6', 'c5'));
    expect(takeBack(two)).toEqual(one);
    expect(takeBack(two, 2)).toEqual(start(1));
    expect(takeBack(two, 5)).toEqual(start(1));
  });
});

describe('random play', () => {
  it('keeps every rule over 300 games', () => {
    const endings = new Set<string>();
    let longest = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(start((seed % 2) as Seat));
      while (!checkers.outcome(s)) {
        const moves = checkers.legalMoves(s);
        const m = moves[Math.floor(random() * moves.length)]!;
        const next = checkers.apply(s, m);
        const count = (state: CheckersState) => state.board.replaceAll('.', '').length;
        if (next === s || next.toMove === s.toMove) throw new Error(`seed ${seed}: bad turn`);
        if (count(next) !== count(s) - captured(m).length) throw new Error(`seed ${seed}: bad count`);
        if (seed <= 10 && !isCheckersState(JSON.parse(JSON.stringify(next)))) {
          throw new Error(`seed ${seed}: rejected`);
        }
        s = deepFreeze(next);
      }
      endings.add(endReason(s)!);
      longest = Math.max(longest, JSON.stringify(s).length);
      if (!isCheckersState(JSON.parse(JSON.stringify(s)))) throw new Error(`seed ${seed}: final state rejected`);
    }
    expect([...endings].sort()).toEqual(expect.arrayContaining(['blocked', 'captured']));
    expect(longest).toBeLessThan(10_000);
  }, 60_000);
});

describe('isCheckersState', () => {
  const saved = () => {
    let s = start();
    for (const m of [move('c3', 'd4'), move('b6', 'c5'), move('d4', 'b6')]) s = checkers.apply(s, m);
    return JSON.parse(JSON.stringify(s));
  };
  it('accepts a saved game', () => expect(isCheckersState(saved())).toBe(true));

  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (value) => {
    expect(isCheckersState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown seat', (s) => (s.dark = 2)],
    ['a missing piece', (s) => (s.board = s.board.replace('d', '.'))],
    ['an extra king', (s) => (s.board = s.board.replace('d', 'D'))],
    ['a board that is a list', (s) => (s.board = [...s.board])],
    ['the wrong side to move', (s) => (s.toMove = 'd')],
    ['a wrong count of quiet turns', (s) => (s.quiet = 3)],
    ['a forgotten position', (s) => (s.seen = [])],
    ['a position that never was', (s) => s.seen.push(s.seen[0])],
    ['moves that are not a list', (s) => (s.moves = {})],
    ['a missing move', (s) => s.moves.pop()],
    ['a move that is null', (s) => (s.moves[0] = null)],
    ['an empty move', (s) => (s.moves[0] = [])],
    ['an illegal move', (s) => (s.moves[0] = [0, 1])],
    ['a move as text', (s) => (s.moves[0] = s.moves[0].map(String))],
    ['a hole among the moves', (s) => (s.moves = new Array(3))],
  ])('rejects %s', (_, change) => {
    const s = saved();
    change(s);
    expect(isCheckersState(s)).toBe(false);
  });
});

describe('bot', { timeout: 60_000 }, () => {
  const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
  const choose = (s: CheckersState, level: BotLevel, seed = 1) =>
    chooseMove(viewFor(s, checkers.turn(s)), level, createRandom(seed));

  it.each(LEVELS)('%s plays the only move, and one that loses', (level) => {
    expect(choose(place({ d4: 'd', e5: 'l', a7: 'l' }), level)).toEqual(move('d4', 'f6'));
    const lost = place({ d4: 'd', a7: 'l', f8: 'l', b8: 'l' });
    expect(checkers.apply(lost, choose(lost, level))).not.toBe(lost);
  });

  it.each(['normal', 'hard'] as const)('%s does not walk into a capture', (level) => {
    // c5 would be taken from b6 or d6; e5 is safe.
    const s = place({ d4: 'd', h2: 'd', b6: 'l', a7: 'l', h8: 'l' });
    for (let seed = 1; seed <= 3; seed++) expect(choose(s, level, seed)).not.toEqual(move('d4', 'c5'));
  });

  it('hard finds a two for one', () => {
    // Either man that takes on d4 lets d2 jump twice.
    const s = place({ c3: 'd', d2: 'd', c1: 'd', e1: 'd', c5: 'l', e5: 'l', h8: 'l' });
    for (let seed = 1; seed <= 3; seed++) expect(choose(s, 'hard', seed)).toEqual(move('c3', 'd4'));
  });

  it('remembers earlier positions: it goes back to one to hold a worse position', () => {
    let s = place({ f8: 'D', h6: 'D', f2: 'd', a7: 'L', a3: 'L', c3: 'L', b6: 'l' });
    for (const m of [move('f8', 'e7'), move('c3', 'b2'), move('e7', 'f8'), move('b2', 'c3')]) {
      s = checkers.apply(s, m);
    }
    expect(s.seen).toHaveLength(5);
    for (let seed = 1; seed <= 3; seed++) expect(choose(s, 'normal', seed)).toEqual(move('f8', 'e7'));
  });

  it.each(LEVELS)('%s repeats itself for the same view and seed, and leaves the view alone', (level) => {
    const view = deepFreeze(viewFor(checkers.apply(start(), move('c3', 'd4')), 1));
    expect(chooseMove(view, level, createRandom(7))).toEqual(chooseMove(view, level, createRandom(7)));
  });

  it.each(LEVELS)('%s does not always open the same way', (level) => {
    const openings = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) openings.add(JSON.stringify(choose(start(), level, seed)));
    expect(openings.size).toBeGreaterThan(1);
  });

  it('finishes many full games legally', () => {
    for (let seed = 1; seed <= 40; seed++) {
      botGame([LEVELS[seed % 2]!, LEVELS[(seed >> 1) % 2]!], seed, (seed % 2) as Seat);
    }
  });

  it('hard beats easy in all of 6 games', () => {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const hard = (seed % 2) as Seat;
      const levels: [BotLevel, BotLevel] = hard === 0 ? ['hard', 'easy'] : ['easy', 'hard'];
      const s = botGame(levels, seed, (seed % 4 < 2 ? 0 : 1) as Seat);
      if (checkers.outcome(s)!.winners[0] === hard) wins++;
    }
    expect(wins).toBe(6);
  }, 120_000);
});
