import { describe, expect, it } from 'vitest';
import * as checkers from '../../src/games/checkers/engine';
import * as chess from '../../src/games/chess/engine';
import * as chinese from '../../src/games/chinese-checkers/engine';
import * as four from '../../src/games/four-in-a-row/engine';
import type { TurnEngine } from '../../src/games/types';
import { withPeople } from '../../src/table/people';

interface Rules {
  engine: TurnEngine<any, any>;
  isState: (d: unknown) => d is any;
  takeBack?: (s: any) => any;
}
const GAMES: Record<string, Rules> = {
  'Four in a Row': { engine: four.fourInARow, isState: four.isFourInARowState, takeBack: four.takeBack },
  Checkers: { engine: checkers.checkers, isState: checkers.isCheckersState, takeBack: checkers.takeBack },
  Chess: { engine: chess.chess, isState: chess.isChessState, takeBack: chess.takeBack },
  'Chinese Checkers': { engine: chinese.chineseCheckers, isState: chinese.isChineseCheckersState },
};

describe.each(Object.entries(GAMES))('who plays %s', (_name, rules) => {
  const { engine, isState, takeBack } = withPeople(rules);
  const next = (s: any) => engine.apply(s, engine.legalMoves(s)[0]!);

  it.each([true, false])('is fixed at the deal and stays through moves, Undo and a save (people: %s)', (people) => {
    const dealt = engine.create(1, { people, first: 1 });
    expect(dealt).toEqual({ ...rules.engine.create(1, { first: 1 }), people });
    const later = next(next(dealt));
    expect(later.people).toBe(people);
    const saved: unknown = JSON.parse(JSON.stringify(later));
    expect(isState(saved)).toBe(true);
    if (!takeBack) return;
    expect(takeBack(later)).toEqual(next(dealt));
    // Undo knows the first position by its equal text.
    const first = takeBack(next(dealt))!;
    expect(first).toEqual(dealt);
    expect(JSON.stringify(takeBack(first))).toBe(JSON.stringify(first));
  });

  it('is against bots unless people are asked for', () => {
    expect(engine.create(1, undefined).people).toBe(false);
    expect(engine.create(1, { people: 'yes' }).people).toBe(false);
  });

  it('leaves the rules alone', () => {
    const dealt = engine.create(1, { people: true });
    expect(engine.apply(dealt, {})).toBe(dealt);
    expect(engine.version).toBe(rules.engine.version);
    expect(engine.turn(dealt)).toBe(rules.engine.turn(dealt));
    expect(engine.result(dealt)).toBe('playing');
  });

  it('must be known in a save', () => {
    const { people, ...rest } = engine.create(1, { people: true });
    expect(people).toBe(true);
    expect(isState(rest)).toBe(false);
    expect(isState({ ...rest, people: 1 })).toBe(false);
    expect(isState({ people: true })).toBe(false);
    expect(isState(null)).toBe(false);
  });
});
