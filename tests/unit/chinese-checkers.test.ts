import { describe, expect, it } from 'vitest';
import {
  HOLES,
  OWN_PIECES_ROUNDS,
  chineseCheckers,
  distanceLeft,
  goalPoint,
  holeName,
  isChineseCheckersState,
  seatAt,
  startPoint,
  type ChineseCheckersState,
  type Move,
  type Players,
} from '../../src/games/chinese-checkers/engine';
import { chooseMove, viewFor } from '../../src/games/chinese-checkers/bot';
import type { BotLevel } from '../../src/games/types';
import { createRandom } from '../../src/lib/random';

const COUNTS: Players[] = [2, 3, 4, 6];
const { create, legalMoves, apply, result, outcome, turn } = chineseCheckers;

const point = (p: number) => HOLES.filter((h) => h.point === p).map((h) => h.index);
const middle = HOLES.filter((h) => h.point === null).map((h) => h.index);
const deal = (players: Players = 2, first = 0) => create(1, { players, first });

/** The hole reached by walking from the centre: `east` holes right, then `up` holes up and right. */
const at = (east: number, up = 0) => {
  const x = east + up / 2;
  const y = (-up * Math.sqrt(3)) / 2;
  const found = HOLES.find((h) => Math.abs(h.x - x) < 1e-6 && Math.abs(h.y - y) < 1e-6);
  if (!found) throw new Error(`no hole at ${east}, ${up}`);
  return found.index;
};

/** Two players: the listed pieces first, the rest parked in their own start points. */
const position = (mine: number[], theirs: number[] = [], parts: Partial<ChineseCheckersState> = {}) => {
  const fill = (holes: number[], home: number[]) =>
    [...holes, ...home.filter((h) => !holes.includes(h))].slice(0, 10);
  const s: ChineseCheckersState = {
    ...deal(),
    pieces: [fill(mine, [...point(0)].reverse()), fill(theirs, point(3))],
    ...parts,
  };
  expect(isChineseCheckersState(s)).toBe(true);
  return s;
};

const go = (from: number, ...path: number[]): Move => ({ type: 'move', from, path });
const destinations = (s: ChineseCheckersState, from: number) =>
  legalMoves(s)
    .flatMap((m) => (m.type === 'move' && m.from === from ? [m.path.at(-1)!] : []))
    .sort((a, b) => a - b);
const illegal = (s: ChineseCheckersState, m: unknown) => expect(apply(s, m as Move)).toBe(s);

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('board', () => {
  it('has 121 holes, 10 in each point and 61 in the middle', () => {
    expect(HOLES).toHaveLength(121);
    expect(HOLES.map((h) => h.index)).toEqual(HOLES.map((_, i) => i));
    for (let p = 0; p < 6; p++) expect(point(p)).toHaveLength(10);
    expect(middle).toHaveLength(61);
  });

  it('numbers the points clockwise from the bottom', () => {
    const centre = (p: number) => {
      const holes = point(p).map((i) => HOLES[i]!);
      const mean = (pick: 'x' | 'y') => holes.reduce((sum, h) => sum + h[pick], 0) / 10;
      return [Math.sign(Math.round(mean('x'))), Math.sign(Math.round(mean('y')))];
    };
    // y grows downwards, as on a screen.
    expect([0, 1, 2, 3, 4, 5].map(centre)).toEqual([[0, 1], [-1, 1], [-1, -1], [0, -1], [1, -1], [1, 1]]);
  });

  it('runs down the rows, left to right, each row in one straight line', () => {
    const rows = Map.groupBy(HOLES, (h) => h.row);
    expect([...rows.values()].map((r) => r.length)).toEqual([
      1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1,
    ]);
    for (const row of rows.values()) {
      row.forEach((h, i) => {
        expect(h.y).toBeCloseTo(row[0]!.y);
        expect(h.x).toBeCloseTo(row[0]!.x + i);
      });
    }
  });

  it('links each hole to exactly the holes one space away, and links go both ways', () => {
    for (const h of HOLES) {
      expect(h.neighbours).toHaveLength(6);
      h.neighbours.forEach((n, d) => {
        if (n !== null) expect(HOLES[n]!.neighbours[(d + 3) % 6]).toBe(h.index);
      });
      const near = HOLES.filter((o) => Math.abs(Math.hypot(o.x - h.x, o.y - h.y) - 1) < 1e-6);
      expect(h.neighbours.filter((n) => n !== null).sort((a, b) => a - b)).toEqual(near.map((o) => o.index));
    }
  });

  it('is unchanged by a sixth of a turn, which carries each point and direction to the next', () => {
    const turned = HOLES.map(({ x, y }) => {
      const nx = x / 2 - (y * Math.sqrt(3)) / 2;
      const ny = (x * Math.sqrt(3)) / 2 + y / 2;
      return HOLES.findIndex((h) => Math.abs(h.x - nx) < 1e-6 && Math.abs(h.y - ny) < 1e-6);
    });
    expect(new Set(turned).size).toBe(121);
    expect(turned).not.toContain(-1);
    for (const h of HOLES) {
      const image = HOLES[turned[h.index]!]!;
      expect(image.point).toBe(h.point === null ? null : (h.point + 1) % 6);
      h.neighbours.forEach((n, d) => {
        expect(image.neighbours[(d + 1) % 6]).toBe(n === null ? null : turned[n]);
      });
    }
  });

  it('cannot be changed by accident', () => {
    expect(Object.isFrozen(HOLES) && HOLES.every((h) => Object.isFrozen(h) && Object.isFrozen(h.neighbours))).toBe(true);
  });

  it('names holes for spoken labels, each differently', () => {
    expect(holeName(0)).toBe('row 1, hole 1');
    expect(holeName(at(0))).toBe('row 9, hole 5');
    expect(holeName(120)).toBe('row 17, hole 1');
    expect(new Set(HOLES.map((h) => holeName(h.index))).size).toBe(121);
  });
});

describe('create', () => {
  it.each([
    [2, [0, 3]],
    [3, [0, 2, 4]],
    [4, [0, 1, 3, 4]],
    [6, [0, 1, 2, 3, 4, 5]],
  ] as [Players, number[]][])('seats %i players clockwise from the bottom', (players, points) => {
    const s = deal(players);
    expect(s.pieces).toHaveLength(players);
    points.forEach((p, seat) => {
      expect(startPoint(players, seat)).toBe(p);
      expect(goalPoint(players, seat)).toBe((p + 3) % 6);
      expect([...s.pieces[seat]!].sort((a, b) => a - b)).toEqual(point(p));
      expect(distanceLeft(s, seat)).toBeGreaterThan(0);
      expect(distanceLeft(s, seat)).toBe(distanceLeft(s, 0));
    });
    expect(outcome(s)).toBeNull();
    expect(result(s)).toBe('playing');
  });

  it('starts with the chosen seat', () => {
    for (const players of COUNTS) {
      for (let first = 0; first < players; first++) expect(turn(deal(players, first))).toBe(first);
    }
  });

  it('falls back to two players and seat 0 for unusable options', () => {
    const usual = deal();
    for (const options of [undefined, null, {}, 'x', { players: 5, first: 0 }, { players: 2, first: 2 }, { players: 2, first: -1 }, { players: 2, first: 0.5 }]) {
      expect(create(1, options)).toEqual(usual);
    }
  });

  it('finds the seat in a hole', () => {
    const s = deal(3);
    expect(seatAt(s, 120)).toBe(0);
    expect(seatAt(s, point(2)[0]!)).toBe(1);
    expect(seatAt(s, at(0))).toBeNull();
  });
});

describe('steps and hops', () => {
  it('has 14 opening moves', () => {
    for (const players of COUNTS) expect(legalMoves(deal(players))).toHaveLength(14);
  });

  it('steps to any of the six holes around a lone piece', () => {
    const c = at(0);
    expect(destinations(position([c]), c)).toEqual([...HOLES[c]!.neighbours].sort((a, b) => a! - b!));
  });

  it('hops over one adjacent piece of any colour into the hole beyond', () => {
    for (const s of [position([at(0), at(1)]), position([at(0)], [at(1)])]) {
      expect(destinations(s, at(0))).toContain(at(2));
      const next = apply(s, go(at(0), at(2)));
      expect(next.pieces[0]![0]).toBe(at(2));
      // Nothing is captured.
      expect(next.pieces.flat()).toHaveLength(20);
      expect(next.pieces[1]).toEqual(s.pieces[1]);
    }
  });

  it('does not hop over a gap, over two pieces, or into a taken hole', () => {
    illegal(position([at(0)], [at(2)]), go(at(0), at(3)));
    illegal(position([at(0)], [at(2)]), go(at(0), at(4)));
    illegal(position([at(0)], [at(1), at(2)]), go(at(0), at(3)));
    illegal(position([at(0)], [at(1), at(2)]), go(at(0), at(2)));
    illegal(position([at(0)]), go(at(0), at(2)));
  });

  it('chains hops, stopping wherever the player likes', () => {
    const s = position([at(0)], [at(1), at(2, 1), at(1, 2)]);
    // Right over 1 to 2, up over (2,1) to (2,2), left over (1,2) to (0,2).
    for (const path of [[at(2)], [at(2), at(2, 2)], [at(2), at(2, 2), at(0, 2)]]) {
      expect(legalMoves(s)).toContainEqual(go(at(0), ...path));
      expect(apply(s, go(at(0), ...path)).pieces[0]![0]).toBe(path.at(-1));
    }
  });

  it('will not mix steps with hops, or skip a landing', () => {
    const s = position([at(0)], [at(1), at(2, 1)]);
    illegal(s, go(at(0), at(2), at(3)));
    illegal(s, go(at(0), at(-1), at(-2)));
    illegal(s, go(at(0), at(2, 2)));
    illegal(s, go(at(0), at(0, 1), at(0, 2)));
  });

  it('gives the shortest path but accepts a longer legal one', () => {
    // A ring of hops: both ways round reach (2, 2) from the centre.
    const s = position([at(0)], [at(1), at(2, 1), at(0, 1), at(1, 2)]);
    const shortest = legalMoves(s).filter((m) => m.type === 'move' && m.from === at(0) && m.path.at(-1) === at(2));
    expect(shortest).toEqual([go(at(0), at(2))]);
    const round = apply(s, go(at(0), at(0, 2), at(2, 2), at(2)));
    expect(round).toEqual(apply(s, go(at(0), at(2))));
  });

  it('may pass over the hole it left but not end there', () => {
    const s = position([at(0)], [at(1), at(2, 1), at(0, 1), at(1, 2), at(-1)]);
    illegal(s, go(at(0), at(2), at(0)));
    illegal(s, go(at(0), at(2), at(2, 2), at(0, 2), at(0)));
    expect(apply(s, go(at(0), at(2), at(0), at(-2))).pieces[0]![0]).toBe(at(-2));
  });

  it('passes the turn on and counts it', () => {
    const s = apply(deal(6, 5), legalMoves(deal(6, 5))[0]!);
    expect(turn(s)).toBe(0);
    expect(s.turns).toBe(1);
  });
});

describe('where a piece may stop', () => {
  const [left, right] = [at(-5, 1), at(5, -1)];

  it('may not stop in a point that is neither its start nor its goal', () => {
    expect(HOLES[left]!.point).toBe(2);
    expect(HOLES[right]!.point).toBe(5);
    illegal(position([at(-4, 1)]), go(at(-4, 1), left));
    illegal(position([at(4, -1)]), go(at(4, -1), right));
    for (const players of COUNTS) {
      const s = deal(players);
      const allowed = new Set([...middle, ...point(0), ...point(3)]);
      expect(legalMoves(s).every((m) => m.type === 'move' && allowed.has(m.path.at(-1)!))).toBe(true);
    }
  });

  it('may pass through such a point', () => {
    // Out over the edge of the middle into the upper left point, then back down over another piece.
    const from = at(-3, 1);
    const s = position([from], [at(-4, 1), at(-4, 0)]);
    expect(HOLES[left]!.neighbours).toContain(at(-4, 0));
    illegal(s, go(from, left));
    expect(destinations(s, from)).toContain(at(-3, -1));
    expect(apply(s, go(from, left, at(-3, -1))).pieces[0]![0]).toBe(at(-3, -1));
  });

  it('may go back into its own start', () => {
    const front = HOLES.find((h) => h.point === 0 && h.row === 14)!;
    const above = front.neighbours[4]!;
    const empty = [...point(0)].reverse().filter((h) => h !== front.index).slice(0, 9);
    const s = position([above, ...empty]);
    expect(apply(s, go(above, front.index)).pieces[0]![0]).toBe(front.index);
  });

  it('may move within its goal but not leave it', () => {
    const inGoal = HOLES.find((h) => h.point === 3 && h.row === 3)!;
    const theirs = middle.slice(-10);
    const s = position([inGoal.index], theirs);
    const ends = destinations(s, inGoal.index);
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.every((h) => HOLES[h]!.point === 3)).toBe(true);
    for (const n of inGoal.neighbours) if (n !== null && HOLES[n]!.point === null) illegal(s, go(inGoal.index, n));
  });

  it('may hop out of its goal if the same move ends inside it', () => {
    // Down over the edge, sideways through the middle, and back up.
    const s = position([at(-4, 6)], [at(-4, 5), at(-3, 4), at(-2, 5), ...middle.slice(-7)]);
    expect(HOLES[at(-4, 6)]!.point).toBe(3);
    illegal(s, go(at(-4, 6), at(-4, 4)));
    illegal(s, go(at(-4, 6), at(-4, 4), at(-2, 4)));
    expect(apply(s, go(at(-4, 6), at(-4, 4), at(-2, 4), at(-2, 6))).pieces[0]![0]).toBe(at(-2, 6));
  });
});

describe('illegal moves return the identical state', () => {
  it('rejects malformed moves without throwing', () => {
    const s = deepFreeze(deal());
    const from = s.pieces[0]!.find((h) => destinations(s, h).length)!;
    const bad: unknown[] = [
      null, undefined, 7, 'move', {}, [], { type: 'move' }, { type: 'jump', from, path: [at(0)] },
      go(from), go(from, from), go(-1, 0), go(121, 0), go(0.5, 1), go(NaN, 0),
      go(from, 121), go(from, -1), go(from, NaN),
      { type: 'move', from, path: null }, { type: 'move', from, path: 'ab' },
      { type: 'move', from, path: [undefined] }, { type: 'move', from, path: new Array(1) },
      { type: 'move', from: String(from), path: [destinations(s, from)[0]] },
    ];
    for (const m of bad) illegal(s, m);
  });

  it('rejects moving an empty hole or another player\'s piece', () => {
    const s = deal();
    illegal(s, go(at(0), at(1)));
    const theirs = apply(s, legalMoves(s)[0]!);
    illegal(s, legalMoves(theirs)[0]!);
  });

  it('rejects a pass while a move is possible', () => illegal(deal(), { type: 'pass' }));
});

describe('passing', () => {
  // Three players: seat 0 is at home behind two full rows, too thick to hop.
  const wall = middle.slice(-11);
  const shutIn: ChineseCheckersState = {
    ...deal(3),
    pieces: [point(0), wall.slice(0, 10), [wall[10]!, ...middle.slice(0, 9)]],
  };

  it('is the only move of a player who cannot move, and hands the turn on', () => {
    expect(isChineseCheckersState(shutIn)).toBe(true);
    expect(legalMoves(shutIn)).toEqual([{ type: 'pass' }]);
    const next = apply(shutIn, { type: 'pass' });
    expect(next).toEqual({ ...shutIn, turn: 1, turns: 1 });
  });

  it('counts towards the round limit', () => {
    const end = apply({ ...shutIn, first: 1, turns: 899 }, { type: 'pass' });
    expect(end.turns).toBe(900);
    expect(outcome(end)).not.toBeNull();
  });

  // Everyone can only be stuck with both ends full, so round 30 settles it and not the round limit.
  it('goes round when everyone is stuck, until mixed goals count', () => {
    const corners = (p: number) => {
      const holes = [...point(p)].sort((a, b) => Math.abs(HOLES[a]!.y) - Math.abs(HOLES[b]!.y));
      return { front: holes.slice(0, 7), back: holes.slice(7) };
    };
    const [bottom, top] = [corners(0), corners(3)];
    let s: ChineseCheckersState = {
      ...deal(),
      pieces: [[...bottom.back, ...top.front], [...top.back, ...bottom.front]],
    };
    expect(isChineseCheckersState(s)).toBe(true);
    while (!outcome(s)) {
      expect(legalMoves(s)).toEqual([{ type: 'pass' }]);
      s = apply(s, chooseMove(viewFor(s, turn(s)), 'hard', createRandom(1)));
    }
    expect(s.turns).toBe(60);
    expect(outcome(s)).toEqual({ winners: [0, 1] });
  });
});

describe('winning', () => {
  const goal = point(3);
  const door = goal.find((h) => HOLES[h]!.neighbours.some((n) => n !== null && middle.includes(n)))!;
  const outside = HOLES[door]!.neighbours.find((n) => n !== null && middle.includes(n))!;
  const rest = goal.filter((h) => h !== door);
  const away = middle.filter((h) => h !== outside).slice(-10);

  it('happens when a player fills the goal point', () => {
    const s = position([outside, ...rest], away);
    expect(result(s)).toBe('playing');
    expect(distanceLeft(s, 0)).toBe(1);
    const won = apply(s, go(outside, door));
    expect(distanceLeft(won, 0)).toBe(0);
    expect(outcome(won)).toEqual({ winners: [0] });
    expect(result(won)).toBe('won');
    expect(legalMoves(won)).toEqual([]);
    illegal(won, go(away[0]!, HOLES[away[0]!]!.neighbours[0]!));
    illegal(won, { type: 'pass' });
  });

  it('is a loss for seat 0 when another seat does it', () => {
    const home = point(0);
    const last = home.find((h) => HOLES[h]!.row === 14)!;
    const step = HOLES[last]!.neighbours[4]!;
    const s = position(middle.slice(0, 10), [step, ...home.filter((h) => h !== last)], { turn: 1, first: 1 });
    const lost = apply(s, go(step, last));
    expect(outcome(lost)).toEqual({ winners: [1] });
    expect(result(lost)).toBe('lost');
  });

  /** One piece of seat 0 is about to join nine of seat 1 that never left home. */
  const nearlyMixed = (turns: number) =>
    position([outside], [...rest, away[0]!], { turns, turn: 0, first: turns % 2 });

  it('needs all ten of the player\'s own pieces in the first 30 rounds', () => {
    expect(OWN_PIECES_ROUNDS).toBe(30);
    for (const turns of [4, 30, 57]) {
      const s = apply(nearlyMixed(turns), go(outside, door));
      expect(outcome(s)).toBeNull();
      expect(result(s)).toBe('playing');
      expect(legalMoves(s).length).toBeGreaterThan(0);
    }
    const early = position([outside, ...rest], away, { turns: 40 });
    expect(outcome(apply(early, go(outside, door)))).toEqual({ winners: [0] });
  });

  it('is not blocked by pieces that stayed at home once 30 rounds are over', () => {
    for (const turns of [60, 61, 200]) {
      expect(outcome(apply(nearlyMixed(turns), go(outside, door)))).toEqual({ winners: [0] });
    }
  });

  it('changes rule exactly when round 30 ends', () => {
    const before = apply(nearlyMixed(58), go(outside, door));
    expect(before.turns).toBe(59);
    expect(outcome(before)).toBeNull();
    // The last turn of round 30, whoever takes it, makes a goal that is already full count.
    const other = legalMoves(before).find((m) => m.type === 'move' && m.from === away[0])!;
    expect(outcome(apply(before, other))).toEqual({ winners: [0] });
    expect(outcome(apply(nearlyMixed(59), go(outside, door)))).toEqual({ winners: [0] });
  });

  it('measures the 30 rounds by the number of players', () => {
    const pieces = deal(6).pieces.map((holes, seat) =>
      seat === 0 ? [door, ...holes.slice(1)] : seat === 3 ? [outside, ...rest] : holes,
    );
    expect(outcome({ ...deal(6), pieces, turns: 179, turn: 5 })).toBeNull();
    expect(outcome({ ...deal(6), pieces, turns: 180 })).toEqual({ winners: [0] });
  });

  it('needs at least one piece of the winner', () => {
    expect(outcome(deal())).toBeNull();
  });

  it('counts for the owner of the goal even when somebody else fills it', () => {
    const s = position(rest, [outside, ...away.slice(1)], { turn: 1, turns: 61 });
    expect(outcome(s)).toBeNull();
    const next = apply(s, go(outside, door));
    expect(outcome(next)).toEqual({ winners: [0] });
  });
});

describe('300 rounds without a winner', () => {
  const step = (s: ChineseCheckersState) =>
    apply(s, legalMoves(s).find((m) => distanceLeft(apply(s, m), turn(s)) === distanceLeft(s, turn(s)) - 1)!);

  it('go to the player with the shortest distance left', () => {
    expect(distanceLeft(deal(), 0)).toBe(120);
    const late = step({ ...deal(2, 1), turns: 599, turn: 0 });
    expect(outcome(late)).toEqual({ winners: [0] });
    expect(result(late)).toBe('won');
    expect(legalMoves(late)).toEqual([]);
    const other = step({ ...deal(), turns: 599, turn: 1 });
    expect(outcome(other)).toEqual({ winners: [1] });
    expect(result(other)).toBe('lost');
  });

  it('are shared by players level with each other', () => {
    const nearly = step({ ...deal(), turns: 598 });
    expect(outcome(nearly)).toBeNull();
    const end = step(nearly);
    expect(outcome(end)).toEqual({ winners: [0, 1] });
    expect(result(end)).toBe('won');
  });

  it('last 300 turns for every player at the table', () => {
    expect(outcome({ ...deal(6), turns: 1799, turn: 5 })).toBeNull();
    expect(outcome({ ...deal(6), turns: 1800 })).toEqual({ winners: [0, 1, 2, 3, 4, 5] });
  });
});

/** Every end a piece may reach, worked out from the drawing alone. */
function reachable(s: ChineseCheckersState, from: number): number[] {
  const seat = turn(s);
  const zone = [null, startPoint(s.players, seat), goalPoint(s.players, seat)];
  const inGoal = HOLES[from]!.point === zone[2];
  const taken = new Set(s.pieces.flat().filter((h) => h !== from));
  const find = (x: number, y: number) =>
    HOLES.find((h) => Math.hypot(h.x - x, h.y - y) < 1e-6)?.index;
  const angles = [0, 1, 2, 3, 4, 5].map((d) => [Math.cos((d * Math.PI) / 3), Math.sin((d * Math.PI) / 3)] as const);
  const ends = new Set<number>();
  const hopped = new Set([from]);
  const visit = (hole: number, hopsOnly: boolean) => {
    const { x, y } = HOLES[hole]!;
    for (const [dx, dy] of angles) {
      const near = find(x + dx, y + dy);
      if (near === undefined) continue;
      if (!taken.has(near)) {
        if (!hopsOnly) ends.add(near);
        continue;
      }
      const far = find(x + 2 * dx, y + 2 * dy);
      if (far === undefined || taken.has(far) || hopped.has(far)) continue;
      hopped.add(far);
      ends.add(far);
      visit(far, true);
    }
  };
  visit(from, false);
  ends.delete(from);
  return [...ends]
    .filter((h) => (inGoal ? HOLES[h]!.point === zone[2] : zone.includes(HOLES[h]!.point)))
    .sort((a, b) => a - b);
}

describe('random play', () => {
  it.each(COUNTS)('stays legal for %i players', (players) => {
    for (let seed = 1; seed <= 6; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(create(seed, { players, first: seed % players }));
      while (!outcome(s)) {
        const seat = turn(s);
        const moves = legalMoves(s);
        expect(moves.length).toBeGreaterThan(0);
        if (s.turns % 40 === seed) {
          for (const from of s.pieces[seat]!) expect(destinations(s, from)).toEqual(reachable(s, from));
          for (const m of moves) expect(apply(s, m)).not.toBe(s);
          expect(isChineseCheckersState(JSON.parse(JSON.stringify(s)))).toBe(true);
        }
        // Mostly forwards, so that pieces mix and some reach their goals.
        const tries = [0, 1, 2].map(() => apply(s, moves[Math.floor(random() * moves.length)]!));
        const next = tries.reduce((a, b) => (distanceLeft(b, seat) < distanceLeft(a, seat) ? b : a));
        expect(next).not.toBe(s);
        expect(next.turns).toBe(s.turns + 1);
        s = deepFreeze(next);
      }
      expect(s.turns).toBeLessThanOrEqual(300 * players);
      expect(isChineseCheckersState(s)).toBe(true);
      expect(result(s)).not.toBe('playing');
    }
  });
});

describe('isChineseCheckersState', () => {
  it('accepts every new game', () => {
    for (const players of COUNTS) {
      for (let first = 0; first < players; first++) expect(isChineseCheckersState(deal(players, first))).toBe(true);
    }
  });

  it('rejects damaged data without throwing', () => {
    const s = deal();
    const [mine, theirs] = s.pieces as [number[], number[]];
    const swap = (hole: unknown) => ({ ...s, pieces: [[hole, ...mine.slice(1)], theirs] });
    const bad: unknown[] = [
      null, undefined, 3, 'x', [], {},
      { ...s, players: 5 }, { ...s, players: '2' }, { ...s, players: 3 },
      { ...s, first: 2 }, { ...s, first: -1 }, { ...s, first: undefined },
      { ...s, turn: 1 }, { ...s, turn: 2 }, { ...s, turn: null },
      { ...s, turns: -2 }, { ...s, turns: 0.5 }, { ...s, turns: 602 }, { ...s, turns: NaN },
      { ...s, pieces: null }, { ...s, pieces: [mine] }, { ...s, pieces: [mine, null] }, { ...s, pieces: new Array(2) },
      { ...s, pieces: [mine.slice(1), theirs] }, { ...s, pieces: [[...mine, at(0)], theirs] },
      { ...s, pieces: [new Array(10), theirs] },
      swap(mine[1]), swap(theirs[0]), swap(121), swap(-1), swap(1.5), swap('60'), swap(null),
      swap(point(1)[0]), // nobody may stop here
    ];
    for (const d of bad) expect(isChineseCheckersState(d)).toBe(false);
  });
});

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

const botTurn = (s: ChineseCheckersState, level: BotLevel, random = createRandom(1)) => {
  const next = apply(s, chooseMove(viewFor(s, turn(s)), level, random));
  expect(next).not.toBe(s);
  return next;
};

/** Plays bots to the end, one level per seat, and returns the final state. */
const playOut = (seed: number, levels: BotLevel[], first = seed % levels.length) => {
  const random = createRandom(seed);
  let s = create(seed, { players: levels.length, first });
  while (!outcome(s)) s = botTurn(s, levels[turn(s)]!, random);
  return s;
};

describe('bots', () => {
  it.each(LEVELS)('%s gives the same move for the same view and seed, and leaves the view alone', (level) => {
    let s = deal(3);
    const random = createRandom(5);
    for (let i = 0; i < 12; i++) {
      const view = deepFreeze(viewFor(s, turn(s)));
      expect(chooseMove(view, level, createRandom(i))).toEqual(chooseMove(JSON.parse(JSON.stringify(view)), level, createRandom(i)));
      s = botTurn(s, level, random);
    }
  });

  it.each(LEVELS)('%s varies its play', (level) => {
    const games = [1, 2, 3, 4, 5, 6].map((seed) => {
      const random = createRandom(seed);
      let s = deal();
      for (let i = 0; i < 6; i++) s = botTurn(s, level, random);
      return JSON.stringify(s.pieces);
    });
    expect(new Set(games).size).toBeGreaterThan(2);
  });

  it.each(LEVELS)('%s passes when it cannot move', (level) => {
    const wall = middle.slice(-11);
    const s = { ...deal(3), pieces: [point(0), wall.slice(0, 10), [wall[10]!, ...middle.slice(0, 9)]] };
    expect(chooseMove(viewFor(s, 0), level, createRandom(1))).toEqual({ type: 'pass' });
  });

  it.each(LEVELS)('%s finishes when it can', (level) => {
    const goal = point(3);
    for (const door of goal) {
      for (const n of HOLES[door]!.neighbours) {
        if (n === null || !middle.includes(n)) continue;
        const s = position([n, ...goal.filter((h) => h !== door)], middle.filter((h) => h !== n).slice(-10));
        for (let seed = 0; seed < 5; seed++) expect(result(botTurn(s, level, createRandom(seed)))).toBe('won');
      }
    }
  });

  it.each(LEVELS)('%s brings a last piece home from anywhere without dawdling', (level) => {
    // Nobody else moves, so there is no help from the other pieces.
    const goal = point(3);
    for (const straggler of [...middle, ...point(0)]) {
      for (const hole of [goal[0]!, goal[4]!, goal[6]!, goal[9]!]) {
        const random = createRandom(straggler);
        const others = [point(2), point(4)];
        let s: ChineseCheckersState = { ...deal(3), pieces: [[straggler, ...goal.filter((h) => h !== hole)], ...others] };
        let moves = 0;
        while (!outcome(s)) {
          s = { ...botTurn(s, level, random), turn: 0 };
          expect(++moves).toBeLessThanOrEqual(18);
        }
      }
    }
  });

  it.each(LEVELS)('%s still wins when the other player keeps pieces at home', (level) => {
    for (const kept of [1, 3, 5, 9]) {
      const random = createRandom(kept);
      const stay = deal().pieces[0]!.slice(0, kept);
      let s = deal();
      while (!outcome(s)) {
        if (turn(s) === 1) {
          s = botTurn(s, level, random);
          continue;
        }
        const free = legalMoves(s).filter((m) => m.type === 'pass' || !stay.includes(m.from));
        const moves = free.length ? free : legalMoves(s);
        s = apply(s, moves[Math.floor(random() * moves.length)]!);
      }
      expect(outcome(s)).toEqual({ winners: [1] });
      expect(s.turns / 2).toBeLessThan(150);
    }
  }, 120_000);

  describe('giving a rival the win', () => {
    const goal = point(3);
    const door = goal.find((h) => HOLES[h]!.row === 4 && HOLES[h]!.place === 2)!;
    const rest = goal.filter((h) => h !== door);
    const winner = (s: ChineseCheckersState, level: BotLevel, seed: number) =>
      outcome(botTurn(s, level, createRandom(seed)));

    it.each(['normal', 'hard'] as const)('%s keeps a last hole open as round 30 ends', (level) => {
      // Seat 1 still plugs the last hole. Leaving it there wins the game for seat 0, but another
      // piece has a tempting run of hops.
      const s = position(
        rest,
        [door, at(0, 3), at(1, 2), at(1, 0), at(1, -2), ...point(0).slice(0, 5)],
        { turn: 1, turns: 59 },
      );
      for (let seed = 0; seed < 10; seed++) expect(winner(s, level, seed)).toBeNull();
    });

    it.each(['normal', 'hard'] as const)('%s does not step back to fill it', (level) => {
      for (const n of HOLES[door]!.neighbours.filter((h) => middle.includes(h!))) {
        const s = position(rest, [n!, ...middle.filter((h) => h !== n).slice(-9)], { turn: 1, turns: 61 });
        for (let seed = 0; seed < 10; seed++) expect(winner(s, level, seed)).toBeNull();
      }
    });

    it.each(LEVELS)('%s still moves when every move does so', (level) => {
      const deep = goal.filter((h) => HOLES[h]!.row < 3);
      const s = position(
        goal.filter((h) => HOLES[h]!.row > 2),
        [...deep, ...middle.slice(-7)],
        { turn: 1, turns: 59 },
      );
      expect(winner(s, level, 1)).toEqual({ winners: [0] });
    });
  });

  it('hard beats easy in at least 9 of 10 two-player games', () => {
    let wins = 0;
    const games = 30;
    for (let seed = 1; seed <= games; seed++) {
      const hard = seed % 2;
      const s = playOut(seed, hard ? ['easy', 'hard'] : ['hard', 'easy'], (seed >> 1) % 2);
      if (outcome(s)!.winners[0] === hard) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(games * 0.9);
  }, 120_000);

  it.each(COUNTS)('win every game of %i players well before the round limit', (players) => {
    for (let seed = 1; seed <= 9; seed++) {
      // Mixed levels, with every third game all one level.
      const levels = Array.from({ length: players }, (_, seat) =>
        LEVELS[(seed % 3 ? Math.floor(seed / 3 ** (seat % 3)) + seat : seed / 3) % 3]!);
      const s = playOut(seed, levels);
      expect(s.turns / players).toBeLessThan(100);
      const { winners } = outcome(s)!;
      expect(winners).toHaveLength(1);
      const goal = point(goalPoint(players, winners[0]!));
      expect(goal.every((h) => seatAt(s, h) !== null)).toBe(true);
      if (s.turns < OWN_PIECES_ROUNDS * players) expect(distanceLeft(s, winners[0]!)).toBe(0);
    }
  }, 240_000);
});
