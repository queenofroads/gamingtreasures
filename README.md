# Gaming Treasure

A free website of card, board and puzzle games that open straight in the browser, on a phone or a
computer. No ads, no download and no account.

**It is not online yet.** So far you can play Solitaire, FreeCell, Crazy Eights, Minesweeper, Sudoku,
Hangman and Treasure Word. The other games are shown on the homepage as "Coming soon". Every page asks
search engines to stay away until launch.

Unfinished games, wins and settings are kept on the player's own device. Nothing is sent anywhere,
and the pages load nothing from other websites.

To show the "Buy me a coffee" button, fill in every part of `COFFEE_SETUP` in `src/lib/site.ts`: your
name, photo and story, and four Stripe payment links. On Stripe, set each link to send visitors on to the
address of your site followed by `/thanks`.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.23.4 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:4321. Changes to the files show up at once.

## Build it

```sh
npm run build      # checks the code, then writes the finished site to dist/
npm run preview    # serves that finished site on your computer
```

## Test it

```sh
npm test           # game rules, catalog and saving
npm run e2e        # the real pages in a browser, at computer and phone size
```

The browser tests build the site themselves. They also check accessibility, reduced motion, and that
nothing is requested from another website. They need the Chromium that belongs to the Playwright version
in `package.json`. If it is missing on your own computer, run `npx playwright install chromium` once.

To see the same Solitaire deal every time, add a number to the address: `/solitaire?seed=10`.

## What is where

| Folder | What it holds |
|---|---|
| `src/pages/` | One file for each page |
| `src/layouts/` | The frame round every page: header, footer, fonts |
| `src/components/` | Shared parts, such as playing cards, dialogs and the game search |
| `src/games/` | `catalog.ts`, the list of games, and a folder for each game that is built |
| `src/table/` | What every game's table shares: saving and Undo, the bar, the end panel, bots, dragging |
| `src/art/` | The drawings, made as SVG when the site is built |
| `src/lib/` | Saving on the device, and shuffling |
| `src/styles/` | Colours, type and buttons used everywhere |
| `tests/unit/`, `tests/e2e/` | Rule tests, and browser tests |
| `tests/harness/` | A tiny game that only the browser tests open, to try the shared table parts. Never part of the site |
| `docs/` | How to build a table, the design and the plan |

It is made with Astro, Preact and TypeScript. The fonts are Caprasimo for headings and Atkinson
Hyperlegible for everything else. Both are open fonts, served from this site.

## Add a game

Solitaire is the example to follow.

1. **Rules:** write `src/games/<slug>/engine.ts` using the `Engine` type in `src/games/types.ts`. It
   says which moves are legal and what they do, with nothing about the screen. Include a check for saved
   games, like `isSolitaireState`, so a damaged save cannot break the page.
2. **Rule tests:** add `tests/unit/<slug>.test.ts`.
3. **Table:** write `src/games/<slug>/Table.tsx`, what the player sees and taps, from the parts in
   `src/table/`. `useGame` keeps the position, saves it, takes moves back and counts results. `Frame`
   draws the bar round your board, `End` the end of a game, and `Choice` a setting.
4. **Bots, if any:** write `src/games/<slug>/bot.ts`, and a `bot.worker.ts` that passes it to `serveBot`
   from `src/table/botLine.ts`. In the table, `useBots` plays the bots' turns and `Seats` shows who is
   playing. For a game that people can also play on one device, `withPeople` in `src/table/people.ts` keeps
   who is playing. For steps 3 to 5, read [docs/building-a-table.md](docs/building-a-table.md) first.
5. **Page:** add `src/pages/<slug>.astro` with the table, `<TableArt />` for its drawings (`<TableArt cards />`
   for a card game), how to play under a heading with the id `rules`, and a few common questions.
   `src/table/guide.css` styles the text.
6. **Homepage:** set `ready: true` for the game in `src/games/catalog.ts`. A game that is not listed
   there yet also needs its own entry there and a drawing in `src/art/games.ts`.
7. **Browser tests:** add `tests/e2e/<slug>.spec.ts`, and add the game to the accessibility and motion
   checks in `tests/e2e/quality.spec.ts`.

If you change what a saved game looks like, raise the engine's `version`. Older saves are then dropped
with a short message.
