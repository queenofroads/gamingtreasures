/**
 * One game being played: its position, saving, Undo, newer progress from another page, counting
 * and what a screen reader hears. It knows no game's rules and draws nothing.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Engine } from '../games/types';
import {
  clearGame,
  getStats,
  loadGame,
  recordResult,
  saveGame,
  watchSave,
  type Stats,
} from '../lib/storage';

export type Result = ReturnType<Engine<unknown, unknown>['result']>;

/**
 * `deal` is a new game, whoever asked for it. `pickup` is newer progress that another page saved.
 * `before` is null when the page has only just opened.
 */
export interface Change<S> {
  kind: 'load' | 'deal' | 'move' | 'undo' | 'pickup';
  before: S | null;
  after: S;
}

/** The newest config always counts, so it may be written afresh at every drawing. */
export interface GameConfig<S, M> {
  slug: string;
  engine: Engine<S, M>;
  isState: (d: unknown) => d is S;
  /** Read at every new deal, so a changed setting starts with the next one. */
  options: () => unknown;
  /** False for an untouched deal, which is neither saved nor counted. */
  started: (s: S) => boolean;
  /**
   * What a screen reader hears after a move. How a counted game ended, such as "You lost.", is said
   * after it; the text may be empty.
   */
  describe: (before: S, move: M, after: S) => string;
  /** True for a card game, which is dealt. Any other game is started. */
  cards?: boolean;
  /** Left out: no Undo. Otherwise true for a position Undo may stop at, such as the person's own turn. */
  undoStop?: (s: S) => boolean;
  /**
   * The position one move earlier, or null at the first, for an engine that can tell from the
   * position alone. Undo then also works after a reload.
   */
  takeBack?: (s: S) => S | null;
  /** False when the result is nobody's to count, as with two people on one device. */
  counts?: (s: S) => boolean;
  /**
   * The finished game stays saved and is shown again, as the daily word needs. A `?seed=` in the
   * address is ignored, so the day's game cannot be played and counted twice.
   */
  keepFinished?: boolean;
  /**
   * True for a save whose time has passed, such as an earlier day's word. It is dropped as if
   * New game had been pressed, and a new game takes its place without a message.
   */
  outOfDate?: (s: S) => boolean;
  /**
   * Before the page is drawn: the place to clear a selection, stop a drag and plan movement. Not to
   * speak: `say()` in here is lost, as every change but a load is followed by words of its own.
   */
  onChange?: (change: Change<S>) => void;
}

export interface Game<S, M> {
  /** null until the page has loaded. */
  state: S | null;
  /** The truth between two drawings: two taps can arrive before the page is drawn again. */
  live: () => S | null;
  result: Result;
  /** Set when a counted game ends. */
  stats: Stats | null;
  /** For End's `quiet`: true for a kept game that was over before the page was opened. */
  reopened: boolean;
  /** Why a save could not be used, gone after the first move. */
  notice: string | null;
  canUndo: boolean;
  /** False when the rules forbid it, and once the game is over. */
  play: (move: M) => boolean;
  undo: () => void;
  /** Starts a new game at once. An unfinished one counts as played. */
  deal: () => void;
  say: (text: string) => void;
  spoken: string;
  /** For Frame: whether to show Undo. */
  offersUndo: boolean;
  /** For Frame: true while there is progress to lose, so New game must ask. */
  unfinished: () => boolean;
  /** For Frame: goes up with each game put on the table, but not with a move or an undo. */
  round: number;
  /** For Frame: how this game speaks of a new one. */
  words: Words;
}

interface Words {
  question: string;
  confirm: string;
  begun: string;
  discarded: string;
}
const DEALT: Words = {
  question: 'Bury this game and deal a new one?',
  confirm: 'Deal a new one',
  begun: 'New game dealt.',
  discarded: "Your old game couldn't be opened, so here's a fresh deal.",
};
const STARTED: Words = {
  question: 'Bury this game and start a new one?',
  confirm: 'Start a new one',
  begun: 'New game started.',
  discarded: "Your old game couldn't be opened, so here's a new one.",
};
const NEWER =
  "This page is out of date and can't open your saved game. Reload to try again. Games played here won't be saved.";

const ENDINGS = { won: 'You won.', lost: 'You lost.', draw: 'It is a draw.' };

/** The `?seed=` in the address, or null when there is none or it is not a whole number. */
function seedInAddress(): number | null {
  const text = new URLSearchParams(location.search).get('seed') ?? '';
  return /^\d{1,10}$/.test(text) && Number(text) < 2 ** 32 ? Number(text) : null;
}
/** Once a deal is being played its save brings it back, which a seed in the address would prevent. */
function forgetSeed() {
  const url = new URL(location.href);
  if (!url.searchParams.has('seed')) return;
  url.searchParams.delete('seed');
  history.replaceState(history.state, '', url);
}
export const anySeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Where Undo leads and what lies before that, or null when there is nowhere to go. */
export function positionBefore<S>(
  state: S,
  past: readonly S[],
  { undoStop, takeBack }: Pick<GameConfig<S, never>, 'undoStop' | 'takeBack'>,
): { state: S; past: readonly S[] } | null {
  if (!undoStop) return null;
  if (!takeBack) {
    const at = past.findLastIndex(undoStop);
    return at < 0 ? null : { state: past[at]!, past: past.slice(0, at) };
  }
  for (let now = state; ; ) {
    const earlier = takeBack(now);
    // The board engines answer the first position with itself, and only an equal one at that.
    if (earlier === null || JSON.stringify(earlier) === JSON.stringify(now)) return null;
    if (undoStop(earlier)) return { state: earlier, past: [] };
    now = earlier;
  }
}

interface View<S> {
  state: S;
  /** Every earlier position, for Undo. */
  past: readonly S[];
  notice: string | null;
  stats: Stats | null;
  round: number;
  reopened: boolean;
}

export function useGame<S, M>(config: GameConfig<S, M>): Game<S, M> {
  const latest = useRef(config);
  latest.current = config;
  // `live` is the truth; `view` is what is drawn.
  const live = useRef<View<S> | null>(null);
  const [view, setView] = useState<View<S> | null>(null);
  const [spoken, setSpoken] = useState('');

  const words = config.cards ? DEALT : STARTED;
  const isOver = (s: S) => latest.current.engine.result(s) !== 'playing';
  const isCounted = (s: S) => latest.current.counts?.(s) ?? true;

  function show(kind: Change<S>['kind'], patch: Partial<View<S>> & { state: S }) {
    const before = live.current;
    const added = kind === 'move' || kind === 'undo' ? 0 : 1;
    live.current = {
      past: [],
      notice: null,
      stats: null,
      ...patch,
      round: (before?.round ?? 0) + added,
      reopened: kind === 'load' && isOver(patch.state),
    };
    latest.current.onChange?.({ kind, before: before?.state ?? null, after: patch.state });
    setView(live.current);
  }
  /** A repeated sentence is only read out again when the text differs. */
  const say = (text: string) => setSpoken((old) => (old === text ? `${text}\u00a0` : text));

  const create = (seed: number): S => {
    const { engine, options } = latest.current;
    return engine.create(seed, options());
  };

  /** A game is being left for good. */
  function leave(state: S) {
    const { slug, engine, started } = latest.current;
    if (!started(state)) return;
    if (!isOver(state) && isCounted(state)) recordResult(slug, false);
    clearGame(slug, engine.version);
  }

  /** The saved game if it belongs on the table, and what to say when it cannot be used. */
  function load(): { state: S | null; notice: string | null } {
    const { slug, engine, isState, keepFinished, outOfDate } = latest.current;
    const saved = loadGame(slug, engine.version, isState);
    if (saved.status !== 'ok') {
      return { state: null, notice: saved.status === 'none' ? null : saved.status === 'newer' ? NEWER : words.discarded };
    }
    if (outOfDate?.(saved.data)) leave(saved.data);
    else if (keepFinished || !isOver(saved.data)) return { state: saved.data, notice: null };
    return { state: null, notice: null };
  }

  /** A finished game that is shown again was counted when it ended. */
  const oldStats = (state: S) =>
    isOver(state) && isCounted(state) ? getStats(latest.current.slug) : null;

  /** Another page has saved, finished or dropped this game, so what is on the table is out of date. */
  function pickUp() {
    const { state: newer, notice } = load();
    const { state } = live.current!;
    // A finished game or an untouched deal is not in anyone's way.
    if (!newer && (isOver(state) || !latest.current.started(state))) return;
    forgetSeed();
    if (newer) show('pickup', { state: newer, stats: oldStats(newer) });
    else show('deal', { state: create(anySeed()), notice });
    say(newer ? 'Your latest game is on the table.' : `That game has ended. ${words.begun}`);
  }

  useLayoutEffect(() => {
    const seed = config.keepFinished ? null : seedInAddress();
    const saved = seed === null ? load() : null;
    if (saved?.state) show('load', { state: saved.state, stats: oldStats(saved.state) });
    else show('deal', { state: create(seed ?? anySeed()), notice: saved?.notice ?? null });
    return watchSave(config.slug, config.engine.version, pickUp);
  }, []);

  /** Makes a move, saves it and says it. */
  function play(move: M): boolean {
    const { slug, engine, started, describe, keepFinished } = latest.current;
    if (!live.current || isOver(live.current.state)) return false;
    const { state, past } = live.current;
    const next = engine.apply(state, move);
    if (next === state) return false;
    forgetSeed();

    const over = isOver(next);
    const counted = over && isCounted(next);
    const result = engine.result(next);
    if (over && !keepFinished) clearGame(slug, engine.version);
    else if (started(next)) saveGame(slug, engine.version, next, over);
    show('move', {
      state: next,
      past: over ? [] : [...past, state],
      stats: counted ? recordResult(slug, result === 'won') : null,
    });
    const ending = counted && result !== 'playing' ? ENDINGS[result] : '';
    say(`${describe(state, move, next)} ${ending}`.trim());
    return true;
  }

  const earlier = ({ state, past }: View<S>) =>
    isOver(state) ? null : positionBefore(state, past, latest.current);

  // Once per position, as takeBack may play a long game through again.
  const canUndo = useMemo(() => !!view && !!earlier(view), [view]);

  function undo() {
    const to = live.current && earlier(live.current);
    if (!to) return;
    const { slug, engine, started } = latest.current;
    // An untouched deal is not a game to come back to.
    if (started(to.state)) saveGame(slug, engine.version, to.state, isOver(to.state));
    else clearGame(slug, engine.version);
    show('undo', { ...to, notice: live.current!.notice });
    say('Move undone.');
  }

  function deal() {
    if (!live.current) return;
    leave(live.current.state);
    forgetSeed();
    show('deal', { state: create(anySeed()) });
    say(words.begun);
  }

  return {
    state: view?.state ?? null,
    live: () => live.current?.state ?? null,
    result: view ? config.engine.result(view.state) : 'playing',
    stats: view?.stats ?? null,
    reopened: view?.reopened ?? false,
    notice: view?.notice ?? null,
    canUndo,
    play,
    undo,
    deal,
    say,
    spoken,
    offersUndo: !!config.undoStop,
    unfinished: () => {
      const state = live.current?.state;
      return !!state && config.started(state) && !isOver(state);
    },
    round: view?.round ?? 0,
    words,
  };
}
