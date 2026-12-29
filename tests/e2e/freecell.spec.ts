import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fullDeck, type DeckCard, type Suit } from '../../src/games/cards';
import { hasLegalMove, isFreeCellState, type FreeCellState } from '../../src/games/freecell/engine';

const SAVE = 'gt:game:freecell';
const STATS = 'gt:stats:freecell';
const DEAL = '/freecell?seed=10';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const run = (suit: string, length: number) => Array.from({ length }, (_, i) => card(`${suit}${i + 1}`));

/**
 * A real position of 52 cards. `columns` holds the cards at the free end of each column, deepest
 * first; every card not named anywhere is dealt underneath, into the columns listed in `under`.
 */
function position(parts: {
  cells?: (string | null)[];
  foundations?: DeckCard[][];
  columns: string[][];
  under?: number[];
  moves?: number;
}): FreeCellState {
  const cells = Array.from({ length: 4 }, (_, i) => (parts.cells?.[i] ? card(parts.cells[i]!) : null));
  const foundations = Array.from({ length: 4 }, (_, i) => parts.foundations?.[i] ?? []);
  const tableau = Array.from({ length: 8 }, (_, i) => (parts.columns[i] ?? []).map(card));
  const used = new Set([...cells.flatMap((c) => c ?? []), ...foundations.flat(), ...tableau.flat()].map((c) => c.id));
  const rest = fullDeck().filter((c) => !used.has(c.id));
  const under = parts.under ?? [0, 1, 2, 3, 4, 5, 6, 7];
  const fill: DeckCard[][] = under.map(() => []);
  rest.forEach((c, i) => fill[i % under.length]!.push(c));
  under.forEach((column, i) => tableau[column]!.unshift(...fill[i]!));
  const state = { cells, foundations, tableau, moves: parts.moves ?? 30 };
  if (!isFreeCellState(state)) throw new Error('not a real position');
  return state;
}

/** Only the four kings and the queen of spades are left to play, one king from a cell. */
const nearlyWon = () =>
  position({
    cells: [null, 'D13'],
    foundations: [run('S', 11), run('H', 12), run('D', 12), run('C', 12)],
    columns: [['H13', 'S12'], ['S13'], ['C13']],
  });

/**
 * Columns 1 to 4 end in: ace of spades; 8 of hearts; 7 of clubs, 6 of diamonds, 5 of spades (a run);
 * 7 of spades. The 6 of hearts ends column 5 and the 4 of diamonds column 6.
 */
const table = (cells: (string | null)[] = []) =>
  position({
    cells,
    columns: [['S1'], ['D9', 'H8'], ['D2', 'C7', 'D6', 'S5'], ['H2', 'S7'], ['H6'], ['D4'], ['C3'], ['S9']],
  });

/** Every cell but one is full, and the 3 of hearts has nowhere to go but the last: then it is over. */
const nearlyStuck = () =>
  position({
    cells: ['S5', 'H5', 'S3'],
    columns: [['S13'], ['H13'], ['D13'], ['C13'], ['S9'], ['H9'], ['S7'], ['H7', 'H3']],
  });

/** The longest column there can be: six cards under a king, and everything down to the ace on it. */
const long = () => {
  const stair = Array.from({ length: 13 }, (_, i) => `${i % 2 ? 'H' : 'S'}${13 - i}`);
  return position({
    columns: [['D2', 'D3', 'D4', 'D5', 'D6', 'D7', ...stair]],
    under: [1, 2, 3, 4, 5, 6, 7],
  });
};

const seed = (page: Page, data: FreeCellState) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, value!);
    },
    [SAVE, JSON.stringify({ version: 1, savedAt: Date.now(), data })],
  );

const pile = (page: Page, id: string) => page.locator(`[data-pile="${id}"]`);
const cardIn = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const slot = (page: Page, id: string) => pile(page, id).locator('.slot');
const pressed = (page: Page) => page.locator('[data-card]:has([aria-pressed="true"])');
const words = (page: Page) => page.locator('.freecell .words');

const layout = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-pile]')].map((el) => [
      el.dataset.pile,
      [...el.querySelectorAll<HTMLElement>('[data-card]')].map((c) => c.dataset.card),
    ]),
  );
const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

async function open(page: Page, path = DEAL) {
  await page.goto(path);
  await expect(page.locator('[data-pile^="tableau"] [data-card]')).not.toHaveCount(0);
  await settled(page);
}
async function openAt(page: Page, data: FreeCellState) {
  await seed(page, data);
  await open(page, '/freecell');
}

/** A card covered by another shows only its top strip, so it is pressed there. */
const strip = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + 6 };
};
const tap = (target: Locator) => target.click({ position: { x: 12, y: 6 } });

async function drag(page: Page, from: Locator, to: Locator) {
  const a = await strip(from);
  const box = (await to.boundingBox())!;
  const start = (await from.boundingBox())!;
  // The card held goes to where the target is.
  const b = { x: a.x + box.x - start.x, y: a.y + box.y - start.y };
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await settled(page);
}

async function doubleTap(page: Page, id: string, isMobile: boolean) {
  const { x, y } = await strip(cardIn(page, id));
  if (isMobile) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.dblclick(x, y);
  }
}

test('the same seed deals the same cards, seven to the first four columns', async ({ page }) => {
  await open(page);
  const first = await layout(page);
  await open(page);
  expect(await layout(page)).toEqual(first);
  await open(page, '/freecell?seed=11');
  expect(await layout(page)).not.toEqual(first);
  const sizes = await Promise.all(
    Array.from({ length: 8 }, (_, i) => pile(page, `tableau-${i}`).locator('[data-card]').count()),
  );
  expect(sizes).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
});

test('the server sends the same empty board that the game fills', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/freecell');
  await expect(page.locator('[data-pile^="cell"] .slot')).toHaveCount(4);
  await expect(page.locator('[data-pile^="foundation"] .slot')).toHaveCount(4);
  await expect(page.locator('[data-pile^="tableau"] .slot')).toHaveCount(8);
  expect(await page.content()).toContain('FreeCell needs JavaScript');
  await context.close();
});

test('a card is tapped to a cell, a column and a foundation', async ({ page }) => {
  await openAt(page, table());
  await tap(cardIn(page, 'H6'));
  await expect(cardIn(page, 'H6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(pile(page, 'cell-1')).toHaveAttribute('data-target', 'true');
  await expect(pile(page, 'tableau-3')).toHaveAttribute('data-target', 'true');
  await slot(page, 'cell-1').click();
  await expect(pile(page, 'cell-1').locator('[data-card="H6"]')).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('6 of hearts moved to cell 2.');
  await settled(page);

  await tap(cardIn(page, 'H6'));
  await tap(cardIn(page, 'S7'));
  await expect(pile(page, 'tableau-3').locator('[data-card="H6"]')).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('6 of hearts moved to column 4.');
  await settled(page);

  await tap(cardIn(page, 'S1'));
  await slot(page, 'foundation-0').click();
  await expect(pile(page, 'foundation-0').locator('[data-card="S1"]')).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('Ace of spades moved to foundation 1.');
});

test('a card is dragged to a cell, a column and a foundation, and out of a cell', async ({ page }) => {
  await openAt(page, table());
  await drag(page, cardIn(page, 'H6'), slot(page, 'cell-0'));
  await expect(pile(page, 'cell-0').locator('[data-card="H6"]')).toHaveCount(1);
  await drag(page, cardIn(page, 'H6'), cardIn(page, 'S7'));
  await expect(pile(page, 'tableau-3').locator('[data-card="H6"]')).toHaveCount(1);
  await drag(page, cardIn(page, 'S1'), slot(page, 'foundation-2'));
  await expect(pile(page, 'foundation-2').locator('[data-card="S1"]')).toHaveCount(1);
  await expect(pressed(page)).toHaveCount(0);
});

test('a run moves to another column, by tap and by drag', async ({ page }) => {
  await openAt(page, table());
  await tap(cardIn(page, 'C7'));
  await expect(cardIn(page, 'S5').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await tap(cardIn(page, 'H8'));
  for (const id of ['C7', 'D6', 'S5']) await expect(pile(page, 'tableau-1').locator(`[data-card="${id}"]`)).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('7 of clubs and 2 more moved to column 2.');
  await settled(page);

  await button(page, 'Undo').click();
  await settled(page);
  await drag(page, cardIn(page, 'C7'), cardIn(page, 'H8'));
  await expect(pile(page, 'tableau-1').locator('[data-card="S5"]')).toHaveCount(1);
});

test('a run too long is refused with the number that can move, and nothing jumps', async ({ page }) => {
  // One cell free: two cards at once.
  await openAt(page, table(['D11', 'D12', 'D13']));
  const before = await layout(page);
  const board = await page.locator('.freecell .board').boundingBox();
  await tap(cardIn(page, 'C7'));
  await expect(words(page)).toHaveText('You can move 2 cards at once now.');
  await expect(page.getByRole('status')).toHaveText('You can move 2 cards at once now.');
  await expect(pressed(page)).toHaveCount(0);
  expect(await page.locator('.freecell .board').boundingBox()).toEqual(board);
  await drag(page, cardIn(page, 'C7'), cardIn(page, 'H8'));
  expect(await layout(page)).toEqual(before);
  await expect(words(page)).toHaveText('', { timeout: 8000 });
});

test('a run too long for an empty column is refused there, by tap and by drag', async ({ page }) => {
  // One cell free: four cards can go onto a card here, but only two into the only empty column.
  await openAt(
    page,
    position({ cells: ['D11', 'D12', 'D13'], columns: [['C7', 'D6', 'S5'], []], under: [0, 2, 3, 4, 5, 6, 7] }),
  );
  const before = await layout(page);
  await tap(cardIn(page, 'C7'));
  await slot(page, 'tableau-1').click();
  await expect(words(page)).toHaveText('You can move 2 cards at once now.');
  // The run of three stays picked up.
  await expect(pressed(page)).toHaveCount(3);
  await page.keyboard.press('Escape');
  await drag(page, cardIn(page, 'C7'), slot(page, 'tableau-1'));
  await expect(words(page)).toHaveText('You can move 2 cards at once now.');
  await expect(pressed(page)).toHaveCount(0);
  expect(await layout(page)).toEqual(before);
});

test('a card that does not start a run in order says so', async ({ page }) => {
  await openAt(page, table());
  await tap(cardIn(page, 'D2'));
  await expect(words(page)).toHaveText('Those cards are not in order.');
  await expect(page.getByRole('status')).toHaveText('Those cards are not in order.');
  await expect(pressed(page)).toHaveCount(0);
});

test('a double-tap sends a card to a foundation, or else to the first free cell', async ({ page, isMobile }) => {
  await openAt(page, table(['D13']));
  await doubleTap(page, 'S1', isMobile);
  await expect(pile(page, 'foundation-0').locator('[data-card="S1"]')).toHaveCount(1);
  await settled(page);
  await doubleTap(page, 'D4', isMobile);
  await expect(pile(page, 'cell-1').locator('[data-card="D4"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
});

test('cards on a foundation stay there', async ({ page }) => {
  await openAt(page, nearlyWon());
  const before = await layout(page);
  await tap(cardIn(page, 'S11'));
  await expect(pressed(page)).toHaveCount(0);
  await drag(page, cardIn(page, 'S11'), slot(page, 'cell-0'));
  expect(await layout(page)).toEqual(before);
  // Still a place to put a card on.
  await tap(cardIn(page, 'S12'));
  await expect(cardIn(page, 'S11').getByRole('button')).toHaveAccessibleName(/can move here/);
  await tap(cardIn(page, 'S11'));
  await expect(pile(page, 'foundation-0').locator('[data-card="S12"]')).toHaveCount(1);
});

test('Undo goes back through every move to the first deal', async ({ page }) => {
  await open(page);
  const undo = button(page, 'Undo');
  await expect(undo).toBeDisabled();
  const first = await layout(page);
  for (let i = 0; i < 3; i++) {
    await tap(pile(page, `tableau-${i}`).locator('[data-card]').last());
    await slot(page, `cell-${i}`).click();
    await settled(page);
  }
  expect(await layout(page)).not.toEqual(first);
  for (let i = 0; i < 3; i++) await undo.click();
  expect(await layout(page)).toEqual(first);
  await expect(undo).toBeDisabled();
  expect(await stored(page, SAVE)).toBeNull();
});

test('a reload brings the game back', async ({ page }) => {
  await open(page);
  await tap(pile(page, 'tableau-0').locator('[data-card]').last());
  await slot(page, 'cell-2').click();
  await expect(page).toHaveURL('/freecell');
  await settled(page);
  const before = await layout(page);
  await page.reload();
  await settled(page);
  await expect(pile(page, 'cell-2').locator('[data-card]')).toHaveCount(1);
  expect(await layout(page)).toEqual(before);
});

test('New game asks first only once a move has been made', async ({ page }) => {
  await open(page);
  const newGame = button(page, 'New game');
  const question = page.getByRole('dialog', { name: 'Bury this game and deal a new one?' });
  const first = await layout(page);
  await newGame.click();
  await expect(question).toHaveCount(0);
  await expect.poll(() => layout(page)).not.toEqual(first);
  await settled(page);

  await tap(pile(page, 'tableau-0').locator('[data-card]').last());
  await slot(page, 'cell-0').click();
  await newGame.click();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Keep playing' }).click();
  await expect(pile(page, 'cell-0').locator('[data-card]')).toHaveCount(1);
  await newGame.click();
  await question.getByRole('button', { name: 'Deal a new one' }).click();
  await expect(pile(page, 'cell-0').locator('[data-card]')).toHaveCount(0);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
  await expect(button(page, 'Settings')).toHaveCount(0);
});

test('Finish plays to the win, from cells and columns, and counts it once', async ({ page }) => {
  await openAt(page, nearlyWon());
  await button(page, 'Finish').click();
  await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
  await expect(page.getByText('Solved in 35 moves.')).toBeVisible();
  await expect(page.locator('[data-pile^="foundation"] [data-card$="13"]')).toHaveCount(4);
  await expect(button(page, 'Undo')).toBeDisabled();
  await expect(button(page, 'Finish')).toHaveCount(0);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(await stored(page, SAVE)).toBeNull();
  await button(page, 'Play again').click();
  await expect(pile(page, 'tableau-0').locator('[data-card]')).toHaveCount(7);
  await expect(slot(page, 'cell-0')).toBeFocused();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('a position with no moves says so, and Undo still works', async ({ page }) => {
  const before = nearlyStuck();
  expect(hasLegalMove(before)).toBe(true);
  await openAt(page, before);
  const notice = page.getByText('No moves left. Undo or start again.', { exact: true });
  await expect(notice).toHaveCount(0);
  await tap(cardIn(page, 'H3'));
  await slot(page, 'cell-3').click();
  await expect(notice).toBeVisible();
  await expect(page.getByRole('status')).toContainText('No moves left.');
  // It fits the line kept for it, so the page below does not move.
  const lines = await notice.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
  await settled(page);
  const last = (await pile(page, 'tableau-0').locator('[data-card]').last().boundingBox())!;
  const said = (await notice.boundingBox())!;
  expect(said.y).toBeGreaterThan(last.y + last.height);
  // All of it in the window.
  expect(said.y + said.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(Math.abs(said.x + said.width / 2 - page.viewportSize()!.width / 2)).toBeLessThanOrEqual(1);
  await button(page, 'Undo').click();
  await expect(notice).toHaveCount(0);
  await expect(pile(page, 'tableau-7').locator('[data-card="H3"]')).toHaveCount(1);
});

test('a saved position with no moves says so as it opens', async ({ page }) => {
  const state = nearlyStuck();
  const stuck = { ...state, cells: [...state.cells.slice(0, 3), card('H3')], tableau: state.tableau.map((c) => c.filter((x) => x.id !== 'H3')) };
  expect(isFreeCellState(stuck)).toBe(true);
  expect(hasLegalMove(stuck)).toBe(false);
  await openAt(page, stuck);
  await expect(page.getByText('No moves left. Undo or start again.')).toBeVisible();
});

test('the game can be played with the keyboard alone', async ({ page }) => {
  await openAt(page, table());
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return el?.closest('[data-card]')?.getAttribute('data-card') ?? el?.closest('[data-pile]')?.getAttribute('data-pile');
    });
  const tabTo = async (id: string, key = 'Tab') => {
    for (let i = 0; i < 70 && (await focused()) !== id; i++) await page.keyboard.press(key);
    expect(await focused()).toBe(id);
  };
  await tabTo('H6');
  await page.keyboard.press('Enter');
  await expect(cardIn(page, 'H6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(pressed(page)).toHaveCount(0);
  await page.keyboard.press('Space');
  // Picking it up again at once is not a double tap.
  await expect(cardIn(page, 'H6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await tabTo('cell-0', 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(pile(page, 'cell-0').locator('[data-card="H6"]')).toHaveCount(1);
  expect(await focused()).toBe('H6');
});

test('with reduced motion nothing flies and Finish completes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAt(page, nearlyWon());
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await button(page, 'Finish').click();
  await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible({ timeout: 200 });
});

for (const [name, data] of [['a deal', null], ['a long column', long()], ['a selection', table()], ['a stuck game', nearlyStuck()]] as const) {
  test(`axe finds nothing serious with ${name}`, async ({ page }) => {
    if (data) await openAt(page, data);
    else await open(page);
    if (name === 'a selection') await tap(cardIn(page, 'H6'));
    if (name === 'a stuck game') {
      await tap(cardIn(page, 'H3'));
      await slot(page, 'cell-3').click();
    }
    await settled(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
  });
}

/** Every button of the board, pressed at the middle of the strip that shows, reaches itself. */
const covered = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.freecell .board button')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 8));
      })
      .map((b) => b.getAttribute('aria-label')),
  );

/** How far the lowest card or place reaches below the window. */
const below = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('.freecell .place, .freecell .slot, .freecell .under')].map(
        (el) => el.getBoundingClientRect().bottom - innerHeight,
      ),
    ),
  );

for (const [width, height] of [[1280, 800], [360, 740]] as const) {
  test(`at ${width} by ${height} the deal fits and every target can be tapped`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    expect(await below(page)).toBeLessThanOrEqual(0);
    expect(await covered(page)).toEqual([]);
    const boxes = await Promise.all(
      (await page.locator('.freecell .board button').all()).map((b) => b.boundingBox()),
    );
    expect(Math.min(...boxes.map((b) => b!.width))).toBeGreaterThanOrEqual(width < 400 ? 39 : 80);
    // One grid: each column stands under the cell or foundation above it.
    const lefts = (kind: string) =>
      page.locator(`[data-pile^="${kind}"]`).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
    const cells = await lefts('cell');
    const foundations = await lefts('foundation');
    expect(await lefts('tableau')).toEqual([...cells, ...foundations]);
    expect(foundations[0]! - cells[3]!).toBeGreaterThan(cells[1]! - cells[0]!);
  });

  test(`at ${width} by ${height} a column of 19 closes its steps and still fits`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAt(page, long());
    const cards = pile(page, 'tableau-0').locator('[data-card]');
    await expect(cards).toHaveCount(19);
    const boxes = await Promise.all((await cards.all()).map((c) => c.boundingBox()));
    // The rank and suit: the top 15% of a full card, 29% of a small one.
    const least = boxes[0]!.height * (width < 400 ? 0.29 : 0.15);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y - boxes[i - 1]!.y).toBeGreaterThanOrEqual(least);
    expect(await below(page)).toBeLessThanOrEqual(0);
    expect(await covered(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
}

test('there are no console errors and no requests to other sites', async ({ page, baseURL }) => {
  const errors: string[] = [];
  const requested: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('request', (request) => requested.push(request.url()));
  await openAt(page, nearlyWon());
  await button(page, 'Finish').click();
  await button(page, 'Play again').click();
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  expect(
    requested.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin),
  ).toEqual([]);
});

test('the page gives the rules and the questions, and its words pass axe', async ({ page }) => {
  await open(page);
  for (const name of ['How to play', 'How many cards can move together', 'Questions']) {
    await expect(page.getByRole('region', { name })).toBeVisible();
  }
  await expect(page.locator('.draws svg')).toHaveCount(2);
  await page.getByRole('link', { name: 'Rules' }).click();
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeInViewport();
  const { violations, passes } = await new AxeBuilder({ page }).include('.guide').analyze();
  expect(passes.length).toBeGreaterThan(0);
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
