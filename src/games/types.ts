export type Category = 'cards' | 'board' | 'puzzles';

export interface GameInfo {
  slug: string;
  name: string;
  category: Category;
  players: string;
  aliases: string[];
  blurb: string;
  ready: boolean;
}

export interface Engine<S, M> {
  version: number;
  create(seed: number, options: unknown): S;
  legalMoves(s: S): M[];
  apply(s: S, m: M): S;
  result(s: S): 'playing' | 'won' | 'lost' | 'draw';
}

export type BotLevel = 'easy' | 'normal' | 'hard';

/** A game with more than one seat. Seat 0 is the person at the device. */
export interface TurnEngine<S, M> extends Engine<S, M> {
  /** Whose move it is. Meaningless once outcome() is not null. */
  turn(s: S): number;
  /** null while playing; the winning seats when over; an empty list for a draw. */
  outcome(s: S): { winners: number[] } | null;
}
