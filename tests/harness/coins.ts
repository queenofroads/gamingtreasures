/**
 * A test game: take one to three coins from a heap, and whoever takes the last one wins. Its bot
 * can be told to misbehave.
 */
import type { BotLevel, TurnEngine } from '../../src/games/types';

export type Trick = 'none' | 'slow' | 'throws' | 'illegal' | 'nonsense';
export interface CoinsOptions {
  seats: number;
  day: number;
}
export interface CoinsState extends CoinsOptions {
  heap: number;
  /** Every number taken, in order. 0 agrees to a draw. */
  taken: number[];
}
export interface CoinsView {
  left: number;
  trick: Trick;
}

const left = (s: CoinsState) => s.heap - s.taken.reduce((sum, n) => sum + n, 0);
const turn = (s: CoinsState) => s.taken.length % s.seats;
const outcome = (s: CoinsState) =>
  s.taken.at(-1) === 0
    ? { winners: [] }
    : left(s) > 0
      ? null
      : { winners: [(s.taken.length - 1) % s.seats] };

export const coins: TurnEngine<CoinsState, number> = {
  version: 1,
  create: (seed, options) => ({ ...(options as CoinsOptions), heap: 9 + (seed % 5), taken: [] }),
  legalMoves: (s) => (outcome(s) ? [] : [1, 2, 3, 0].filter((n) => n <= left(s))),
  apply: (s, n) => (coins.legalMoves(s).includes(n) ? { ...s, taken: [...s.taken, n] } : s),
  result: (s) => {
    const over = outcome(s);
    return !over ? 'playing' : !over.winners.length ? 'draw' : over.winners[0] === 0 ? 'won' : 'lost';
  },
  turn,
  outcome,
};

export const coinsLeft = left;
export const isCoinsState = (d: unknown): d is CoinsState =>
  typeof d === 'object' && d !== null && Array.isArray((d as CoinsState).taken);

/** Wins whenever it can. Marks the page when it runs there and not in a worker. */
export function chooseMove({ left, trick }: CoinsView, _level: BotLevel, _random: () => number): number {
  if (typeof document !== 'undefined') document.documentElement.dataset.botRanHere = '';
  if (trick === 'throws') throw new Error('This bot has no idea.');
  if (trick === 'illegal') return 99;
  if (trick === 'nonsense') return { type: 'nothing' } as unknown as number;
  if (trick === 'slow') for (const end = Date.now() + 1500; Date.now() < end; );
  return left % 4 || 1;
}
