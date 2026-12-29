/** Looking ahead for the two-player board games, limited by positions, never by the clock. */

/** A board the search plays on directly. Scores are from the side of the player to move. */
export interface SearchBoard<M> {
  /**
   * Moves worth trying, likely best first, in an order that depends only on the position.
   * May include moves that `make` refuses.
   */
  moves(): M[];
  /** The moves that must be followed past the last step before `score` can be trusted. */
  captures(): M[];
  /** True when the player must choose from `captures`, so standing still is not a choice. */
  mustCapture: boolean;
  /** Plays a move. Returns false, with nothing changed, when it is not legal. */
  make(move: M): boolean;
  unmake(): void;
  /** Already decided by the last move: LOST, a draw as 0, or null when play goes on. */
  decided(): number | null;
  /** The value of having no legal move: LOST or 0. */
  stuck(): number;
  score(): number;
  /** True when the player to move is under attack and should be given one step more. */
  threatened(): boolean;
  /** A number that tells positions apart. */
  key(): number;
}

export interface Effort {
  /** Turns to look ahead. */
  depth: number;
  /** Positions to look at before settling for the best answer so far. */
  positions: number;
  /** Moves this close to the best may be played instead. */
  spread: number;
  /** Whether to follow captures past the last step. Off means simply not noticing them. */
  settle: boolean;
}

/** Losing now. A loss further away scores one better for every turn it takes. */
export const LOST = -1_000_000;
const DECIDED = -LOST - 1000;
const MAX_PLY = 60;
const CAPTURE_STEPS = 8;

const enum Bound {
  Exact,
  AtLeast,
  AtMost,
}

interface Known {
  depth: number;
  score: number;
  bound: Bound;
  /** Place of the best move in `moves()`. */
  best: number;
}

class OutOfPositions extends Error {}

/** Results are kept as seen from their own position, so a forced win keeps its true length. */
const toStored = (score: number, ply: number) =>
  score >= DECIDED ? score + ply : score <= -DECIDED ? score - ply : score;
const fromStored = (score: number, ply: number) =>
  score >= DECIDED ? score - ply : score <= -DECIDED ? score + ply : score;

/** Picks a legal move, or null when there is none. The board is left in an unknown position. */
export function search<M>(board: SearchBoard<M>, effort: Effort, random: () => number): M | null {
  let seen = 0;
  let limit = Infinity;
  const known = new Map<number, Known>();

  function settle(alpha: number, beta: number, ply: number, steps: number): number {
    if (++seen > limit) throw new OutOfPositions();
    // Only the first step gets here past the allowance: it may not give up, so it stops looking.
    const canFollow = effort.settle && steps > 0 && seen <= effort.positions;
    const captures = canFollow ? board.captures() : [];
    let best = LOST + ply;
    if (!captures.length || !board.mustCapture) {
      best = board.score();
      if (best >= beta) return best;
    }
    for (const move of captures) {
      if (!board.make(move)) continue;
      const decided = board.decided();
      const score =
        decided === null
          ? -settle(-beta, -Math.max(alpha, best), ply + 1, steps - 1)
          : -fromStored(decided, ply + 1);
      board.unmake();
      if (score > best) best = score;
      if (best >= beta) break;
    }
    return best;
  }

  function look(depth: number, alpha: number, beta: number, ply: number): number {
    const decided = board.decided();
    if (decided !== null) return fromStored(decided, ply);
    if (depth <= 0) {
      if (!effort.settle || ply >= MAX_PLY || !board.threatened()) {
        return settle(alpha, beta, ply, CAPTURE_STEPS);
      }
      depth = 1;
    }
    if (++seen > limit) throw new OutOfPositions();

    const key = board.key();
    const old = known.get(key);
    if (old && old.depth >= depth) {
      const score = fromStored(old.score, ply);
      if (
        old.bound === Bound.Exact ||
        (old.bound === Bound.AtLeast && score >= beta) ||
        (old.bound === Bound.AtMost && score <= alpha)
      ) {
        return score;
      }
    }

    const moves = board.moves();
    const favourite = old?.best ?? 0;
    let best = -Infinity;
    let bestAt = favourite;
    let floor = alpha;
    for (let i = 0; i < moves.length; i++) {
      // The favourite goes first and the ones before it shift along by one.
      const at = i === 0 ? favourite : i <= favourite ? i - 1 : i;
      if (!board.make(moves[at]!)) continue;
      const score = -look(depth - 1, -beta, -floor, ply + 1);
      board.unmake();
      if (score > best) {
        best = score;
        bestAt = at;
      }
      if (best > floor) floor = best;
      if (floor >= beta) break;
    }
    if (best === -Infinity) return fromStored(board.stuck(), ply);
    known.set(key, {
      depth,
      score: toStored(best, ply),
      bound: best >= beta ? Bound.AtLeast : best <= alpha ? Bound.AtMost : Bound.Exact,
      best: bestAt,
    });
    return best;
  }

  let choices = board
    .moves()
    .filter((move) => board.make(move) && (board.unmake(), true))
    .map((move) => ({ move, score: 0 }));
  if (choices.length < 2) return choices[0]?.move ?? null;

  const scored = (depth: number) => {
    let best = -Infinity;
    return choices
      .map(({ move }) => {
        board.make(move);
        // Moves within the spread of the best need their true score, not just "worse".
        const score = -look(depth - 1, -Infinity, -(best - effort.spread - 1), 1);
        board.unmake();
        best = Math.max(best, score);
        return { move, score };
      })
      .sort((a, b) => b.score - a.score);
  };

  // The first step is never cut off, so there is always an answer.
  choices = scored(1);
  limit = effort.positions;
  try {
    for (let depth = 2; depth <= effort.depth; depth++) {
      if (Math.abs(choices[0]!.score) >= DECIDED) break;
      choices = scored(depth);
    }
  } catch (error) {
    if (!(error instanceof OutOfPositions)) throw error;
  }

  // A forced win or loss is settled: take the shortest or the longest way.
  const top = choices[0]!.score;
  const spread = Math.abs(top) >= DECIDED ? 0 : effort.spread;
  let pick = choices[0]!.move;
  let highest = -Infinity;
  for (const { move, score } of choices) {
    if (score < top - spread) break;
    const value = score + random() * (spread + 1);
    if (value > highest) {
      highest = value;
      pick = move;
    }
  }
  return pick;
}
