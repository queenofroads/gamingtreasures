import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBotLine, serveBot } from '../../src/table/botLine';

type View = { n: number };
const ask = (n: number) => ({ view: { n }, level: 'easy' as const, seed: 7 });
const double = ({ n }: View) => n * 2;

/** Stands in for a background worker and remembers what it was asked. */
class FakeWorker {
  asked: { id: number; view: View }[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessageerror: ((event: unknown) => void) | null = null;
  terminated = false;
  postMessage(question: { id: number; view: View }) {
    this.asked.push(structuredClone(question));
  }
  terminate() {
    this.terminated = true;
  }
  says(data: unknown) {
    this.onmessage!({ data });
  }
  fails() {
    this.onerror!({ preventDefault() {} });
  }
}

/** The newest one that was started. */
let worker: FakeWorker;
let started = 0;
const startAnother = () => {
  started++;
  return (worker = new FakeWorker()) as unknown as Worker;
};
const line = (chooseMove: (view: View) => number = double, start: () => Worker = startAnother) =>
  createBotLine<View, number>(start, chooseMove);

beforeEach(() => {
  started = 0;
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 16));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('questions to a bot in the background', () => {
  it('each carry a number of their own, and the answer to the last one is passed on', () => {
    const bot = line();
    const answered = vi.fn();
    bot.ask(ask(1), answered);
    worker.says({ ready: true });
    worker.says({ id: worker.asked[0]!.id, move: 'one' });
    expect(answered).toHaveBeenCalledExactlyOnceWith('one');
    bot.ask(ask(2), answered);
    expect(worker.asked[1]!.id).not.toBe(worker.asked[0]!.id);
    worker.says({ id: worker.asked[1]!.id, move: 'two' });
    expect(answered).toHaveBeenLastCalledWith('two');
  });

  it('are forgotten when a newer one is asked or the question is dropped, even by a late message', () => {
    const bot = line();
    const [first, second] = [vi.fn(), vi.fn()];
    bot.ask(ask(1), first);
    const old = worker;
    bot.ask(ask(2), second);
    old.says({ id: old.asked[0]!.id, move: 'late' });
    worker.says({ ready: true });
    bot.drop();
    worker.says({ id: worker.asked[0]!.id, move: 'later' });
    old.fails();
    vi.runAllTimers();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('do not wait for a dropped one: a busy worker is ended and the next question starts another', () => {
    const bot = line();
    const answered = vi.fn();
    bot.ask(ask(1), answered);
    worker.says({ ready: true });
    const busy = worker;
    bot.drop();
    expect(busy.terminated).toBe(true);
    expect(started).toBe(1);
    bot.ask(ask(2), answered);
    expect(started).toBe(2);
    worker.says({ ready: true });
    worker.says({ id: worker.asked[0]!.id, move: 'two' });
    expect(answered).toHaveBeenCalledExactlyOnceWith('two');
  });

  it('keep the same worker once it has answered', () => {
    const bot = line();
    for (const n of [1, 2]) {
      bot.ask(ask(n), vi.fn());
      worker.says({ id: worker.asked.at(-1)!.id, move: 'one' });
      bot.drop();
    }
    vi.runAllTimers();
    expect(started).toBe(1);
    expect(worker.terminated).toBe(false);
  });

  it('take one answer each', () => {
    const answered = vi.fn();
    line().ask(ask(1), answered);
    const { id } = worker.asked[0]!;
    worker.says({ id, move: 'one' });
    worker.says({ id, move: 'again' });
    expect(answered).toHaveBeenCalledOnce();
  });

  it('are answered with null when the bot fails', () => {
    const answered = vi.fn();
    line().ask(ask(1), answered);
    worker.says({ id: worker.asked[0]!.id, error: 'Error: no idea' });
    expect(answered).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('end with the line', () => {
    const bot = line();
    const answered = vi.fn();
    bot.ask(ask(1), answered);
    bot.close();
    expect(worker.terminated).toBe(true);
    worker.says({ id: worker.asked[0]!.id, move: 'late' });
    vi.runAllTimers();
    expect(answered).not.toHaveBeenCalled();
  });
});

describe('without a working worker the page answers', () => {
  const refuses = () => {
    throw new DOMException('no workers here', 'SecurityError');
  };

  it('when it cannot be made, but only after the page is drawn', () => {
    const answered = vi.fn();
    line(double, refuses).ask(ask(4), answered);
    expect(answered).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(answered).toHaveBeenCalledExactlyOnceWith(8);
  });

  it('when it reports that it failed to load, from then on', () => {
    const bot = line();
    const answered = vi.fn();
    bot.ask(ask(4), answered);
    worker.fails();
    vi.runAllTimers();
    expect(answered).toHaveBeenCalledExactlyOnceWith(8);
    bot.ask(ask(5), answered);
    vi.runAllTimers();
    expect(answered).toHaveBeenLastCalledWith(10);
    expect(started).toBe(1);
  });

  it('when it never says that it is ready', () => {
    const answered = vi.fn();
    line().ask(ask(4), answered);
    vi.runAllTimers();
    expect(answered).toHaveBeenCalledExactlyOnceWith(8);
    expect(worker.terminated).toBe(true);
  });

  it('when a worker that was ready goes silent, though it may take its time', () => {
    const bot = line();
    const answered = vi.fn();
    bot.ask(ask(4), answered);
    worker.says({ ready: true });
    vi.advanceTimersByTime(25_000);
    expect(answered).not.toHaveBeenCalled();
    worker.says({ id: worker.asked[0]!.id, move: 'slow' });
    expect(answered).toHaveBeenCalledExactlyOnceWith('slow');

    // The limit is for one question, not for all of them together.
    vi.advanceTimersByTime(60_000);
    bot.ask(ask(5), answered);
    vi.advanceTimersByTime(25_000);
    expect(answered).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10_000);
    expect(answered).toHaveBeenLastCalledWith(10);
    expect(worker.terminated).toBe(true);
    bot.ask(ask(6), answered);
    vi.runAllTimers();
    expect(answered).toHaveBeenLastCalledWith(12);
    expect(started).toBe(1);
  });

  it('and drops the question in the same way', () => {
    const bot = line(double, refuses);
    const answered = vi.fn();
    bot.ask(ask(4), answered);
    bot.drop();
    vi.runAllTimers();
    expect(answered).not.toHaveBeenCalled();
  });

  it('and a bot that fails there gives null as well', () => {
    const answered = vi.fn();
    const broken = () => {
      throw new Error('no idea');
    };
    line(broken, refuses).ask(ask(4), answered);
    vi.runAllTimers();
    expect(answered).toHaveBeenCalledExactlyOnceWith(null);
  });
});

describe("the worker's side", () => {
  it('says it is ready, then answers each question by number, with the same chance for the same seed', () => {
    const said: any[] = [];
    const self = { onmessage: null as any, postMessage: (data: unknown) => said.push(data) };
    vi.stubGlobal('self', self);
    serveBot(({ n }: View, level, random) => {
      if (n < 0) throw new Error('no idea');
      return [n, level, random()];
    });
    expect(said).toEqual([{ ready: true }]);
    for (const id of [3, 4]) self.onmessage({ data: { id, ...ask(1) } });
    expect(said[1]).toEqual({ id: 3, move: [1, 'easy', expect.any(Number)] });
    expect(said[2]).toEqual({ id: 4, move: said[1].move });
    self.onmessage({ data: { id: 5, ...ask(-1) } });
    expect(said[3]).toEqual({ id: 5, error: 'Error: no idea' });
  });
});
