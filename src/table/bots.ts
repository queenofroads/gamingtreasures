/** Computer players. They choose in a background worker, so the page never freezes. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { BotLevel, TurnEngine } from '../games/types';
import { createBotLine, type ChooseMove } from './botLine';
import { anySeed, type Game } from './useGame';

/** How long a bot seems to think, in milliseconds. A slower answer is played when it comes. */
const PAUSE = 700;

interface BotConfig<S, M, V> {
  game: Game<S, M>;
  engine: TurnEngine<S, M>;
  /**
   * Must not depend on a setting, which can change in the middle of a game. Where people can share
   * the device the position knows it: see people.ts.
   */
  isBot: (seat: number, s: S) => boolean;
  viewFor: (s: S, seat: number) => V;
  level?: () => BotLevel;
  chooseMove: ChooseMove<V, M>;
  /** `() => new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' })`, in full so that the build finds the file. */
  worker: () => Worker;
  /** Milliseconds, for a position that needs longer or shorter than usual. */
  pause?: (s: S) => number;
}

/** Plays the bots' turns. Returns the seat of the bot that is thinking, or null. */
export function useBots<S, M, V>(config: BotConfig<S, M, V>): number | null {
  const latest = useRef(config);
  latest.current = config;
  const line = useRef<ReturnType<typeof createBotLine<V, M>> | null>(null);
  const shown = usePageShown();

  const { state, result } = config.game;
  const turn = state && result === 'playing' ? config.engine.turn(state) : null;
  const bot = turn !== null && config.isBot(turn, state!) ? turn : null;

  // Not remade with each drawing, as it holds the worker.
  useEffect(() => () => line.current?.close(), []);

  useEffect(() => {
    // A game open in two tabs has its bots played by the one that is looked at.
    if (state === null || bot === null || !shown) return;
    const { viewFor, level, pause } = latest.current;
    const due = performance.now() + (pause?.(state) ?? PAUSE);
    let timer = 0;

    line.current ??= createBotLine<V, M>(
      () => latest.current.worker(),
      (...question) => latest.current.chooseMove(...question),
    );
    line.current.ask({ view: viewFor(state, bot), level: level?.() ?? 'normal', seed: anySeed() }, (move) => {
      timer = window.setTimeout(() => {
        const { game, engine } = latest.current;
        // The game may have moved on without having been drawn yet.
        if (game.live() !== state) return;
        game.play(move !== null && allows(engine, state, move) ? move : engine.legalMoves(state)[0]!);
      }, due - performance.now());
    });
    return () => {
      line.current!.drop();
      clearTimeout(timer);
    };
  }, [state, bot, shown]);

  return bot;
}

/** An odd answer may even make the rules throw. */
function allows<S, M>(engine: TurnEngine<S, M>, state: S, move: M): boolean {
  try {
    if (engine.apply(state, move) !== state) return true;
  } catch {
    // Not a move at all.
  }
  console.error('The bot chose a move that is not allowed.', move);
  return false;
}

function usePageShown(): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const look = () => setShown(document.visibilityState === 'visible');
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return shown;
}
