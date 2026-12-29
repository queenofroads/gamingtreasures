import { describe, expect, it } from 'vitest';
import { positionBefore } from '../../src/table/useGame';

/** A position is the list of moves that led to it; the person moves on even turns. */
type S = readonly number[];
const personsTurn = (s: S) => s.length % 2 === 0;
const shorter = (s: S): S | null => (s.length ? s.slice(0, -1) : null);

describe('where Undo goes', () => {
  it('goes back one position when every one is a stop', () => {
    const past: S[] = [[], [1], [1, 2]];
    expect(positionBefore([1, 2, 3], past, { undoStop: () => true })).toEqual({ state: [1, 2], past: [[], [1]] });
  });

  it('passes over positions that are not a stop', () => {
    const past: S[] = [[], [1]];
    expect(positionBefore([1, 2], past, { undoStop: personsTurn })).toEqual({ state: [], past: [] });
    // While a bot is thinking there is one move to take back, not two.
    expect(positionBefore([1], [[]], { undoStop: personsTurn })).toEqual({ state: [], past: [] });
  });

  it('goes nowhere without a stop to go to, or when Undo is not offered', () => {
    expect(positionBefore([], [], { undoStop: () => true })).toBeNull();
    expect(positionBefore([1, 2], [[1]], { undoStop: personsTurn })).toBeNull();
    expect(positionBefore([1], [[]], {})).toBeNull();
    expect(positionBefore([1], [[]], { takeBack: shorter })).toBeNull();
  });

  it('works from the position alone with takeBack, as after a reload', () => {
    const rules = { undoStop: personsTurn, takeBack: shorter };
    expect(positionBefore([1, 2, 3], [], rules)).toEqual({ state: [1, 2], past: [] });
    expect(positionBefore([1, 2], [], rules)).toEqual({ state: [], past: [] });
    expect(positionBefore([], [], rules)).toBeNull();
  });

  it('ends when takeBack only repeats the first position, as the board engines do', () => {
    // The bot opens, so the first position is not a stop.
    const rules = { undoStop: (s: S) => s.length % 2 === 1, takeBack: (s: S) => s.slice(0, -1) };
    expect(positionBefore([1], [], rules)).toBeNull();
    expect(positionBefore([1, 2], [], rules)).toEqual({ state: [1], past: [] });
  });
});
