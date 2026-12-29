/**
 * Chinese Checkers bots. They plan a few of their own turns ahead, looking for the hop chains that
 * bring all ten pieces home soonest. The hard bot also spoils the next rival's best reply.
 */
import type { BotLevel } from '../types';
import {
  HOLES,
  POINTS,
  ROWS_LEFT,
  STEPS,
  chineseCheckers,
  goalPoint,
  isGoalWon,
  mayStop,
  opposite,
  reach,
  startPoint,
  takenHoles,
  type ChineseCheckersState,
  type Move,
  type Players,
} from './engine';

/** Everything is in plain sight, so a view is the whole game and the seat looking at it. */
export interface ChineseCheckersView {
  seat: number;
  state: ChineseCheckersState;
}

export const viewFor = (state: ChineseCheckersState, seat: number): ChineseCheckersView => ({ seat, state });

interface Style {
  /**
   * How many of the best moves are followed at each further turn looked ahead. The last number is
   * always 1, as only the best end of a plan matters.
   */
  widths: number[];
  /** Longest chain of hops it notices. */
  hops: number;
  /** How far from its best move chance may take it, in rows. */
  slack: number;
  /** How much a rival's progress counts against its own. */
  spoil: number;
  /** Whether it avoids moves that hand a rival the win at once. */
  careful: boolean;
  /** Most positions weighed in one move. */
  positions: number;
}

const STYLES: Record<BotLevel, Style> = {
  easy: { widths: [], hops: 2, slack: 4, spoil: 0, careful: false, positions: 1000 },
  normal: { widths: [1], hops: Infinity, slack: 1, spoil: 0, careful: true, positions: 4000 },
  hard: { widths: [14, 1], hops: Infinity, slack: 0.3, spoil: 0.5, careful: true, positions: 40000 },
};

/** Pieces left behind weigh more with every row, so nobody is forgotten at home. */
const STRAGGLER = 0.06;
const OFF_CENTRE = 0.15;
/** First moves considered by bots that look ahead. */
const FIRST_MOVES = 24;
const WON = -1000;
/** How much the position at the end of a plan counts against the one on the way there. */
const PATIENCE = 0.75;

/** COST[p][hole]: what a piece that started in point p still has to do from this hole. */
const COST = POINTS.map((_, p) => {
  const tip = POINTS[p]!.reduce((a, b) => (ROWS_LEFT[p]![b]! > ROWS_LEFT[p]![a]! ? b : a));
  const { x, y } = HOLES[tip]!;
  const length = Math.hypot(x, y);
  return HOLES.map((h) => {
    const rows = ROWS_LEFT[p]![h.index]!;
    const sideways = Math.abs(h.x * y - h.y * x) / length;
    return rows + STRAGGLER * rows * rows + OFF_CENTRE * sideways;
  });
});

/** DETOUR[p][hole][i]: steps wasted sideways when a piece from point p heads for goal hole i. */
const DETOUR = POINTS.map((_, p) =>
  HOLES.map(({ index }) =>
    POINTS[opposite(p)]!.map((t) => STEPS[index]![t]! - ROWS_LEFT[p]![index]! + ROWS_LEFT[p]![t]!),
  ),
);

/** The least detour when every open goal hole gets a different piece. */
function leastDetour(ways: number[][], open: number[], index = 0, used = 0): number {
  if (index === open.length) return 0;
  let best = Infinity;
  for (let i = 0; i < ways.length; i++) {
    if (used & (1 << i)) continue;
    const rest = leastDetour(ways, open, index + 1, used | (1 << i));
    best = Math.min(best, ways[i]![open[index]!]! + rest);
  }
  return best;
}

/** Above this many pieces still out, matching them to holes is slow and makes little difference. */
const MATCHED = 4;

/** The least detour for one piece heading for any open goal hole. */
function nearestDetour(way: number[], open: number[]): number {
  let least = open.length ? Infinity : 0;
  for (const i of open) if (way[i]! < least) least = way[i]!;
  return least;
}

/** GOAL[p]: the goal holes of a piece from point p. */
const GOAL = POINTS.map((_, p) => POINTS[opposite(p)]!);
const POINT_OF = HOLES.map((h) => h.point);

/** Which goal holes have no piece in them. */
function openGoal(start: number, taken: Uint8Array): number[] {
  const open: number[] = [];
  const goal = GOAL[start]!;
  for (let i = 0; i < goal.length; i++) if (!taken[goal[i]!]) open.push(i);
  return open;
}

/** What it would take one seat to finish. Lower is better. */
function weigh(start: number, holes: number[], taken: Uint8Array): number {
  const goal = opposite(start);
  const open = openGoal(start, taken);
  const ways: number[][] = [];
  let cost = 0;
  for (const h of holes) {
    cost += COST[start]![h]!;
    if (POINT_OF[h] !== goal) ways.push(DETOUR[start]![h]!);
  }
  if (!open.length) return cost;
  if (ways.length <= MATCHED) return cost + leastDetour(ways, open);
  return ways.reduce((sum, way) => sum + nearestDetour(way, open), cost);
}

interface Option {
  piece: number;
  from: number;
  to: number;
  cost: number;
}

/** Plans turns for one seat while all the other pieces stand still. */
class Planner {
  private before = new Int16Array(HOLES.length);
  private positions: number;

  constructor(
    private taken: Uint8Array,
    private style: Style,
    private players: Players,
  ) {
    this.positions = style.positions;
  }

  play(holes: number[], { piece, from, to }: Option) {
    holes[piece] = to;
    this.taken[from] = 0;
    this.taken[to] = 1;
  }

  takeBack(holes: number[], { piece, from, to }: Option) {
    holes[piece] = from;
    this.taken[to] = 0;
    this.taken[from] = 1;
  }

  /** Whether a seat has won once `turns` are played. */
  won(start: number, holes: number[], turns: number): boolean {
    const own = holes.filter((h) => POINT_OF[h] === opposite(start)).length;
    return isGoalWon(this.players, turns, own, openGoal(start, this.taken).length);
  }

  /** Every move with what it leaves to do, or WON. The move brings the turns played to `turns`. */
  options(start: number, holes: number[], turns: number): Option[] {
    const result: Option[] = [];
    const goal = opposite(start);
    const open = openGoal(start, this.taken);
    const now = weigh(start, holes, this.taken);
    const manyOut = holes.filter((h) => POINT_OF[h] !== goal).length > MATCHED;
    // As the early rounds end, a goal that is already full can win by itself.
    const wonAnyway = this.won(start, holes, turns);
    const own = (h: number) => COST[start]![h]! + nearestDetour(DETOUR[start]![h]!, open);
    for (let piece = 0; piece < holes.length; piece++) {
      const from = holes[piece]!;
      // Until the goal itself changes, a move changes nothing but its own piece's share.
      const simple = manyOut && !wonAnyway && POINT_OF[from] !== goal;
      const others = simple ? now - own(from) : 0;
      for (const to of reach(this.taken, from, this.before, this.style.hops)) {
        if (!mayStop(start, from, to)) continue;
        const option = { piece, from, to, cost: 0 };
        result.push(option);
        if (simple && POINT_OF[to] !== goal) {
          option.cost = others + own(to);
          continue;
        }
        this.play(holes, option);
        option.cost = this.won(start, holes, turns) ? WON : weigh(start, holes, this.taken);
        this.takeBack(holes, option);
      }
    }
    this.positions -= result.length;
    return result;
  }

  /** The `width` best moves, best first. */
  best(start: number, holes: number[], width: number, turns: number): Option[] {
    const options = this.options(start, holes, turns);
    if (width > 1) return options.sort((a, b) => a.cost - b.cost).slice(0, width);
    return options.length ? [options.reduce((a, b) => (b.cost < a.cost ? b : a))] : [];
  }

  /** The value of a move, the last of `turns`, once the best plan after it is followed through. */
  follow(start: number, holes: number[], option: Option, turns: number, depth = 0): number {
    const width = this.style.widths[depth];
    if (option.cost === WON || width === undefined || this.positions <= 0) return option.cost;
    this.play(holes, option);
    let best = Infinity;
    const later = turns + this.players;
    for (const next of this.best(start, holes, width, later)) {
      best = Math.min(best, this.follow(start, holes, next, later, depth + 1));
    }
    this.takeBack(holes, option);
    return best === Infinity ? option.cost : (1 - PATIENCE) * option.cost + PATIENCE * best;
  }
}

export function chooseMove(view: ChineseCheckersView, level: BotLevel, random: () => number): Move {
  const { state, seat } = view;
  if (state.turn !== seat) throw new Error('It is not this seat\'s turn');
  const legal = chineseCheckers.legalMoves(state);
  const style = STYLES[level];
  const start = startPoint(state.players, seat);
  const holes = [...state.pieces[seat]!];
  const taken = takenHoles(state.pieces);
  const turns = state.turns + 1;
  const planner = new Planner(taken, style, state.players);

  if (legal[0]?.type !== 'move') return { type: 'pass' };
  let options = planner.best(start, holes, Infinity, turns);
  // The only moves may be hop chains longer than this bot notices.
  if (!options.length) return legal[Math.floor(random() * legal.length)]!;

  if (style.careful) {
    const givesAway = (option: Option) => {
      planner.play(holes, option);
      const lost = state.pieces.some(
        (theirs, other) => other !== seat && planner.won(startPoint(state.players, other), theirs, turns),
      );
      planner.takeBack(holes, option);
      return lost;
    };
    const safe = options.filter((o) => o.cost === WON || !givesAway(o));
    if (safe.length) options = safe;
  }

  // Easy bots, and everyone near the end, only make moves that bring the end closer. That is what
  // stops a bot going back and forth.
  const home = holes.filter((h) => HOLES[h]!.point === goalPoint(state.players, seat)).length;
  if (level === 'easy' || home >= 6 || state.turns > 80 * state.players) {
    const now = weigh(start, holes, taken);
    const closer = options.filter((o) => o.cost < now - 1e-9);
    if (closer.length) options = closer;
  }

  const rival = (seat + 1) % state.players;
  const looked = style.widths.length ? options.slice(0, FIRST_MOVES) : options;
  let best = looked[0]!;
  let bestValue = Infinity;
  for (const option of looked) {
    let value = option.cost === WON ? WON * 2 : planner.follow(start, holes, option, turns);
    if (style.spoil && option.cost !== WON) {
      const theirs = [...state.pieces[rival]!];
      planner.play(holes, option);
      const [reply] = planner.best(startPoint(state.players, rival), theirs, 1, turns + 1);
      planner.takeBack(holes, option);
      if (reply) value -= style.spoil * reply.cost;
    }
    value += random() * style.slack;
    if (value < bestValue) [best, bestValue] = [option, value];
  }
  return legal.find((m) => m.type === 'move' && m.from === best.from && m.path.at(-1) === best.to)!;
}
