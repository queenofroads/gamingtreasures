import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SolitaireState } from '../../src/games/solitaire/engine';
import { card, nearlyWon, seedSave, seedState, tallColumn } from './boards';

/**
 * Seed 10 deals these face-up cards, left to right: 7S 6C 10H 7H 8S JH 9S.
 * The first card in the stock is the ace of diamonds.
 */
const DEAL = '/solitaire?seed=10';
const SAVE = 'gt:game:solitaire';
const STATS = 'gt:stats:solitaire';

const pile = (page: Page, id: string) => page.locator(`[data-pile="${id}"]`);
const cardIn = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);
const stock = (page: Page) => page.getByRole('button', { name: /^Stock/ });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The cards drawn in every pile, bottom to top, plus the size of the stock. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const piles = [...document.querySelectorAll<HTMLElement>('[data-pile]')].map((el) => [
      el.dataset.pile,
      [...el.querySelectorAll<HTMLElement>('[data-card]')].map((c) => `${c.dataset.card}${c.dataset.up === 'true' ? '' : '-'}`),
    ]);
    return { piles, stock: document.querySelector('[data-stock]')!.getAttribute('aria-label') };
  });

const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

async function open(page: Page, path = DEAL) {
  await page.goto(path);
  await expect(page.locator('[data-pile^="tableau"] [data-card]')).not.toHaveCount(0);
  await settled(page);
}

/** Waits for cards in flight to land. */
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

const centre = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function drag(page: Page, from: Locator, to: Locator, drop = true) {
  const a = await centre(from);
  const b = await centre(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  if (drop) await page.mouse.up();
}

test('one tap on the stock draws one card and two fast taps draw two', async ({ page, isMobile }) => {
  await open(page);
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/23 cards/);
  await expect(pile(page, 'waste').locator('[data-card]')).toHaveCount(1);

  const { x, y } = await centre(stock(page));
  if (isMobile) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.dblclick(x, y);
  }
  await expect(stock(page)).toHaveAccessibleName(/21 cards/);
  await expect(page.getByRole('group', { name: 'Waste, 3 cards' })).toBeVisible();
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
});

test('the stock turns over when it runs out, keeping every card', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 24; i++) await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/empty/);
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  await expect(pile(page, 'waste').locator('[data-card]')).toHaveCount(0);
});

test('tapping a card marks where it can go, and tapping there moves it', async ({ page }) => {
  await open(page);
  await cardIn(page, 'C6').click();
  await expect(cardIn(page, 'C6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-target="true"]')).toHaveCount(1);
  await expect(pile(page, 'tableau-3')).toHaveAttribute('data-target', 'true');
  await expect(cardIn(page, 'H7').getByRole('button')).toHaveAccessibleName(/^7 of hearts.*can move here/);

  await cardIn(page, 'H7').click();
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
  await expect(page.locator('[data-target="true"]')).toHaveCount(0);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('6 of clubs moved to column 4');
});

test('an illegal tap moves the selection, and a tap elsewhere clears it', async ({ page }) => {
  await open(page);
  const pressed = page.locator('[data-card]:has([aria-pressed="true"])');
  await cardIn(page, 'C6').click();
  await cardIn(page, 'H11').click();
  await expect(pressed).toHaveAttribute('data-card', 'H11');
  await pile(page, 'foundation-1').click();
  await expect(pressed).toHaveCount(0);
});

test('a card and a whole run can be dragged', async ({ page }) => {
  await open(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'));
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
  await settled(page);

  // The strip of the 7 that shows above the 6.
  const box = (await cardIn(page, 'H7').boundingBox())!;
  const to = await centre(cardIn(page, 'S8'));
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(pile(page, 'tableau-4')).toHaveAttribute('data-target', 'true');
  await page.mouse.up();
  await expect(pile(page, 'tableau-4').locator('[data-card="H7"]')).toHaveCount(1);
  await expect(pile(page, 'tableau-4').locator('[data-card="C6"]')).toHaveCount(1);
  // The click that ends a drag is not also a tap.
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
});

test('a card dropped nowhere legal goes back', async ({ page }) => {
  await open(page);
  const before = await layout(page);
  const home = await cardIn(page, 'H11').boundingBox();
  await drag(page, cardIn(page, 'H11'), cardIn(page, 'S7'));
  await settled(page);
  expect(await layout(page)).toEqual(before);
  expect(await cardIn(page, 'H11').boundingBox()).toEqual(home);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
});

/** Picks a card up by its middle, visits each offset from there, and lets go at the last. */
async function dragBy(page: Page, id: string, ...offsets: [number, number][]) {
  const { x, y } = await centre(cardIn(page, id));
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [dx, dy] of offsets) await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
  await settled(page);
}

// The 7 of hearts may go on the 8 of spades in the very next column.
for (const [kind, offsets] of [
  ['nudged down', [[0, 8]]],
  ['nudged towards a legal column', [[8, 0]]],
  ['dragged a little way down', [[0, 60]]],
  ['dragged down and brought back', [[0, 200], [0, 0]]],
  ['taken to a legal column and brought back', [[60, 20], [3, 3]]],
] as [string, [number, number][]][]) {
  test(`a card ${kind} stays at home`, async ({ page }) => {
    await open(page);
    const before = await layout(page);
    await dragBy(page, 'H7', ...offsets);
    expect(await layout(page)).toEqual(before);
    await expect(button(page, 'Undo')).toBeDisabled();
  });
}

test('a card nudged up under a foundation that would take it stays at home', async ({ page }) => {
  const state = nearlyWon();
  // The queen of spades alone in column 4, right below the spades.
  state.tableau = [[card('H13')], [card('S13')], [card('D13')], [card('S12')], [card('C13')], [], []];
  await seedState(page, state);
  await page.goto('/solitaire');
  await cardIn(page, 'S12').waitFor();
  await dragBy(page, 'S12', [0, -8]);
  await expect(pile(page, 'tableau-3').locator('[data-card="S12"]')).toHaveCount(1);
  // Most of the way up is still a drop on the foundation.
  const { height } = (await cardIn(page, 'S12').boundingBox())!;
  await dragBy(page, 'S12', [0, -height * 0.7]);
  await expect(pile(page, 'foundation-0').locator('[data-card="S12"]')).toHaveCount(1);
});

test('a card dropped a little over halfway to a legal column lands there', async ({ page }) => {
  await open(page);
  const from = (await cardIn(page, 'H7').boundingBox())!;
  const to = (await cardIn(page, 'S8').boundingBox())!;
  await dragBy(page, 'H7', [(to.x - from.x) * 0.55, 30]);
  await expect(pile(page, 'tableau-4').locator('[data-card="H7"]')).toHaveCount(1);
});

// The 6 of clubs may go on the 7 of hearts two columns away, but not on the 10 of hearts between.
const columnsApart = async (page: Page) =>
  (await cardIn(page, 'H10').boundingBox())!.x - (await cardIn(page, 'C6').boundingBox())!.x;

test('a card dropped mostly on a pile that cannot take it goes home, not to the legal pile beside', async ({ page }) => {
  await open(page);
  const before = await layout(page);
  await dragBy(page, 'C6', [(await columnsApart(page)) * 1.35, 30]);
  expect(await layout(page)).toEqual(before);
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('a slight overlap with a pile that cannot take the card does not stop a drop beside it', async ({ page }) => {
  await open(page);
  await dragBy(page, 'C6', [(await columnsApart(page)) * 1.55, 30]);
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
});

test('a low drop on a foundation counts, though the card also covers the column below', async ({ page }) => {
  await seedState(page, nearlyWon());
  await open(page, '/solitaire');
  const from = (await cardIn(page, 'S12').boundingBox())!;
  const to = (await pile(page, 'foundation-0').boundingBox())!;
  await dragBy(page, 'S12', [to.x - from.x, to.y - from.y + to.height * 0.4]);
  await expect(pile(page, 'foundation-0').locator('[data-card="S12"]')).toHaveCount(1);
});

test('a card dropped mostly on the stock goes home', async ({ page }) => {
  const state = nearlyWon();
  // The first column is free for a king, right below the stock.
  state.tableau = [[], [card('H13'), card('S12')], [card('S13')], [card('D13')], [], [], []];
  state.stock = [card('C13', false)];
  await seedState(page, state);
  await open(page, '/solitaire');
  const from = (await cardIn(page, 'D13').boundingBox())!;
  const to = (await stock(page).boundingBox())!;
  const before = await layout(page);
  await dragBy(page, 'D13', [to.x - from.x, to.y - from.y + to.height * 0.3]);
  expect(await layout(page)).toEqual(before);
});

test('the wheel does not scroll the page during a drag, and does afterwards', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse only');
  await open(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'S7'), false);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.mouse.up();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('a drag ends when the mouse button turns out to be up', async ({ page }) => {
  await open(page);
  const before = await layout(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'), false);
  await expect(page.locator('[data-dragging]')).toHaveCount(1);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 0, clientX: 90, clientY: 90 }),
    ),
  );
  await expect(page.locator('[data-dragging]')).toHaveCount(0);
  await page.mouse.up();
  expect(await layout(page)).toEqual(before);
});

test('a press with Ctrl held does not pick a card up', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Control');
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'), false);
  await expect(page.locator('[data-dragging]')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Control');
});

test('the first move on a seeded deal takes the seed out of the address, so a reload keeps the game', async ({ page }) => {
  await open(page);
  await expect(page).toHaveURL(DEAL);
  await stock(page).click();
  await expect(page).toHaveURL('/solitaire');
  await settled(page);
  const before = await layout(page);
  await page.reload();
  await expect(stock(page)).toHaveAccessibleName(/23 cards/);
  expect(await layout(page)).toEqual(before);
});

test('a held key repeats no moves but still scrolls', async ({ page }) => {
  await open(page);
  await stock(page).focus();
  const stopped = await page.evaluate(() =>
    ['Enter', ' ', 'PageDown', 'End', 'ArrowDown', 'Tab'].filter(
      (key) =>
        !document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true }),
        ),
    ),
  );
  expect(stopped).toEqual(['Enter', ' ']);
});

test('Escape abandons a drag, and the game goes on', async ({ page }) => {
  await open(page);
  const before = await layout(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'), false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await settled(page);
  expect(await layout(page)).toEqual(before);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'));
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
});

test('a finger drags without scrolling, and a second finger or a cancel does no harm', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only');
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points });
  const before = await layout(page);
  const a = await centre(cardIn(page, 'C6'));
  const b = await centre(cardIn(page, 'H7'));
  const second = { ...(await centre(cardIn(page, 'S9'))), id: 2 };
  const half = { x: (a.x + b.x) / 2, y: a.y + 40 };

  await touch('touchStart', [{ ...a, id: 1 }]);
  await touch('touchMove', [{ ...half, id: 1 }]);
  await touch('touchMove', [{ ...b, id: 1 }]);
  await touch('touchCancel', []);
  await settled(page);
  expect(await layout(page)).toEqual(before);

  await touch('touchStart', [{ ...a, id: 1 }]);
  await touch('touchMove', [{ ...half, id: 1 }]);
  await touch('touchStart', [{ ...half, id: 1 }, second]);
  await touch('touchMove', [{ ...b, id: 1 }, { ...second, y: second.y + 60 }]);
  await touch('touchEnd', []);
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
  await expect(pile(page, 'tableau-6').locator('[data-card="S9"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a double-tap sends a card to a foundation', async ({ page, isMobile }) => {
  await open(page);
  await stock(page).click();
  await settled(page);
  const { x, y } = await centre(cardIn(page, 'D1'));
  if (isMobile) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.dblclick(x, y);
  }
  await expect(pile(page, 'foundation-0').locator('[data-card="D1"]')).toHaveCount(1);
  await expect(pile(page, 'waste').locator('[data-card]')).toHaveCount(0);
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
});

test('Undo goes back through every move to the first deal', async ({ page }) => {
  await open(page);
  const undo = button(page, 'Undo');
  await expect(undo).toBeDisabled();
  const first = await layout(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'));
  await settled(page);
  const second = await layout(page);
  expect(second).not.toEqual(first);
  await stock(page).click();
  await undo.click();
  expect(await layout(page)).toEqual(second);
  await undo.click();
  expect(await layout(page)).toEqual(first);
  await expect(undo).toBeDisabled();
  // Back at an untouched deal, there is nothing to come back to.
  expect(await stored(page, SAVE)).toBeNull();
});

test('a reload brings the game back', async ({ page }) => {
  await open(page);
  expect(await stored(page, SAVE)).toBeNull();
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'));
  await stock(page).click();
  await settled(page);
  const before = await layout(page);
  await open(page, '/solitaire');
  expect(await layout(page)).toEqual(before);
  await expect(page.getByText("couldn't be opened")).toHaveCount(0);
});

for (const [kind, text] of [
  ['is not JSON', 'junk'],
  ['comes from an older version', JSON.stringify({ version: 0, savedAt: 1, data: nearlyWon() })],
  ['is missing cards', JSON.stringify({ version: 1, savedAt: 1, data: { ...nearlyWon(), tableau: [[], [], [], [], [], [], []] } })],
] as const) {
  test(`a save that ${kind} gives a message and a fresh deal`, async ({ page }) => {
    await seedSave(page, text);
    await open(page, '/solitaire');
    const message = page.getByText("Your old game couldn't be opened, so here's a fresh deal.");
    await expect(message).toBeVisible();
    await stock(page).click();
    await expect(stock(page)).toHaveAccessibleName(/23 cards/);
    await expect(message).toHaveCount(0);
  });
}

test('New game asks first only once a move has been made', async ({ page }) => {
  await open(page);
  const newGame = button(page, 'New game');
  const question = page.getByRole('dialog', { name: 'Bury this game and deal a new one?' });
  const first = await layout(page);
  await newGame.click();
  await expect(question).toHaveCount(0);
  await expect.poll(() => layout(page)).not.toEqual(first);
  await expect(page).toHaveURL('/solitaire');
  expect(await stored(page, STATS)).toBeNull();
  await settled(page);

  await stock(page).click();
  const played = await layout(page);
  await newGame.click();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Keep playing' }).click();
  await expect(question).toHaveCount(0);
  await expect(newGame).toBeFocused();
  expect(await layout(page)).toEqual(played);

  await newGame.click();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(newGame).toBeFocused();

  await newGame.click();
  await question.getByRole('button', { name: 'Deal a new one' }).click();
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
  expect(await stored(page, SAVE)).toBeNull();
});

test('a move can be made with the keyboard alone', async ({ page }) => {
  await open(page);
  const focused = () => page.evaluate(() => document.activeElement?.closest('[data-card]')?.getAttribute('data-card'));
  const tabTo = async (id: string) => {
    for (let i = 0; i < 40 && (await focused()) !== id; i++) await page.keyboard.press('Tab');
    expect(await focused()).toBe(id);
  };
  await tabTo('C6');
  await page.keyboard.press('Enter');
  await expect(cardIn(page, 'C6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
  await page.keyboard.press('Space');
  await tabTo('H7');
  await page.keyboard.press('Enter');
  await expect(pile(page, 'tableau-3').locator('[data-card="C6"]')).toHaveCount(1);
  expect(await focused()).toBe('C6');
});

test('a nearly won game finishes, shows the result and counts one win', async ({ page }) => {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').click();
  await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
  await expect(button(page, 'Undo')).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Try another' })).toHaveAttribute('href', '/#games');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(await stored(page, SAVE)).toBeNull();

  await page.reload();
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('Play again after a win deals at once', async ({ page }) => {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').click();
  await button(page, 'Play again').click();
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  await expect(stock(page)).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('tapping about while the game finishes does no harm', async ({ page }) => {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await page.evaluate(async () => {
    const find = (text: string) =>
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    while (!find('Finish')) await new Promise(requestAnimationFrame);
    find('Finish')!.click();
    while (!find('Play again')) {
      find('Undo')?.click();
      find('New game')?.click();
      document.querySelectorAll<HTMLElement>('[data-card] button, [data-stock]').forEach((b) => b.click());
      await new Promise((done) => setTimeout(done, 15));
    }
  });
  await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('with reduced motion Finish completes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').click();
  await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible({ timeout: 200 });
});

test('draw three applies to the next deal and is remembered', async ({ page }) => {
  await open(page);
  await button(page, 'Settings').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('radio', { name: /three/i }).check();
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(button(page, 'Settings')).toBeFocused();
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/23 cards/);

  await button(page, 'New game').click();
  await button(page, 'Deal a new one').click();
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/21 cards/);
  await page.reload();
  await button(page, 'Settings').click();
  await expect(settings.getByRole('radio', { name: /three/i })).toBeChecked();
});

test('a nonsense draw setting and a nonsense seed are ignored', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gt:setting:solitaire:draw', '"seven"'));
  await open(page, '/solitaire?seed=pirate');
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/23 cards/);
});

test('the game plays when storage is blocked', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    }),
  );
  await open(page);
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/23 cards/);
  expect(errors).toEqual([]);
});

const blockStorage = (page: Page) =>
  page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    }),
  );
/** Reading still works. */
const fillStorage = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });

for (const [kind, spoil] of [['blocked', blockStorage], ['full', fillStorage]] as const) {
  test(`with storage ${kind}, draw three can be chosen and a game outlives a visit to another tab`, async ({ page }) => {
    await spoil(page);
    await open(page);
    await button(page, 'Settings').click();
    await page.getByRole('radio', { name: /three/i }).check();
    await button(page, 'Done').click();
    await button(page, 'New game').click();
    await expect(stock(page)).toHaveAccessibleName(/Draw three/);
    await stock(page).click();
    await comeBack(page);
    await expect(stock(page)).toHaveAccessibleName(/21 cards/);
    await expect(button(page, 'Undo')).toBeEnabled();
  });
}

/** What the browser says when the visitor returns to this tab, or to this page with Back. */
const comeBack = (page: Page) =>
  page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
const envelope = (data: SolitaireState) => JSON.stringify({ version: 1, savedAt: 5, data });
/** Another page saved this. A page is not told of its own writes, so it has yet to find out. */
const saveElsewhere = (page: Page, data: SolitaireState | null) =>
  page.evaluate(
    ([key, text]) => (text ? localStorage.setItem(key!, text) : localStorage.removeItem(key!)),
    [SAVE, data && envelope(data)] as const,
  );

for (const [how, name] of [['pageshow', 'the Back button'], ['visibilitychange', 'a return to the tab']] as const) {
  test(`${name} brings up newer progress instead of the old game`, async ({ page }) => {
    await open(page);
    await stock(page).click();
    await cardIn(page, 'C6').click();
    await button(page, 'New game').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await saveElsewhere(page, tallColumn());
    await page.evaluate((type) => {
      if (type === 'pageshow') window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
      else document.dispatchEvent(new Event(type));
    }, how);
    await expect(pile(page, 'tableau-6').locator('[data-card]')).toHaveCount(19);
    // The question was about the old game.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, 'Undo')).toBeDisabled();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
    await stock(page).click();
    expect((await stored(page, SAVE)).data.moves).toBe(41);
  });
}

test('coming back with nothing new leaves the game, its Undo and its selection alone', async ({ page }) => {
  await open(page);
  await stock(page).click();
  await cardIn(page, 'C6').click();
  await settled(page);
  const before = await layout(page);
  await comeBack(page);
  expect(await layout(page)).toEqual(before);
  await expect(button(page, 'Undo')).toBeEnabled();
  await expect(cardIn(page, 'C6').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});

test('coming back keeps a seeded deal and a won game on the table', async ({ page }) => {
  await seedState(page, nearlyWon());
  await open(page);
  const before = await layout(page);
  await comeBack(page);
  expect(await layout(page)).toEqual(before);

  await page.goto('/solitaire');
  await button(page, 'Finish').click();
  const heading = page.getByRole('heading', { name: 'You found the treasure!' });
  await expect(heading).toBeVisible();
  await comeBack(page);
  await expect(heading).toBeVisible();
});

test('newer progress drops a drag in the hand', async ({ page }) => {
  await open(page);
  await drag(page, cardIn(page, 'C6'), cardIn(page, 'H7'), false);
  await saveElsewhere(page, tallColumn());
  await comeBack(page);
  await expect(page.locator('[data-dragging]')).toHaveCount(0);
  await page.mouse.up();
  await expect(pile(page, 'tableau-6').locator('[data-card]')).toHaveCount(19);
  expect((await stored(page, SAVE)).data.moves).toBe(40);
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/32 cards/);
});

test('newer progress stops a running Finish', async ({ page }) => {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').waitFor();
  await page.evaluate(
    ([key, text]) => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Finish')!.click();
      localStorage.setItem(key!, text!);
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    },
    [SAVE, envelope(tallColumn())],
  );
  await page.waitForTimeout(600);
  expect((await stored(page, SAVE)).data).toEqual(tallColumn());
  expect(await stored(page, STATS)).toBeNull();
  await stock(page).click();
  await expect(stock(page)).toHaveAccessibleName(/32 cards/);
});

test('two tabs play one game: each picks up what the other saved', async ({ page, context }) => {
  await open(page);
  await stock(page).click();
  const other = await context.newPage();
  await open(other, '/solitaire');
  for (let i = 0; i < 3; i++) await stock(other).click();
  await expect(stock(page)).toHaveAccessibleName(/20 cards/);
  await expect(button(page, 'Undo')).toBeDisabled();
  await stock(page).click();
  await expect(stock(other)).toHaveAccessibleName(/19 cards/);
  expect((await stored(page, SAVE)).data.moves).toBe(5);
});

test('a game open in two tabs is counted once when it is won', async ({ page, context }) => {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').waitFor();
  const other = await context.newPage();
  await other.goto('/solitaire');
  await button(other, 'Finish').click();
  await expect(other.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
  // The game is over, so this tab gets a new one.
  await expect(stock(page)).toHaveAccessibleName(/24 cards/);
  await expect(button(page, 'Finish')).toHaveCount(0);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(await stored(page, SAVE)).toBeNull();
  await expect(other.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
});

test.describe('a save from a newer version of the site', () => {
  const NEWER = JSON.stringify({ version: 2, savedAt: 9, data: { shape: 'new' } });
  const saved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), SAVE);
  /** Written by a second tab, so this one hears of it. */
  const saveNewer = async (page: Page) => {
    const other = await page.context().newPage();
    await other.goto('/');
    await other.evaluate(([key, text]) => localStorage.setItem(key!, text!), [SAVE, NEWER]);
    await comeBack(page);
    return other;
  };

  test('is left alone by an open tab, which keeps its table and plays on', async ({ page }) => {
    await open(page);
    await stock(page).click();
    await stock(page).click();
    await settled(page);
    const before = await layout(page);
    const other = await saveNewer(page);
    await page.waitForTimeout(200);
    expect(await layout(page)).toEqual(before);

    await button(page, 'Undo').click();
    await expect(stock(page)).toHaveAccessibleName(/23 cards/);
    await button(page, 'Undo').click();
    await stock(page).click();
    expect(await saved(page)).toBe(NEWER);
    await button(page, 'New game').click();
    await button(page, 'Deal a new one').click();
    await expect(stock(page)).toHaveAccessibleName(/24 cards/);
    await stock(page).click();
    expect(await saved(page)).toBe(NEWER);

    // The newer game ends. It was never this table's game, which can be saved again.
    await other.evaluate((key) => localStorage.removeItem(key), SAVE);
    await page.waitForTimeout(200);
    await expect(stock(page)).toHaveAccessibleName(/23 cards/);
    await stock(page).click();
    expect((await stored(page, SAVE)).data.moves).toBe(2);
  });

  test('is left alone by a win', async ({ page }) => {
    await seedState(page, nearlyWon());
    await page.goto('/solitaire');
    await button(page, 'Finish').waitFor();
    await saveNewer(page);
    await button(page, 'Finish').click();
    await expect(page.getByRole('heading', { name: 'You found the treasure!' })).toBeVisible();
    expect(await saved(page)).toBe(NEWER);
    expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
    await button(page, 'Play again').click();
    await stock(page).click();
    expect(await saved(page)).toBe(NEWER);
  });

  test('is left alone by the homepage and by a fresh visit, which says so and can be played', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await seedSave(page, NEWER);
    await page.goto('/');
    await page.getByRole('region', { name: 'Continue playing' }).getByRole('link', { name: 'Solitaire' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      "This page is out of date and can't open your saved game. Reload to try again. Games played here won't be saved.",
    );
    await expect(stock(page)).toHaveAccessibleName(/24 cards/);
    await stock(page).click();
    await expect(stock(page)).toHaveAccessibleName(/23 cards/);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await saved(page)).toBe(NEWER);
    expect(errors).toEqual([]);
  });
});

test('the table fits the screen without scrolling', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  for (const id of ['C6', 'S9']) await expect(cardIn(page, id)).toBeInViewport({ ratio: 1 });
  const { width, bottom } = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    bottom: document.querySelector('.board')!.getBoundingClientRect().bottom - innerHeight,
  }));
  expect(width).toBe(0);
  expect(bottom).toBeLessThanOrEqual(0);
});

test('every card in the tallest column can be reached', async ({ page }) => {
  await seedState(page, tallColumn());
  await open(page, '/solitaire');
  const cards = pile(page, 'tableau-6').locator('[data-card][data-up="true"]');
  await expect(cards).toHaveCount(13);
  const boxes = await Promise.all((await cards.all()).map((c) => c.boundingBox()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y - boxes[i - 1]!.y).toBeGreaterThan(17);
  await cards.nth(3).click({ position: { x: 20, y: 6 } });
  await expect(cards.nth(3).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('Rules jumps to the rules, which say that not every deal can be won', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Rules' }).click();
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Can every deal be won?' })).toBeVisible();
  await expect(page.getByText(/^No\./)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to games' })).toHaveAttribute('href', '/#games');
});

test('nothing is requested from another address', async ({ page, baseURL }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  await open(page);
  await stock(page).click();
  await page.waitForLoadState('networkidle');
  expect(
    requested.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin),
  ).toEqual([]);
});
