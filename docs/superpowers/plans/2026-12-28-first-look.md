# Gaming Treasure: First Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fully styled homepage and a complete, saveable Solitaire game, ready for the owner to approve the look.

**Architecture:** Astro builds one static page per route. Each game is a pure TypeScript engine plus a Preact table; a catalog describes every game for the homepage. Progress is stored on the device behind one storage module.

**Tech Stack:** Astro 7, Preact 11, TypeScript (newest version `@astrojs/check` accepts), Vitest 5, `@playwright/test` pinned to 1.63.0 (matches the installed browser), Node 22.

**Spec:** `docs/superpowers/specs/2026-12-28-gaming-treasure-design.md`

**Scope:** Spec section 9, step 1 only. Steps 2 to 6 each get their own plan after the owner approves the look, because that review may change shared components.

## Global Constraints

- Colours: lagoon `#0E3B43`, sea glass `#8CC7B5`, sand `#F6E7C8`, coral `#E8604C`, gold `#F2B632`. Darker or lighter shades may be derived for contrast.
- Fonts: Caprasimo headings, Atkinson Hyperlegible body, self-hosted through `@fontsource`.
- No ads, third-party requests, invented numbers or reviews, brand game names, or "plays like" labels.
- Nothing copied from My Game Closet; no wooden cupboard, cream striped wall or similar lettering.
- Works from 360 px wide. Text contrast at least 4.5:1. Colour is never the only signal. Full keyboard play, visible focus, reduced motion respected.
- No coffee button and no placeholder story appear in this milestone.
- Every page carries `<meta name="robots" content="noindex">` until launch.

## Review Focus

1. Saved data is damaged or from an older version: start a new game with a short message, never a crash (Task 3, Task 5).
2. Storage is blocked, as in some private windows: the game still plays (Task 3).
3. A double-tap or fast repeated taps on the stock: one move per tap, no lost or duplicated cards (Task 2, Task 5).
4. New game tapped mid-game: ask before discarding progress (Task 5).
5. A tall column of 13 or more cards on a small phone: every card stays reachable, with no sideways scrolling (Task 6).

## Files

| File | Responsibility |
|---|---|
| `src/games/types.ts` | Shared engine and catalog types |
| `src/games/catalog.ts` | The 12 games and search |
| `src/lib/random.ts` | Seeded random numbers and shuffle |
| `src/lib/storage.ts` | Saved games, statistics, settings |
| `src/games/solitaire/engine.ts` | Klondike rules |
| `src/games/solitaire/Table.tsx`, `table.css` | Klondike screen |
| `src/components/Card.tsx`, `card.css` | Playing card, reused by later card games |
| `src/components/Header.astro`, `Footer.astro`, `GameTile.astro`, `MapScene.astro` | Site furniture and artwork |
| `src/components/GameBrowser.tsx` | Search, filters, Continue playing |
| `src/layouts/Base.astro`, `src/styles/global.css` | Page shell and design tokens |
| `src/pages/index.astro`, `solitaire.astro`, `404.astro` | Routes |

---

### Task 1: Project, catalog and random numbers

**Files:** Create `package.json`, `astro.config.mjs`, `tsconfig.json`, `.gitignore`, `src/games/types.ts`, `src/games/catalog.ts`, `src/lib/random.ts`. Test `tests/unit/catalog.test.ts`, `tests/unit/random.test.ts`.

**Interfaces, produces:**

```ts
type Category = 'cards' | 'board' | 'puzzles';
interface GameInfo { slug: string; name: string; category: Category; players: string; aliases: string[]; blurb: string; ready: boolean }
interface Engine<S, M> { version: number; create(seed: number, options: unknown): S; legalMoves(s: S): M[]; apply(s: S, m: M): S; result(s: S): 'playing' | 'won' | 'lost' | 'draw' }
const GAMES: GameInfo[];
function searchGames(query: string, category: Category | 'all'): GameInfo[];
function createRandom(seed: number): () => number;            // 0 <= n < 1
function shuffle<T>(items: readonly T[], random: () => number): T[]; // new array
```

- [ ] Scaffold strict TypeScript with scripts `dev`, `build` (`astro check && astro build`), `test` (`vitest run`), `e2e` (`playwright test`).
- [ ] Write failing tests:

```ts
expect(GAMES).toHaveLength(12);
expect(new Set(GAMES.map(g => g.slug)).size).toBe(12);
expect(GAMES.filter(g => g.ready).map(g => g.slug)).toEqual(['solitaire']);
expect(searchGames(' KLONDIKE ', 'all').map(g => g.slug)).toEqual(['solitaire']);
expect(searchGames('', 'board').map(g => g.slug)).toEqual(['checkers', 'chess', 'four-in-a-row']);
expect(searchGames('zzz', 'all')).toEqual([]);
expect(shuffle([1,2,3,4,5], createRandom(7))).toEqual(shuffle([1,2,3,4,5], createRandom(7)));
expect([...shuffle([1,2,3,4,5], createRandom(7))].sort()).toEqual([1,2,3,4,5]);
```

- [ ] Run `npm test`; expect failures for missing modules.
- [ ] Implement. Names, order and player text come from spec section 5; Treasure Word is in `puzzles`. Use mulberry32 and Fisher-Yates.
- [ ] Run `npm test` and `npm run build`; expect both to pass. Commit.

### Task 2: Solitaire rules

**Files:** Create `src/games/solitaire/engine.ts`. Test `tests/unit/solitaire.test.ts`.

**Interfaces, consumes:** `Engine`, `createRandom`, `shuffle`. **Produces:**

```ts
type Suit = 'S' | 'H' | 'D' | 'C';
interface PlayingCard { id: string; suit: Suit; rank: number; up: boolean } // id 'S1'..'C13', ace = 1
type Pile = { kind: 'waste' } | { kind: 'foundation'; index: number } | { kind: 'tableau'; index: number };
type Move = { type: 'draw' } | { type: 'recycle' } | { type: 'move'; from: Pile; count: number; to: Pile };
interface SolitaireState { drawCount: 1 | 3; stock: PlayingCard[]; waste: PlayingCard[]; foundations: PlayingCard[][]; tableau: PlayingCard[][]; moves: number }
const solitaire: Engine<SolitaireState, Move>;              // options: { drawCount: 1 | 3 }
function foundationMove(s: SolitaireState, from: Pile): Move | null;
function canAutoFinish(s: SolitaireState): boolean;         // stock and waste empty, all cards up
```

The last item of each array is the top card. `apply` never mutates and returns the same object for an illegal move. Recycling is unlimited. Foundation cards may return to the tableau. Emptying down to a face-down card turns it up in the same move.

- [ ] Write failing tests, one per rule:
  - Deal: columns hold 1 to 7 cards, only the last is up, stock holds 24, all 52 ids are unique.
  - Draw 1 and draw 3, including fewer than 3 cards left.
  - Recycle restores stock order; it is illegal while stock has cards or when both piles are empty.
  - Tableau accepts descending alternate colours; only a king goes on an empty column; face-down cards cannot move.
  - Foundation accepts ace upward in one suit, one card at a time.
  - Moving the last up card turns the next one up.
  - An illegal move returns the identical object.
  - 52 cards on foundations gives `won`.
  - For seeds 1 to 1000, play 300 random legal moves: always 52 unique ids, and the input state is unchanged.
- [ ] Run `npm test`; expect the new tests to fail.
- [ ] Implement, run `npm test`, expect all to pass. Commit.

### Task 3: Saving on the device

**Files:** Create `src/lib/storage.ts`. Test `tests/unit/storage.test.ts`.

**Interfaces, produces:**

```ts
type LoadResult<T> = { status: 'ok'; data: T } | { status: 'none' } | { status: 'discarded' };
function saveGame<T>(slug: string, version: number, data: T): boolean;
function loadGame<T>(slug: string, version: number, isValid: (d: unknown) => d is T): LoadResult<T>;
function clearGame(slug: string): void;
function savedSlugs(): string[];                            // newest first
function recordResult(slug: string, won: boolean): { played: number; won: number };
function getStats(slug: string): { played: number; won: number };
function getSetting<T>(key: string, fallback: T): T;
function setSetting<T>(key: string, value: T): void;
```

- [ ] Write failing tests: round trip; newest first; malformed JSON, wrong version and failed validation each return `discarded` and remove the entry; when `localStorage` throws on access, saves return `false`, loads return `none`, and settings return the fallback; statistics add up.
- [ ] Run `npm test`; expect failures.
- [ ] Implement with keys prefixed `gt:` and an envelope of `{ version, savedAt, data }`. Run `npm test`; expect a pass. Commit.

### Task 4: Page shell and homepage

**Files:** Create the layout, styles, components and pages listed above except `solitaire.astro`. Test `tests/e2e/home.spec.ts`, `playwright.config.ts` (projects at 1280x900 and 360x740, trace off).

**Interfaces, consumes:** `GAMES`, `searchGames`, `savedSlugs`. **Produces:** `Base.astro` props `{ title: string; description: string }`.

Exact copy: heading "Dig up a good game."; line "Free to play. No ads. No sign-up."; buttons "Play Solitaire" and "Surprise me"; empty search "No treasure under that name." with "Show all games". "Play Solitaire" stands in for "Play today's word" until that game exists. Games that are not ready show "Coming soon" and are not links. "Surprise me" picks only ready games. The footer omits links to pages that do not exist yet.

- [ ] Write failing browser tests: heading visible; 12 tiles; searching "klondike" leaves 1; Board filter leaves 3; empty search shows its message and resets; Continue playing is hidden without a save and shown with one; no request leaves the site's own address; no sideways scrolling at 360 px; keyboard focus reaches search, filters and Solitaire.
- [ ] Run `npm run e2e`; expect failures.
- [ ] Build it. The map scene and 12 tile drawings are original inline SVG. Night map in lagoon with a gold dashed trail leading to an open chest; tiles use varied palette backgrounds.
- [ ] Run `npm run build && npm run e2e`; expect a pass. Commit.

### Task 5: Playable Solitaire

**Files:** Create `Card.tsx`, `card.css`, `Table.tsx`, `table.css`, `src/pages/solitaire.astro`. Test `tests/e2e/solitaire.spec.ts`.

**Interfaces, consumes:** everything produced by Tasks 2 and 3. **Produces:** `Card` props `{ card: PlayingCard; selected?: boolean; onActivate?: () => void; label?: string }`. The page accepts `?seed=<number>` for a fixed deal.

Behaviour: drag a card or run; or tap to select, then tap a destination; double-tap sends to a foundation. Enter and Space match a tap, Escape clears the selection. Undo is unlimited within the visit. The game saves after every move. Settings offer draw 1 (default) or draw 3, applied to the next deal. "Finish" appears when `canAutoFinish` is true. A win opens the chest and offers "Play again" and "Try another". New game asks "Bury this game and deal a new one?" once a move has been made. A discarded save says "Your old game couldn't be opened, so here's a fresh deal."

Below the table: how to play, draw 1 against draw 3, and three questions (Is it free? Can every deal be won? Is my game saved?). Say plainly that not every deal can be won.

- [ ] Write failing browser tests: stock tap draws exactly one card and two fast taps draw two; tap-to-move and drag both work on a fixed seed; Undo restores the prior layout; reload restores the game; a damaged save shows the message and a playable deal; New game confirms only after a move; one move is completed by keyboard alone; a stored near-won position finishes, shows the result and adds one win.
- [ ] Run `npm run e2e`; expect failures.
- [ ] Implement with pointer events, no drag library. Run `npm test && npm run build && npm run e2e`; expect a pass. Commit.

### Task 6: Polish and owner review

**Files:** Modify styles as needed. Test `tests/e2e/quality.spec.ts`. Rewrite `README.md` with how to run and test.

- [ ] Add tests: a stored column of 6 face-down and 13 face-up cards at 360 px keeps every up card at least 14 px exposed with no sideways scrolling; with reduced motion set, animations take no time; automated accessibility checks (`@axe-core/playwright`) find no serious problems on either page.
- [ ] Run them, fix what fails, then run the full suite; expect a pass.
- [ ] View both pages at phone and desktop sizes. Compare with spec section 4 and correct crowding, weak hierarchy or unreadable cards.
- [ ] Commit, push, and give the owner screenshots at both sizes and a private playable preview. **Stop for approval of the look before planning step 2.**
