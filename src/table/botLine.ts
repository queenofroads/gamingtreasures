/**
 * How a table and its bot talk: the table's side of the line, and the worker's. Apart from
 * bots.ts, so that a worker does not carry the code that draws the page.
 */
import type { BotLevel } from '../games/types';
import { createRandom } from '../lib/random';

export type ChooseMove<V, M> = (view: V, level: BotLevel, random: () => number) => M;
interface Question<V> {
  view: V;
  level: BotLevel;
  seed: number;
}
type Numbered<V> = Question<V> & { id: number };
type Answer<M> = { id: number; move: M } | { id: number; error: string };

/** A worker that has not said it is ready by then never will be. */
const START_LIMIT = 5000;
/** Far longer than any bot takes, even on a slow phone. A worker that is still silent has died. */
const ANSWER_LIMIT = 30_000;

function answer<V, M>({ id, view, level, seed }: Numbered<V>, chooseMove: ChooseMove<V, M>): Answer<M> {
  try {
    return { id, move: chooseMove(view, level, createRandom(seed)) };
  } catch (error) {
    return { id, error: String(error) };
  }
}

/** The worker's side. All of a game's bot.worker.ts: `serveBot(chooseMove)`. */
export function serveBot<V, M>(chooseMove: ChooseMove<V, M>): void {
  self.onmessage = (event: MessageEvent<Numbered<V>>) => self.postMessage(answer(event.data, chooseMove));
  self.postMessage({ ready: true });
}

/**
 * The page's side. One question is open at a time, and only its own number answers it. If the
 * worker cannot start or stops answering, the page chooses for itself from then on.
 */
export function createBotLine<V, M>(start: () => Worker, chooseMove: ChooseMove<V, M>) {
  let worker: Worker | null = null;
  let broken = false;
  let last = 0;
  let open: { question: Numbered<V>; onAnswer: (move: M | null) => void } | null = null;
  let limit: ReturnType<typeof setTimeout> | undefined;

  function allow(time: number) {
    clearTimeout(limit);
    limit = setTimeout(giveUp, time);
  }

  function hear(said: Answer<M>) {
    if (said.id !== open?.question.id) return;
    const { onAnswer } = open;
    open = null;
    clearTimeout(limit);
    if ('error' in said) console.error(`The bot could not choose. ${said.error}`);
    onAnswer('error' in said ? null : said.move);
  }

  function chooseHere() {
    const asked = open;
    // After the page is drawn, as choosing may hold it up.
    if (asked) {
      requestAnimationFrame(() => setTimeout(() => open === asked && hear(answer(asked.question, chooseMove))));
    }
  }

  function end() {
    clearTimeout(limit);
    worker?.terminate();
    worker = null;
  }

  function giveUp() {
    if (broken) return;
    broken = true;
    end();
    chooseHere();
  }

  function begin(): Worker {
    const mine = start();
    // A worker that was ended may still have had something to say.
    mine.onmessage = (event: MessageEvent<Answer<M> | { ready: true }>) => {
      if (worker !== mine) return;
      if ('id' in event.data) hear(event.data);
      else if (open) allow(ANSWER_LIMIT);
    };
    mine.onerror = mine.onmessageerror = () => {
      if (worker === mine) giveUp();
    };
    return mine;
  }

  /** A worker finishes what it was asked before it looks at anything new, so a busy one is ended. */
  function drop() {
    if (open) end();
    open = null;
  }

  return {
    /** `onAnswer` gets null when the bot failed, and is not called if the question is dropped. */
    ask(question: Question<V>, onAnswer: (move: M | null) => void) {
      drop();
      open = { question: { ...question, id: ++last }, onAnswer };
      if (broken) return chooseHere();
      try {
        allow(worker ? ANSWER_LIMIT : START_LIMIT);
        worker ??= begin();
        worker.postMessage(open.question);
      } catch {
        giveUp();
      }
    },
    /** The next question starts a new worker if this one was not answered yet. */
    drop,
    close() {
      open = null;
      end();
    },
  };
}
