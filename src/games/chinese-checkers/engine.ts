/**
 * Chinese Checkers rules. The star has six points, numbered clockwise from the bottom one (0), so
 * the goal opposite point p is point p + 3. Seat 0 starts at the bottom and plays upwards.
 */
import type { TurnEngine } from '../types';

export type Players = 2 | 3 | 4 | 6;

export interface Hole {
  /** Place in HOLES: from the top row down, left to right. */
  index: number;
  /** Position in hole spacings from the centre of the board; y grows downwards. */
  x: number;
  y: number;
  /** Row from the top, 1 to 17, and place in that row from the left, from 1. */
  row: number;
  place: number;
  /** Neighbours to the right, down right, down left, left, up left and up right; null off the board. */
  neighbours: readonly (number | null)[];
  /** The point of the star it belongs to, 0 to 5, or null in the middle. */
  point: number | null;
}

/** `path` lists every landing in order; the last one is where the piece stops. */
export type Move = { type: 'move'; from: number; path: number[] } | { type: 'pass' };

export interface ChineseCheckersState {
  players: Players;
  first: number;
  turn: number;
  /** Turns taken by everyone together, passes included. */
  turns: number;
  /** The holes of each seat's ten pieces. A piece keeps its place in the list for the whole game. */
  pieces: number[][];
}

const PIECES = 10;
export const ROUND_LIMIT = 300;
/**
 * For this many rounds a goal must hold all ten of its player's own pieces. After that, pieces
 * that never left home no longer stand in the way of a win.
 */
export const OWN_PIECES_ROUNDS = 30;
/** Half the width of the middle; points reach twice as far. */
const SIDE = 4;

/** The points where each seat starts. */
const SEATS: Record<Players, readonly number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
};

// Holes are first placed by (q, r): r rows below the centre and q along the row. With s = -q - r,
// two holes are as many steps apart as the largest difference in q, r or s.
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;

/** Each point is where one coordinate passes the middle's edge: +r, -q, +s, -r, +q, -s. */
function pointOf(q: number, r: number): number | null {
  const beyond = [r, -q, -q - r, -r, q, q + r].findIndex((n) => n > SIDE);
  return beyond < 0 ? null : beyond;
}

function buildBoard() {
  const spots: { q: number; r: number }[] = [];
  for (let r = -2 * SIDE; r <= 2 * SIDE; r++) {
    for (let q = -2 * SIDE; q <= 2 * SIDE; q++) {
      // The star is two large triangles laid over each other.
      const s = -q - r;
      if (Math.max(q, r, s) <= SIDE || Math.min(q, r, s) >= -SIDE) spots.push({ q, r });
    }
  }
  const find = (q: number, r: number) => spots.findIndex((h) => h.q === q && h.r === r);
  const holes = spots.map(({ q, r }, index): Hole => {
    const neighbours = DIRECTIONS.map(([dq, dr]) => {
      const n = find(q + dq, r + dr);
      return n < 0 ? null : n;
    });
    return Object.freeze({
      index,
      x: q + r / 2,
      y: (r * Math.sqrt(3)) / 2,
      row: r + 2 * SIDE + 1,
      place: index - spots.findIndex((h) => h.r === r) + 1,
      neighbours: Object.freeze(neighbours),
      point: pointOf(q, r),
    });
  });
  const steps = spots.map((a) =>
    spots.map((b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r))),
  );
  return { holes, steps };
}

const BOARD = buildBoard();

/** The 121 holes of the star, the same in every game. */
export const HOLES: readonly Hole[] = Object.freeze(BOARD.holes);

/** STEPS[a][b]: the fewest single steps between two holes on an open plane. */
export const STEPS: readonly (readonly number[])[] = BOARD.steps;

export const opposite = (point: number) => (point + 3) % 6;

/** The ten holes of each point. */
export const POINTS: readonly (readonly number[])[] = [0, 1, 2, 3, 4, 5].map((p) =>
  HOLES.filter((h) => h.point === p).map((h) => h.index),
);

/** The outermost hole of each point. */
const TIPS = POINTS.map((holes) => holes.find((h) => HOLES[h]!.neighbours.filter((n) => n !== null).length === 2)!);

/** ROWS_LEFT[p][hole]: steps to the far tip for a piece that started in point p. */
export const ROWS_LEFT: readonly (readonly number[])[] = POINTS.map((_, p) => STEPS[TIPS[opposite(p)]!]!);

/** The total of ROWS_LEFT for ten pieces filling the goal. */
const FILLED = POINTS[3]!.reduce((sum, h) => sum + ROWS_LEFT[0]![h]!, 0);

export const startPoint = (players: Players, seat: number): number => SEATS[players][seat]!;
export const goalPoint = (players: Players, seat: number): number => opposite(startPoint(players, seat));

/** A name for spoken labels, such as "row 9, hole 5". */
export function holeName(hole: number): string {
  const { row, place } = HOLES[hole]!;
  return `row ${row}, hole ${place}`;
}

/** The seat with a piece in this hole, or null. */
export function seatAt(s: ChineseCheckersState, hole: number): number | null {
  const seat = s.pieces.findIndex((holes) => holes.includes(hole));
  return seat < 0 ? null : seat;
}

/** Rows this seat's pieces still have to travel, all together: 120 at the start, 0 when home. */
export function distanceLeft(s: ChineseCheckersState, seat: number): number {
  const rows = ROWS_LEFT[startPoint(s.players, seat)]!;
  return s.pieces[seat]!.reduce((sum, h) => sum + rows[h]!, -FILLED);
}

/** 1 for every hole with a piece in it. */
export function takenHoles(pieces: readonly (readonly number[])[]): Uint8Array {
  const taken = new Uint8Array(HOLES.length);
  for (const holes of pieces) for (const h of holes) taken[h] = 1;
  return taken;
}

/** Whether a piece that started in point `start` may end a turn going from one hole to another. */
export function mayStop(start: number, from: number, to: number): boolean {
  const goal = opposite(start);
  const point = HOLES[to]!.point;
  if (from === to) return false;
  if (HOLES[from]!.point === goal) return point === goal;
  return point === null || point === goal || point === start;
}

/** The neighbour table as one flat list, -1 for off the board: the bots look things up here often. */
const NEXT = Int16Array.from(HOLES.flatMap((h) => h.neighbours.map((n) => n ?? -1)));

/** Where a hop in this direction lands, or -1. */
function hopFrom(taken: Uint8Array, hole: number, direction: number): number {
  const over = NEXT[hole * 6 + direction]!;
  if (over < 0 || !taken[over]) return -1;
  const beyond = NEXT[over * 6 + direction]!;
  return beyond < 0 || taken[beyond] ? -1 : beyond;
}

/**
 * Every hole one turn can carry a piece to, including those it may only pass through. `before`
 * needs a place for each hole of the board and receives the hole before each on a shortest path.
 */
export function reach(taken: Uint8Array, from: number, before: Int16Array, maxHops = Infinity): number[] {
  const found: number[] = [];
  before.fill(-1);
  // While it moves, the piece has left its first hole.
  taken[from] = 0;
  let hole = from;
  let edge = 0; // how many of the found holes belong to finished rounds of hops
  for (let i = 0, hops = 0; hops < maxHops; hole = found[i++]!) {
    for (let d = 0; d < 6; d++) {
      const to = hopFrom(taken, hole, d);
      if (to < 0 || to === from || before[to] !== -1) continue;
      before[to] = hole;
      found.push(to);
    }
    if (i === found.length) break;
    if (i === edge) {
      hops++;
      edge = found.length;
    }
  }
  // A step never reaches the same hole as a hop, which always covers an even distance.
  for (let d = 0; d < 6; d++) {
    const to = NEXT[from * 6 + d]!;
    if (to < 0 || taken[to]) continue;
    before[to] = from;
    found.push(to);
  }
  taken[from] = 1;
  return found;
}

/** One shortest path for every hole where this seat's pieces may stop. */
function boardMoves(s: ChineseCheckersState): Move[] {
  const start = startPoint(s.players, s.turn);
  const taken = takenHoles(s.pieces);
  const before = new Int16Array(HOLES.length);
  return s.pieces[s.turn]!.flatMap((from) =>
    reach(taken, from, before)
      .filter((to) => mayStop(start, from, to))
      .map((to): Move => {
        const path = [to];
        for (let h = before[to]!; h !== from; h = before[h]!) path.unshift(h);
        return { type: 'move', from, path };
      }),
  );
}

/** Whether a goal with this many own pieces and open holes has been won once `turns` are played. */
export function isGoalWon(players: Players, turns: number, own: number, open: number): boolean {
  return own === PIECES || (open === 0 && own > 0 && turns >= OWN_PIECES_ROUNDS * players);
}

function goalFilled(s: ChineseCheckersState, seat: number): boolean {
  const goal = POINTS[goalPoint(s.players, seat)]!;
  const own = goal.filter((h) => s.pieces[seat]!.includes(h)).length;
  const open = goal.filter((h) => seatAt(s, h) === null).length;
  return isGoalWon(s.players, s.turns, own, open);
}

function outcome(s: ChineseCheckersState): { winners: number[] } | null {
  const seats = s.pieces.map((_, seat) => seat);
  const home = seats.filter((seat) => goalFilled(s, seat));
  if (home.length) return { winners: home };
  if (s.turns < ROUND_LIMIT * s.players) return null;
  const left = seats.map((seat) => distanceLeft(s, seat));
  const best = Math.min(...left);
  return { winners: seats.filter((seat) => left[seat] === best) };
}

function legalMoves(s: ChineseCheckersState): Move[] {
  if (outcome(s)) return [];
  const moves = boardMoves(s);
  return moves.length ? moves : [{ type: 'pass' }];
}

/** Checks a path hop by hop, so any legal way round is accepted, not only the shortest. */
function isLegal(s: ChineseCheckersState, from: number, path: number[]): boolean {
  if (!s.pieces[s.turn]!.includes(from) || !Array.isArray(path) || !path.length) return false;
  const taken = takenHoles(s.pieces);
  taken[from] = 0;
  const last = path.at(-1)!;
  if (path.length === 1 && HOLES[from]!.neighbours.includes(last)) {
    return !taken[last] && mayStop(startPoint(s.players, s.turn), from, last);
  }
  let hole = from;
  for (const to of path) {
    if (!isWhole(to, HOLES.length - 1)) return false;
    if (![0, 1, 2, 3, 4, 5].some((d) => hopFrom(taken, hole, d) === to)) return false;
    hole = to;
  }
  return mayStop(startPoint(s.players, s.turn), from, last);
}

function apply(s: ChineseCheckersState, m: Move): ChineseCheckersState {
  const next = { ...s, turn: (s.turn + 1) % s.players, turns: s.turns + 1 };
  if (m?.type === 'pass') return !outcome(s) && !boardMoves(s).length ? next : s;
  if (m?.type !== 'move' || !isLegal(s, m.from, m.path) || outcome(s)) return s;
  const to = m.path.at(-1)!;
  next.pieces = s.pieces.map((holes, seat) =>
    seat === s.turn ? holes.map((h) => (h === m.from ? to : h)) : holes,
  );
  return next;
}

function create(_seed: number, options: unknown): ChineseCheckersState {
  const wanted = (options ?? {}) as { players?: unknown; first?: unknown };
  const players = ([2, 3, 4, 6] as const).find((n) => n === wanted.players) ?? 2;
  const first = isWhole(wanted.first, players - 1) ? wanted.first : 0;
  return {
    players,
    first,
    turn: first,
    turns: 0,
    pieces: SEATS[players].map((p) => [...POINTS[p]!]),
  };
}

export const chineseCheckers: TurnEngine<ChineseCheckersState, Move> = {
  version: 1,
  create,
  legalMoves,
  apply,
  turn: (s) => s.turn,
  outcome,
  /** A shared win at the round limit counts as won. */
  result: (s) => {
    const end = outcome(s);
    return !end ? 'playing' : end.winners.includes(0) ? 'won' : 'lost';
  },
};

const isWhole = (v: unknown, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** Checks data of unknown origin, such as a saved game, before it is played. */
export function isChineseCheckersState(d: unknown): d is ChineseCheckersState {
  if (typeof d !== 'object' || d === null) return false;
  const { players, first, turn, turns, pieces } = d as Record<string, unknown>;
  if (players !== 2 && players !== 3 && players !== 4 && players !== 6) return false;
  if (!isWhole(first, players - 1) || !isWhole(turns, ROUND_LIMIT * players)) return false;
  if (turn !== (first + turns) % players) return false;
  if (!Array.isArray(pieces) || pieces.length !== players) return false;

  // Array.from turns gaps in a sparse array into undefined, so they cannot slip past `every`.
  const inPlace = Array.from(pieces as unknown[]).every((holes, seat) => {
    if (!Array.isArray(holes) || holes.length !== PIECES) return false;
    const start = startPoint(players, seat);
    return Array.from(holes as unknown[]).every((h) => {
      if (!isWhole(h, HOLES.length - 1)) return false;
      const { point } = HOLES[h]!;
      return point === null || point === start || point === opposite(start);
    });
  });
  return inPlace && new Set((pieces as number[][]).flat()).size === PIECES * players;
}
