import { useState } from 'preact/hooks';
import { useBots } from '../../src/table/bots';
import Choice, { readChoice, useChoice } from '../../src/table/Choice';
import End from '../../src/table/End';
import Frame from '../../src/table/Frame';
import { withPeople, type WithPeople } from '../../src/table/people';
import Seats from '../../src/table/Seats';
import { useGame } from '../../src/table/useGame';
import { chooseMove, coins, coinsLeft, isCoinsState, type CoinsState, type Trick } from './coins';

/** The address says how the game is set up, as in /?seats=3&trick=throws&undo=state. */
const setting = (name: string, fallback: string) =>
  typeof location === 'undefined' ? fallback : (new URLSearchParams(location.search).get(name) ?? fallback);

const WORKERS: Record<string, () => Worker> = {
  good: () => new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' }),
  missing: () => new Worker('/no-such-file.js', { type: 'module' }),
  silent: () => new Worker(URL.createObjectURL(new Blob(['// says nothing']))),
  refused: () => {
    throw new DOMException('No workers here.', 'SecurityError');
  },
};
const { engine, isState, takeBack } = withPeople<CoinsState, number>({
  engine: coins,
  isState: isCoinsState,
  takeBack: (s) => ({ ...s, taken: s.taken.slice(0, -1) }),
});
const isBot = (seat: number, s: WithPeople<CoinsState>) => !s.people && seat > 0;
const HEADINGS = { won: 'You found the treasure!', lost: 'The bot got there first.', draw: 'A fair share each.' };

const PLAYERS_KEY = 'coins:players';
const PLAYERS = ['bots', 'people'] as const;
const players = () => [PLAYERS_KEY, PLAYERS, setting('people', '') ? 'people' : 'bots'] as const;

function Settings() {
  const [value, choose] = useChoice<(typeof PLAYERS)[number]>(...players());
  return (
    <Choice
      legend="Who plays"
      value={value}
      onChange={choose}
      options={[
        { value: 'bots', label: 'Bots', note: 'From the next game.' },
        { value: 'people', label: 'People', note: 'On this device, from the next game.' },
      ]}
    />
  );
}

export default function Coins() {
  // Leaving the table without leaving the page, as nothing but a test can.
  const [gone, setGone] = useState(false);
  return (
    <>
      {!gone && <Table />}
      <button type="button" onClick={() => setGone(true)}>
        Leave
      </button>
    </>
  );
}

function Table() {
  const day = Number(setting('day', '1'));
  const undo = setting('undo', 'memory');
  const [changes, setChanges] = useState<string[]>([]);
  const game = useGame<WithPeople<CoinsState>, number>({
    slug: 'coins',
    engine,
    isState,
    options: () => ({
      seats: Number(setting('seats', '2')),
      day,
      people: readChoice(...players()) === 'people',
    }),
    started: (s) => s.taken.length > 0,
    describe: (before, n) => `Seat ${coins.turn(before)} took ${n}.`,
    undoStop: undo === 'none' ? undefined : (s) => s.people || coins.turn(s) === 0,
    takeBack: undo === 'state' ? takeBack : undefined,
    counts: (s) => !s.people,
    keepFinished: setting('keep', '') !== '',
    outOfDate: (s) => s.day !== day,
    onChange: ({ kind }) => setChanges((old) => [...old, kind]),
  });
  const { state } = game;
  const thinking = useBots({
    game,
    engine,
    isBot,
    viewFor: (s) => ({ left: coinsLeft(s), trick: setting('trick', 'none') as Trick }),
    chooseMove,
    worker: WORKERS[setting('worker', 'good')]!,
  });

  /** A tap may come before the page has shown that it is a bot's turn. */
  function tap(n: number) {
    const now = game.live()!;
    if (!isBot(coins.turn(now), now)) game.play(n);
  }

  return (
    <Frame title={setting('title', 'Coins')} class="coins" game={game} settings={setting('settings', '') && <Settings />}>
      <div class="board">
        {state && (
          <>
            <Seats
              seats={Array.from({ length: state.seats }, (_, seat) => ({
                name: seat ? `Pip ${seat}` : 'You',
                line: `${state.taken.filter((_, i) => i % state.seats === seat).reduce((a, b) => a + b, 0)} coins`,
              }))}
              turn={game.result === 'playing' ? coins.turn(state) : null}
              thinking={thinking}
            />
            <p data-changes={changes.join(' ')} data-taken={state.taken.join(' ')}>
              {coinsLeft(state)} left on day {state.day}
            </p>
            {game.result === 'playing' ? (
              [1, 2, 3, 0].map((n) => (
                <button key={n} type="button" onClick={() => tap(n)}>
                  {n ? `Take ${n}` : 'Call it a draw'}
                </button>
              ))
            ) : (
              <End
                result={state.people && game.result === 'lost' ? 'won' : game.result}
                heading={
                  state.people && game.result !== 'draw'
                    ? `Player ${engine.outcome(state)!.winners[0]! + 1} found the treasure!`
                    : HEADINGS[game.result]
                }
                stats={game.stats}
                quiet={game.reopened}
                onAgain={setting('keep', '') ? undefined : game.deal}
              >
                It took {state.taken.length} turns.
              </End>
            )}
          </>
        )}
      </div>
    </Frame>
  );
}
