/**
 * For a game that can be played against bots or by people sharing the device. Who is playing is
 * chosen at the deal and is part of the position from then on, so it is saved and picked up with the
 * game, and a changed setting starts with the next one.
 */
import type { TurnEngine } from '../games/types';

export type WithPeople<S> = S & {
  /** True when every seat is a person, false when seats 1 and up are bots. */
  people: boolean;
};

interface Rules<S, M> {
  engine: TurnEngine<S, M>;
  isState: (d: unknown) => d is S;
  takeBack?: (s: S) => S | null;
}

/**
 * Give useGame and useBots what this returns in place of the game's own. `create` takes
 * `people: true` among the engine's options. Then ask the position, never the setting, who plays.
 */
export function withPeople<S extends object, M>({ engine, isState, takeBack }: Rules<S, M>) {
  const seat = (s: S, people: boolean): WithPeople<S> => ({ ...s, people });
  return {
    engine: {
      ...engine,
      create: (seed, options) =>
        seat(engine.create(seed, options), (options as { people?: unknown } | null | undefined)?.people === true),
      apply(s, move) {
        const next = engine.apply(s, move);
        return next === s ? s : seat(next, s.people);
      },
    } satisfies TurnEngine<WithPeople<S>, M> as TurnEngine<WithPeople<S>, M>,
    isState: (d: unknown): d is WithPeople<S> =>
      isState(d) && typeof (d as { people?: unknown }).people === 'boolean',
    /** Undefined for a game without one, so that Undo works from memory. */
    takeBack:
      takeBack &&
      ((s: WithPeople<S>): WithPeople<S> | null => {
        const earlier = takeBack(s);
        return earlier && seat(earlier, s.people);
      }),
  };
}
