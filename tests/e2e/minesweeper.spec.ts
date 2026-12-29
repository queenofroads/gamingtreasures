import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { minesweeper, SIZES, type MinesweeperSize, type MinesweeperState } from '../../src/games/minesweeper/engine';

const SAVE = 'gt:game:minesweeper';
const STATS = 'gt:stats:minesweeper';
const SIZE = 'gt:setting:minesweeper:size';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const grid = (page: Page) => page.getByRole('grid');
/** Named by the row and column a player sees, from 1. */
const at = (page: Page, row: number, col: number) =>
  page.getByRole('gridcell', { name: new RegExp(`^Row ${row}, column ${col}, `) });
const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const board = (page: Page) =>
  page.getByRole('gridcell').evaluateAll((cells) => cells.map((c) => c.getAttribute('aria-label')));

/** Stored before the first visit only, so a reload meets whatever the game left. */
const seed = (page: Page, items: Record<string, unknown>) =>
  page.addInitScript((all) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, JSON.stringify(value));
  }, items);
const seedState = (page: Page, data: MinesweeperState) =>
  seed(page, { [SAVE]: { version: 1, savedAt: 5, data } });

async function open(page: Page, path = '/minesweeper?seed=4') {
  await page.goto(path);
  await expect(page.getByRole('gridcell').first()).toBeVisible();
}

/**
 * All ten mines of a small field stand in its first two rows:
 *   * * * * * * * * *
 *   * 3 3 3 3 3 3 3 2
 *   1 1 0 0 ...
 * Only the second row's safe cells and the first cell of the third row are still shut.
 */
function topRow(): MinesweeperState {
  const start = minesweeper.create(1, { size: 'small' });
  const mines = start.mines.map((_, c) => c < 10);
  const open = start.open.map((_, c) => c > 18);
  return { ...start, mines, open, moves: 3 };
}
/** A field with mines at random, its middle opened. */
const begun = (size: MinesweeperSize) => {
  const start = minesweeper.create(7, { size });
  return minesweeper.apply(start, { type: 'reveal', cell: Math.floor(start.height / 2) * start.width + 8 });
};

test('the first dig is safe and opens an area, and digging a cell says what is near', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await at(page, 1, 1).click();
  await expect(at(page, 1, 1)).toHaveAccessibleName('Row 1, column 1, clear');
  await expect(page.getByRole('status')).toHaveText(/cells opened\.$/);
  expect((await stored(page, SAVE)).data.moves).toBe(1);
});

test('every cell cleared wins, and is counted once', async ({ page }) => {
  await seedState(page, topRow());
  await open(page, '/minesweeper');
  await at(page, 3, 1).click();
  for (let col = 2; col <= 9; col++) await at(page, 2, col).click();
  await expect(page.getByRole('heading', { name: 'The field is clear!' })).toBeFocused();
  await expect(page.getByText('You found all 10 mines in 12 moves.')).toBeVisible();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(await stored(page, SAVE)).toBeNull();
  await button(page, 'Play again').click();
  await expect(page.getByRole('gridcell', { name: /hidden$/ })).toHaveCount(81);
  await expect(page.locator('[data-cell="40"]')).toBeFocused();
});

test('a mine ends the game and the field shows every mine and wrong flag', async ({ page }) => {
  await seedState(page, topRow());
  await open(page, '/minesweeper');
  await at(page, 1, 1).click({ button: 'right' });
  await at(page, 2, 5).click({ button: 'right' });
  await at(page, 1, 4).click();
  await expect(page.getByRole('heading', { name: 'Boom! That was a mine.' })).toBeFocused();
  await expect(page.getByText('1 flag was wrong, marked with a cross.')).toBeVisible();
  await expect(at(page, 1, 4)).toHaveAccessibleName(/the mine you hit$/);
  await expect(at(page, 1, 1)).toHaveAccessibleName(/, flag$/);
  await expect(at(page, 2, 5)).toHaveAccessibleName(/wrong flag, no mine here$/);
  await expect(page.getByRole('gridcell', { name: /, a mine$/ })).toHaveCount(8);
  await expect(button(page, 'Play again')).toBeInViewport({ ratio: 1 });
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });

  const after = await board(page);
  await at(page, 3, 1).click();
  expect(await board(page)).toEqual(after);
  await button(page, 'Play again').click();
  await expect(page.getByRole('gridcell', { name: /hidden$/ })).toHaveCount(81);
});

test('right click and the Flag switch place and remove flags, and a flag cannot be dug', async ({ page }) => {
  await open(page);
  const left = page.locator('.left strong');
  await at(page, 2, 2).click({ button: 'right' });
  await expect(at(page, 2, 2)).toHaveAccessibleName(/flag$/);
  await expect(left).toHaveText('9');
  await expect(page.getByRole('status')).toHaveText('Flag on row 2, column 2. 9 mines left.');
  await at(page, 2, 2).click();
  await expect(at(page, 2, 2)).toHaveAccessibleName(/flag$/);

  await page.getByText('Flag', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Flag' })).toBeChecked();
  await at(page, 2, 2).click();
  await at(page, 5, 5).click();
  await expect(at(page, 2, 2)).toHaveAccessibleName(/hidden$/);
  await expect(at(page, 5, 5)).toHaveAccessibleName(/flag$/);
  await page.getByText('Dig', { exact: true }).click();
  await at(page, 1, 1).click();
  await expect(at(page, 1, 1)).toHaveAccessibleName(/(clear|near)$/);
});

test('digging on a satisfied number opens its neighbours, but not in Flag mode', async ({ page }) => {
  await seedState(page, topRow());
  await open(page, '/minesweeper');
  // The 1 at row 3, column 2 touches the mine at row 2, column 1.
  await at(page, 2, 1).click({ button: 'right' });
  await page.getByText('Flag', { exact: true }).click();
  await at(page, 3, 2).click();
  await expect(at(page, 2, 2)).toHaveAccessibleName(/hidden$/);
  await page.getByText('Dig', { exact: true }).click();
  await at(page, 3, 2).click();
  await expect(at(page, 2, 2)).toHaveAccessibleName(/mines near$/);
  await expect(at(page, 3, 1)).toHaveAccessibleName(/1 mine near$/);
});

test('the keyboard alone moves, digs and flags', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Rules' }).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  await expect(at(page, 5, 5)).toBeFocused();
  for (const [key, row, col] of [
    ['ArrowLeft', 5, 4], ['ArrowUp', 4, 4], ['Home', 4, 1], ['ArrowLeft', 4, 1],
    ['Control+End', 9, 9], ['ArrowDown', 9, 9], ['Control+Home', 1, 1], ['ArrowRight', 1, 2],
  ] as const) {
    await page.keyboard.press(key);
    await expect(at(page, row, col)).toBeFocused();
  }
  await page.keyboard.press('f');
  await expect(at(page, 1, 2)).toHaveAccessibleName(/flag$/);
  await page.keyboard.press('Enter');
  await expect(at(page, 1, 2)).toHaveAccessibleName(/flag$/);
  await page.keyboard.press('f');
  await page.keyboard.press('Space');
  await expect(at(page, 1, 2)).toHaveAccessibleName(/(clear|near)$/);
  await expect(at(page, 1, 2)).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test.describe('on a touch screen', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'touch only'));

  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    return (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  }
  const panned = (page: Page) => page.locator('.pan').evaluate((el) => el.scrollLeft);
  const middle = async (page: Page) => {
    const box = (await page.locator('.pan').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test('a tap digs', async ({ page }) => {
    await open(page);
    await at(page, 1, 1).tap();
    await expect(at(page, 1, 1)).toHaveAccessibleName(/clear$/);
  });

  test('holding a finger on a cell flags it, and lifting the finger does nothing more', async ({ page }) => {
    await open(page);
    const touch = await finger(page);
    const box = (await at(page, 4, 4).boundingBox())!;
    await touch('touchStart', box.x + 15, box.y + 15);
    await expect(at(page, 4, 4)).toHaveAccessibleName(/flag$/);
    await page.waitForTimeout(500);
    await touch('touchEnd');
    await page.waitForTimeout(400);
    await expect(at(page, 4, 4)).toHaveAccessibleName(/flag$/);
    expect((await stored(page, SAVE)).data.moves).toBe(1);
  });

  for (const size of ['medium', 'large'] as const) {
    test(`the ${size} field pans inside its frame without a dig or a flag`, async ({ page }) => {
      await seed(page, { [SIZE]: size });
      await open(page);
      const touch = await finger(page);
      const before = await board(page);
      const start = await panned(page);
      const { x, y } = await middle(page);
      // Swipes to both sides, a slow start, straight up, and a wobble too small to pan.
      for (const [dx, dy, wait] of [[-120, 6, 0], [90, -20, 0], [-60, 0, 250], [0, -160, 0], [14, 0, 0]] as const) {
        await touch('touchStart', x, y);
        await page.waitForTimeout(wait);
        for (let i = 1; i <= 6; i++) await touch('touchMove', x + (dx * i) / 6, y + (dy * i) / 6);
        await touch('touchEnd');
        await page.waitForTimeout(150);
        if (dx === -120) expect(await panned(page)).toBeGreaterThan(start + 60);
      }
      await page.waitForTimeout(500);
      expect(await board(page)).toEqual(before);
      expect(await stored(page, SAVE)).toBeNull();
      expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    });
  }

  test('a touch that stops a gliding field does not dig', async ({ page }) => {
    await seed(page, { [SIZE]: 'large' });
    await open(page);
    const touch = await finger(page);
    const { x, y } = await middle(page);
    await page.locator('.pan').evaluate((el) => {
      let left = 40;
      const glide = () => {
        el.scrollLeft += 3;
        if (left--) requestAnimationFrame(glide);
      };
      glide();
    });
    await page.waitForTimeout(150);
    await touch('touchStart', x, y);
    await touch('touchEnd');
    await page.waitForTimeout(900);
    expect(await stored(page, SAVE)).toBeNull();
  });

  test('both ends of the large field can be reached and dug', async ({ page }) => {
    await seed(page, { [SIZE]: 'large' });
    await open(page);
    for (const [row, col] of [[1, 1], [16, 30]] as const) {
      await at(page, row, col).scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await page.getByText('Flag', { exact: true }).click();
      await at(page, row, col).tap();
      await expect(at(page, row, col)).toHaveAccessibleName(/flag$/);
    }
  });
});

for (const size of ['small', 'medium', 'large'] as const) {
  test(`the ${size} field fits the screen, playing and lost, with cells that can be tapped`, async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
    await seedState(page, begun(size));
    await open(page, '/minesweeper');
    const { width, height } = SIZES[size];
    await expect(page.getByRole('gridcell')).toHaveCount(width * height);
    const look = () =>
      page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        below: document.querySelector('.board')!.getBoundingClientRect().bottom - innerHeight,
        frame: document.querySelector('.sheet')!.getBoundingClientRect().right - innerWidth,
        pans: document.querySelector('.pan')!.scrollWidth - document.querySelector('.pan')!.clientWidth,
        cell: document.querySelector('.cell')!.getBoundingClientRect().width,
      }));
    const playing = await look();
    expect(playing.sideways).toBe(0);
    expect(playing.below).toBeLessThanOrEqual(0.5);
    expect(playing.frame).toBeLessThan(0);
    expect(playing.cell).toBeGreaterThanOrEqual(30);
    expect(playing.pans > 1).toBe(isMobile && size !== 'small');

    const mine = begun(size).mines.indexOf(true);
    await page.locator(`[data-cell="${mine}"]`).click();
    await expect(page.getByRole('heading', { name: /^Boom/ })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(`[data-cell="${mine}"]`)).toBeInViewport({ ratio: 0.9 });
    for (const name of ['Play again', 'Try another']) {
      await expect(page.getByText(name)).toBeInViewport({ ratio: 1 });
    }
    expect((await look()).below).toBeLessThanOrEqual(0.5);
  });
}

test('the bar, switch and size button are easy to tap', async ({ page }) => {
  await open(page);
  for (const target of [button(page, /^Size/), page.locator('.switch label').first(), page.locator('.switch label').last()]) {
    const box = (await target.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
});

test('a size chosen before the first dig changes the field at once', async ({ page }) => {
  await open(page);
  await button(page, /^Size/).click();
  const dialog = page.getByRole('dialog', { name: 'Size' });
  await dialog.getByRole('radio', { name: /Medium/ }).check();
  await expect(page.locator('[data-cell]')).toHaveCount(256);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(button(page, /^Size/)).toBeFocused();
  await expect(button(page, /^Size/)).toHaveAccessibleName('Size Medium');
  expect(await stored(page, STATS)).toBeNull();
  await page.reload();
  await expect(page.locator('[data-cell]')).toHaveCount(256);
});

test('a size chosen during a game waits for the next one, or starts when asked', async ({ page }) => {
  await open(page);
  await at(page, 1, 1).click();
  await button(page, 'Settings').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toContainText('This is the game you are playing.');
  await dialog.getByRole('radio', { name: /Large/ }).check();
  await expect(dialog).toContainText('This starts with the next one.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);

  await button(page, /^Size/).click();
  await button(page, 'Bury this game and start large now').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('gridcell')).toHaveCount(480);
  await expect(grid(page)).toHaveAccessibleName('Large field, 16 rows and 30 columns');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('New game asks only once a move has been made', async ({ page }) => {
  await open(page);
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await at(page, 1, 1).click();
  await button(page, 'New game').click();
  await button(page, 'Keep playing').click();
  await expect(page.getByRole('gridcell', { name: /hidden$/ })).not.toHaveCount(81);
  await button(page, 'New game').click();
  await button(page, 'Start a new one').click();
  await expect(page.getByRole('gridcell', { name: /hidden$/ })).toHaveCount(81);
});

test('a reload brings the field back, flags included', async ({ page }) => {
  await seedState(page, begun('large'));
  await open(page, '/minesweeper');
  const shut = page.getByRole('gridcell', { name: /hidden$/ }).first();
  await shut.click({ button: 'right' });
  const before = await board(page);
  await page.reload();
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  expect(await board(page)).toEqual(before);
});

test('a damaged save gives a message and a new field', async ({ page }) => {
  await seed(page, { [SAVE]: { version: 1, savedAt: 1, data: { ...topRow(), mines: [] } } });
  await open(page, '/minesweeper');
  await expect(page.getByRole('alert')).toHaveText("Your old game couldn't be opened, so here's a new one.");
});

for (const size of ['small', 'medium', 'large'] as const) {
  test(`nothing jumps when the ${size} field arrives`, async ({ page }) => {
    await seed(page, { [SIZE]: size });
    // Hold the scripts back so the page is painted before they run.
    await page.route('**/*.js', async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.continue();
    });
    await page.goto('/minesweeper', { waitUntil: 'commit' });
    const places = () =>
      page.evaluate(() =>
        ['.sheet', '.controls', '.switch', '.guide', '.bar'].map((s) => {
          const { x, y, width, height } = document.querySelector(s)!.getBoundingClientRect();
          return [x, y, width, height].map(Math.round);
        }),
      );
    await page.locator('.cells.blank').waitFor();
    await page.locator('.guide').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const before = await places();
    await expect(page.getByRole('gridcell').first()).toBeVisible();
    expect(await places()).toEqual(before);
  });
}

test('a move on the large field redraws only the cells it changes', async ({ page }) => {
  await seedState(page, begun('large'));
  await open(page, '/minesweeper');
  const cell = page.getByRole('gridcell', { name: /hidden$/ }).first();
  const changed = await cell.evaluate(async (el) => {
    const seen = new Set<Node>();
    const watch = new MutationObserver((all) => all.forEach((m) => seen.add((m.target as Element).closest('.cell')!)));
    watch.observe(el.closest('.cells')!, { subtree: true, childList: true, attributes: true });
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await new Promise((done) => setTimeout(done, 100));
    return seen.size;
  });
  // The flag, and the cell that Tab reached before.
  expect(changed).toBeLessThanOrEqual(2);
  expect(changed).toBeGreaterThan(0);
});

test('no serious accessibility problems, at the start, in play, in the settings, lost and won', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const check = async (what: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations
      .filter(({ impact }) => impact === 'serious' || impact === 'critical')
      .map(({ id, nodes }) => `${what}, ${id}: ${nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
    expect(serious).toEqual([]);
  };
  await seedState(page, topRow());
  await open(page);
  await check('start');
  await open(page, '/minesweeper');
  await at(page, 1, 1).click({ button: 'right' });
  await check('play');
  await button(page, /^Size/).click();
  await check('settings');
  await button(page, 'Done').click();
  await at(page, 1, 4).click();
  await page.getByRole('heading', { name: /^Boom/ }).waitFor();
  await check('lost');
  await page.evaluate(([key, data]) => localStorage.setItem(key as string, JSON.stringify({ version: 1, savedAt: 1, data })), [SAVE, topRow()] as const);
  await page.reload();
  await at(page, 3, 1).click();
  for (let col = 2; col <= 9; col++) await at(page, 2, col).click();
  await page.getByRole('heading', { name: 'The field is clear!' }).waitFor();
  await check('won');
});

test('with reduced motion nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedState(page, topRow());
  await open(page, '/minesweeper');
  await at(page, 1, 1).click({ button: 'right' });
  const running = () => page.evaluate(() => document.getAnimations().length);
  expect(await running()).toBe(0);
  await at(page, 1, 4).click();
  await page.getByRole('heading', { name: /^Boom/ }).waitFor();
  expect(await running()).toBe(0);
});

test('a whole visit makes no errors and asks no other site for anything', async ({ page, baseURL }) => {
  const errors: string[] = [];
  const requested: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('request', (request) => requested.push(request.url()));
  await open(page);
  await at(page, 1, 1).click();
  await at(page, 9, 9).click({ button: 'right' });
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  expect(requested.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin)).toEqual([]);
});
