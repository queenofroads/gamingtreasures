# Building a game's table

How to put a game on the page with the shared parts in `src/table/`. Solitaire is the example without
bots, and `tests/harness/Coins.tsx` is a tiny one with bots, people sharing the device, and settings.

```tsx
// src/games/crazy-eights/bot.worker.ts
import { serveBot } from '../../table/botLine';
import { chooseMove } from './bot';
serveBot(chooseMove);
```

```tsx
// src/games/crazy-eights/Table.tsx
import './table.css'; // after the imports from src/table, so that its rules win

const isBot = (seat: number) => seat > 0;

export default function Table() {
  const game = useGame<CrazyEightsState, CrazyEightsMove>({
    slug: 'crazy-eights', engine: crazyEights, isState: isCrazyEightsState, cards: true,
    options: () => ({ bots: readChoice('crazy-eights:bots', [1, 2, 3], 1) }),
    started, // see below
    describe: (before, move, after) => '...',
    undoStop: (s) => !isBot(crazyEights.turn(s)),
  });
  const thinking = useBots({
    game, engine: crazyEights, isBot, viewFor, chooseMove,
    worker: () => new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' }),
  });
  const { state } = game; // null in the first drawing: draw an empty board of the same size

  function tap(move: CrazyEightsMove) {
    const now = game.live();
    if (now && !isBot(crazyEights.turn(now))) game.play(move);
  }

  return (
    <Frame title="Crazy Eights" class="crazy-eights" game={game} settings={<Settings />}>
      <div class="board">
        {state && <Seats seats={...} turn={game.result === 'playing' ? crazyEights.turn(state) : null} thinking={thinking} />}
        {game.result !== 'playing' && (
          <End result={game.result} heading="..." stats={game.stats} onAgain={game.deal}>Detail.</End>
        )}
      </div>
    </Frame>
  );
}
```

The page is a copy of `src/pages/solitaire.astro`: `<TableArt cards />` (no `cards` without playing cards),
`<Table client:load />`, a heading with `id="rules"`, and `import '../table/guide.css'`.

`viewFor` comes from the game's `engine.ts`, except in Chinese Checkers, where it is in `bot.ts`.

## Face-down cards

A card game with face-down cards must call `showCardBack` from `src/table/cardBack.tsx` in a `useLayoutEffect`, before
its first cards are seen, and draw them as `#card-back`. It must also put `<CardBackChoice />` last in its Settings,
which stays empty until the visitor has unlocked the gift.

## Whose turn it is

Two taps can arrive before the page is drawn again. So before a tap plays a move, ask
`engine.turn(game.live()!)`. Do not use `state` or `thinking`: they are what was last drawn, and a quick
second tap would play for the bot. They are right for drawing. `play` itself only refuses illegal moves
and moves after the end.

## When a game has started

`started` means that **the person has acted**. Only a started game is saved, asked about by New game, and
counted when it is left.

- A bot's opening move does not count.
- Everything the person can do does. In Crazy Eights that includes drawing a card, which leaves the
  discards as they were, and a refilled stock leaves one discard however long the game has run:
  `s.turn !== 0 || s.reshuffles > 0 || s.discard.length > 1 || s.hands[0]!.length > (s.hands.length === 2 ? 7 : 5)`.
- Four in a Row, Checkers and Chess: `s.moves.length > (s.people ? 0 : s.first)`, with `dark` or `white` in
  place of `first`: when seat 1 opens, one move is the bot's.
- Chinese Checkers: `s.turns > (s.people ? 0 : (s.players - s.first) % s.players)`.
- Hearts: `s.hand > 0 || s.passed[0] !== null`. Spades: `s.hand > 0 || s.bids[0] !== null`.

## Bots or people on one device

For Four in a Row, Checkers, Chess and Chinese Checkers. Who is playing is fixed when a game is dealt. It
is part of the position, so it is saved with the game and other windows pick it up too. A changed setting
starts with the next game. `withPeople` in `src/table/people.ts` adds it to the position as `people`:

```tsx
const { engine, isState, takeBack } = withPeople({ engine: chess, isState: isChessState, takeBack: takeBackChess });
type State = WithPeople<ChessState>;
const isBot = (seat: number, s: State) => !s.people && seat > 0;

const game = useGame<State, ChessMove>({
  slug: 'chess', engine, isState, takeBack,
  options: () => ({ first: ..., people: readChoice('chess:players', ['bots', 'people'], 'bots') === 'people' }),
  counts: (s) => !s.people,
  undoStop: (s) => !isBot(engine.turn(s), s),
  ...
});
const thinking = useBots({
  game, engine, isBot, viewFor, chooseMove, worker: ...,
  level: () => readChoice('chess:level', ['easy', 'normal', 'hard'], 'normal'), // only for games with levels
});
```

- Use the returned `engine`, `isState` and `takeBack` everywhere in the table, never the game's own.
  Chinese Checkers has no `takeBack`: leave it out, and Undo works from memory.
- `isBot`, `counts` and `undoStop` ask the position. If they read the setting instead, a change in the middle
  of a game can leave a seat with nobody to play it, or hide a loss.
- `game.result` is seat 0's result. With people, a win by any seat is a win, so give `End`
  `result={state.people && game.result === 'lost' ? 'won' : game.result}`.
- Name the winner in the heading from `engine.outcome(state)!.winners`, as `Coins.tsx` does. An empty list
  is a draw.
- Say in the setting's note that it starts with the next game.
- `level` is the exception: it may be read from the setting, and changes from the bot's next turn.

## Undo

- `undoStop` says where Undo may stop: a position where the person has something to choose.
- **Hearts and Spades:** `turn` also answers seat 0 while a finished trick lies on the table and after a hand,
  when the only move is `collect` or `nextHand`. Undo must pass over those:
  `undoStop: (s) => turn(s) === 0 && s.trick.length < 4 && s.phase !== 'finished'`.
  No bot plays `collect` and `nextHand` either: use a timer or a button in the table. `pause` can slow the
  bot that follows.
- `takeBack` from Four in a Row, Checkers and Chess goes through `withPeople` as it is. With it Undo also works
  after a reload; without it, Undo uses memory. Undo stops by itself at the first position.
- There is no Undo once a game is over. While a bot is thinking Undo works, and its late answer is dropped.

## A new word every day

Treasure Word uses `keepFinished: true`, `newGame={false}` on Frame, no `onAgain`, and Share in `action`.

- A `?seed=` in the address is ignored: the save always comes first, and a new game gets a random seed.
- A finished word is saved marked `finished`, so the homepage does not offer to continue it.

- `outOfDate: (s) => s.day !== today()`, and nothing more. A finished word of yesterday is out of date
  as well.
- `outOfDate` is asked only when a save is read. For a page left open past midnight, listen for
  `visibilitychange` and deal only when the day has changed, because `deal()` gives up the game on the table:

  ```ts
  if (document.visibilityState === 'visible' && game.live() && game.live()!.day !== today()) game.deal();
  ```

- `<End quiet={game.reopened} ...>`: a page that opens on a word already finished must not take the focus.
- `engine: treasureWord(words)` may change between drawings, so start with `[]` and swap in the list.

## What is said to a screen reader

`describe` tells of the move alone. When a counted game ends, "You won.", "You lost." or "It is a draw." is
said after it, so do not say that again. A game that is not counted says how it ended in `describe`.
For words of your own, call `game.say()` after `play` returns. In `onChange` it is lost.

## The rest

- **onChange:** clear selections, cancel a drag and stop timers there. It runs for bots' moves too.
- **Settings:** call `useChoice` inside the settings component, which is made afresh each time it opens, and
  `readChoice` in `options`. Never draw a stored value in the first drawing: the server's HTML does not have it.
- **Size or level:** `LevelButton` and `LevelChoice` in `src/table/Level.tsx` put the choice on the table itself. An
  untouched game changes at once; a game in progress is left alone, with a button to start the new one now.
  Minesweeper and Sudoku use them.
- **Bots:** a bot that fails or answers with an illegal move plays the first legal one. If the worker cannot
  start, or leaves a question unanswered for 30 seconds, the page chooses from then on.
- **Moving pieces:** give each a lasting `data-card`, and call `flight.note` or `flight.fly` in a layout effect as
  Solitaire does. `drag.ts` works on any elements.
- **Title:** the bar keeps it on one line. Up to 640px it is for screen readers only, and up to 896px the
  tools' labels stand under their icons to make room. "Chinese Checkers" fits with all five tools.
- **Sizes:** `.table` has `container-type: inline-size`. Set `--card-width`, `--room` and `--board-width` on your class.
- **Bots in tests:** seeds come from `crypto.getRandomValues`; replace that to get the same moves each time.
