import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { solve, sudoku, type SudokuState } from '../../src/games/sudoku/engine';

const SAVE = 'gt:game:sudoku';
const STATS = 'gt:stats:sudoku';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
/** Named by row and column, from 1. */
const at = (page: Page, row: number, col: number) =>
  page.getByRole('gridcell', { name: new RegExp(`^Row ${row}, column ${col}, `) });
const cell = (page: Page, index: number) => page.locator(`[data-cell="${index}"]`);
const digit = (page: Page, n: number) => button(page, new RegExp(`^(Note )?${n} `));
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
const seedState = (page: Page, data: SudokuState) => seed(page, { [SAVE]: { version: 1, savedAt: 5, data } });

/** The puzzle at ?seed=4, its answer and its empty cells. */
const PUZZLE = sudoku.create(4, { level: 'easy' });
const ANSWER = solve(PUZZLE.givens)!;
const EMPTY = PUZZLE.givens.flatMap((v, c) => (v ? [] : [c]));
/** All filled in but the last `left` cells. */
const nearlyDone = (left: number): SudokuState => ({
  ...PUZZLE,
  values: ANSWER.map((v, c) => (EMPTY.slice(-left).includes(c) ? 0 : v)),
  moves: 30,
});

async function open(page: Page, path = '/sudoku?seed=4') {
  await page.goto(path);
  await expect(page.locator('.cell[aria-selected="true"]')).toBeVisible();
}

test('a cell and then a number fills it in, and the pad counts', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  const target = EMPTY[0]!;
  const value = ANSWER[target]!;
  await cell(page, target).click();
  await expect(cell(page, target)).toHaveAttribute('aria-selected', 'true');
  const left = async () => Number(/(\d+) left/.exec((await digit(page, value).textContent())!)![1]);
  const before = await left();
  await digit(page, value).click();
  await expect(cell(page, target)).toHaveAccessibleName(new RegExp(`, ${value}$`));
  expect(await left()).toBe(before - 1);
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${value} in row`));

  await button(page, 'Erase').click();
  await expect(cell(page, target)).toHaveAccessibleName(/empty$/);
  await expect(button(page, 'Erase')).toBeDisabled();
});

test('the numbers of the puzzle cannot be changed', async ({ page }) => {
  await open(page);
  const given = PUZZLE.givens.findIndex(Boolean);
  await cell(page, given).click();
  await expect(cell(page, given)).toHaveAttribute('aria-readonly', 'true');
  await expect(digit(page, 1)).toBeDisabled();
  await page.keyboard.press(String((PUZZLE.givens[given]! % 9) + 1));
  await page.keyboard.press('Backspace');
  await expect(cell(page, given)).toHaveAccessibleName(new RegExp(`${PUZZLE.givens[given]}, given$`));
  expect(await stored(page, SAVE)).toBeNull();
});

test('given and entered numbers differ by more than colour', async ({ page }) => {
  await open(page);
  await cell(page, EMPTY[0]!).click();
  await page.keyboard.press(String(ANSWER[EMPTY[0]!]));
  const font = (index: number) => cell(page, index).locator('b').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await font(EMPTY[0]!)).not.toBe(await font(PUZZLE.givens.findIndex(Boolean)));
});

test('the player’s numbers are easy to read and do not look like mistakes', async ({ page }) => {
  await open(page);
  const target = EMPTY[0]!;
  const value = ANSWER[target]!;
  await cell(page, target).click();
  await page.keyboard.press(String(value));
  const row = (c: number) => Math.floor(c / 9);
  const apart = (a: number, b: number) =>
    row(a) !== row(b) && a % 9 !== b % 9 && (Math.floor(row(a) / 3) !== Math.floor(row(b) / 3) || Math.floor((a % 9) / 3) !== Math.floor((b % 9) / 3));
  /** The number's colour and its contrast with what is painted under it. */
  const look = () =>
    cell(page, target).evaluate((el) => {
      const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const read = (...colors: string[]) => {
        for (const color of colors) {
          paint.fillStyle = color;
          paint.fillRect(0, 0, 1, 1);
        }
        return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const style = getComputedStyle(el);
      const back = read(style.backgroundColor, /rgba?\([^)]*\)/.exec(style.backgroundImage)![0]);
      const ink = read(getComputedStyle(el.querySelector('b')!).color);
      const [hi, lo] = [light(back), light(ink)].sort((a, b) => b - a);
      return { tint: (el as HTMLElement).dataset.tint ?? 'white', ink, contrast: (hi! + 0.05) / (lo! + 0.05) };
    });
  const see = async (tint: string) => {
    if (tint === 'white') await expect(cell(page, target)).not.toHaveAttribute('data-tint');
    else await expect(cell(page, target)).toHaveAttribute('data-tint', tint);
    const { ink, contrast } = await look();
    expect(contrast, tint).toBeGreaterThanOrEqual(4.5);
    // Blue or teal, never red.
    expect(ink[2]!, tint).toBeGreaterThan(ink[0]! + 80);
  };
  await see('picked');
  await cell(page, EMPTY.find((c) => c !== target && row(c) === row(target))!).click();
  await see('near');
  await cell(page, PUZZLE.givens.findIndex((v, c) => v === value && apart(c, target))).click();
  await see('same');
  await cell(page, PUZZLE.givens.findIndex((v, c) => v && v !== value && apart(c, target))).click();
  await see('white');
});

test('notes are written, removed, and cleared by a number in the same row', async ({ page }) => {
  await open(page);
  // Two empty cells that share a row.
  const first = EMPTY.find((c) => EMPTY.some((d) => d > c && Math.floor(d / 9) === Math.floor(c / 9)))!;
  const second = EMPTY.find((d) => d > first && Math.floor(d / 9) === Math.floor(first / 9))!;
  const value = ANSWER[second]!;
  const other = (value % 9) + 1;
  await cell(page, first).click();
  await button(page, /^Notes/).click();
  await expect(button(page, /^Notes/)).toHaveAttribute('aria-pressed', 'true');
  await digit(page, value).click();
  await digit(page, other).click();
  await expect(cell(page, first)).toHaveAccessibleName(
    new RegExp(`empty, notes ${[value, other].sort().join(', ')}$`),
  );
  await digit(page, other).click();
  await expect(cell(page, first)).toHaveAccessibleName(new RegExp(`empty, notes ${value}$`));
  await button(page, /^Notes/).click();
  await cell(page, second).click();
  await digit(page, value).click();
  await expect(cell(page, first)).toHaveAccessibleName(/empty$/);
  // One Undo brings back both the note and the empty cell.
  await button(page, 'Undo').click();
  await expect(cell(page, first)).toHaveAccessibleName(new RegExp(`notes ${value}$`));
  await expect(cell(page, second)).toHaveAccessibleName(/empty$/);
});

test('Undo goes back to the start', async ({ page }) => {
  await open(page);
  const before = await board(page);
  await expect(button(page, 'Undo')).toBeDisabled();
  for (const c of EMPTY.slice(0, 3)) {
    await cell(page, c).click();
    await page.keyboard.press(String(ANSWER[c]));
  }
  await page.keyboard.press('Control+z');
  await expect(cell(page, EMPTY[2]!)).toHaveAccessibleName(/empty$/);
  await button(page, 'Undo').click();
  await expect(cell(page, EMPTY[1]!)).toHaveAttribute('aria-selected', 'true');
  await button(page, 'Undo').click();
  expect(await board(page)).toEqual(before);
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(await stored(page, SAVE)).toBeNull();
});

test('a repeated number is marked on both cells', async ({ page }) => {
  await open(page);
  const target = EMPTY[0]!;
  const rival = PUZZLE.givens.findIndex((v, c) => v && Math.floor(c / 9) === Math.floor(target / 9));
  await cell(page, target).click();
  await page.keyboard.press(String(PUZZLE.givens[rival]));
  await expect(cell(page, target)).toHaveAccessibleName(/clashes$/);
  await expect(cell(page, rival)).toHaveAccessibleName(/given, clashes$/);
  await expect(page.getByRole('status')).toContainText('It clashes with another');
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-clash]')).toHaveCount(0);
});

test('the picked cell shades its row, column and box, and outlines the same number', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-tint="near"]')).toHaveCount(20);
  const given = PUZZLE.givens.findIndex(Boolean);
  await cell(page, given).click();
  const same = PUZZLE.givens.filter((v) => v === PUZZLE.givens[given]).length - 1;
  await expect(page.locator('[data-tint="same"]')).toHaveCount(same);
});

test('the keyboard alone solves a puzzle', async ({ page }) => {
  await seedState(page, nearlyDone(3));
  await open(page, '/sudoku');
  await page.getByRole('link', { name: 'Rules' }).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  const focused = () => page.evaluate(() => Number((document.activeElement as HTMLElement).dataset.cell));
  for (const target of EMPTY.slice(-3)) {
    for (let now = await focused(); now !== target; now = await focused()) {
      const [down, across] = [Math.floor(target / 9) - Math.floor(now / 9), (target % 9) - (now % 9)];
      await page.keyboard.press(down > 0 ? 'ArrowDown' : down < 0 ? 'ArrowUp' : across > 0 ? 'ArrowRight' : 'ArrowLeft');
    }
    await page.keyboard.press('n');
    await page.keyboard.press('1');
    await expect(cell(page, target)).toHaveAccessibleName(/notes 1$/);
    await page.keyboard.press('n');
    await page.keyboard.press('Shift+Digit2');
    await expect(cell(page, target)).toHaveAccessibleName(/notes 1, 2$/);
    await page.keyboard.press(String(ANSWER[target]));
  }
  await expect(page.getByRole('heading', { name: 'Every number found!' })).toBeFocused();
});

const picked = (page: Page) => page.locator('.cell[aria-selected="true"]');
const pickedIndex = async (page: Page) => Number(await picked(page).getAttribute('data-cell'));

test('typing and moving work on a fresh page, without clicking a cell first', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  await page.keyboard.press(String(ANSWER[start]));
  await expect(cell(page, start)).toHaveAccessibleName(new RegExp(`, ${ANSWER[start]}$`));
  await page.keyboard.press('Backspace');
  await expect(cell(page, start)).toHaveAccessibleName(/empty$/);
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, start + 1)).toHaveAttribute('aria-selected', 'true');
  await expect(cell(page, start + 1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(cell(page, start + 10)).toBeFocused();
});

test('typing still works after Undo and after New game', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  await digit(page, ANSWER[start]!).click();
  await button(page, 'Undo').click();
  await expect(cell(page, start)).toHaveAccessibleName(/empty$/);
  await page.keyboard.press(String(ANSWER[start]));
  await expect(cell(page, start)).toHaveAccessibleName(new RegExp(`, ${ANSWER[start]}$`));
  await page.keyboard.press('Control+z');
  await expect(cell(page, start)).toHaveAccessibleName(/empty$/);

  await button(page, 'New game').click();
  await expect(page.getByRole('status')).toHaveText('New game started.');
  const next = await pickedIndex(page);
  await page.keyboard.press('Shift+Digit4');
  await expect(cell(page, next)).toHaveAccessibleName(/notes 4$/);
});

test('a number typed in the level dialog changes nothing', async ({ page }) => {
  await open(page);
  const before = await board(page);
  await button(page, /^Level/).click();
  await expect(page.getByRole('dialog', { name: 'Level' })).toBeVisible();
  for (const key of ['5', 'Shift+Digit5', 'n', 'ArrowRight']) await page.keyboard.press(key);
  await button(page, 'Done').click();
  await expect(button(page, /^Notes/)).toHaveAttribute('aria-pressed', 'false');
  expect(await stored(page, SAVE)).toBeNull();
  // The arrow may have chosen another level, which deals at once: only compare if it did not.
  if ((await button(page, /^Level/).textContent())!.includes('Easy')) expect(await board(page)).toEqual(before);
});

test('each key acts once, wherever the focus is, and holding it does not repeat', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  await page.keyboard.press('n');
  await page.keyboard.down('3');
  await page.keyboard.down('3');
  await page.keyboard.down('3');
  await page.keyboard.up('3');
  await expect(cell(page, start)).toHaveAccessibleName(/notes 3$/);
  await cell(page, start).focus();
  await page.keyboard.press('4');
  await expect(cell(page, start)).toHaveAccessibleName(/notes 3, 4$/);
  await page.keyboard.press('n');
  await expect(button(page, /^Notes/)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(cell(page, start - 1)).toBeFocused();
});

test('arrows scroll the page when the reader is in the rules below the table', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  const scrolled = () => page.evaluate(() => scrollY);
  /** A key scrolls smoothly, so wait for the page to come to rest. */
  const rest = () =>
    page.waitForFunction(
      () => new Promise((done) => {
        const y = scrollY;
        setTimeout(() => done(scrollY === y), 200);
      }),
    );
  const scrollsOn = async () => {
    const before = await scrolled();
    await page.keyboard.press('ArrowDown');
    await expect.poll(scrolled).toBeGreaterThan(before);
    expect(await pickedIndex(page)).toBe(start);
    await rest();
  };
  await page.evaluate(() => scrollTo(0, 700));
  await page.getByText('Fill the grid so that').click();
  await scrollsOn();
  await page.evaluate(() => scrollTo(0, 0));
  const scrollsUp = async () => {
    const before = await scrolled();
    await page.keyboard.press('ArrowUp');
    await expect.poll(scrolled).toBeLessThan(before);
    expect(await pickedIndex(page)).toBe(start);
    await rest();
  };
  // The link may jump to the very end of the page.
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: 'Rules' }).click();
  await expect.poll(scrolled).toBeGreaterThan(200);
  await scrollsUp();
  // Focus on something below the table, with the page still showing part of the grid.
  await page.evaluate(() => scrollTo(0, 150));
  await page.getByRole('contentinfo').getByRole('link').first().evaluate((a) => (a as HTMLElement).focus({ preventScroll: true }));
  await scrollsUp();
});

test('arrows scroll once the grid is scrolled away, even when a cell has the focus', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  await cell(page, start).click();
  await page.evaluate(() => scrollTo(0, 700));
  await expect(cell(page, start)).toBeFocused();
  const before = await page.evaluate(() => scrollY);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  expect(await pickedIndex(page)).toBe(start);
});

test('arrows move the cell again once the grid is back in view, after a click in the rules', async ({ page }) => {
  await open(page);
  const start = await pickedIndex(page);
  await page.getByText('Fill the grid so that').click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, start + 1)).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('the last number wins, counts once and Play again starts afresh', async ({ page }) => {
  await seedState(page, nearlyDone(1));
  await open(page, '/sudoku');
  const last = EMPTY.at(-1)!;
  await expect(cell(page, last)).toHaveAttribute('aria-selected', 'true');
  for (let n = 1; n <= 9; n++) {
    if (n !== ANSWER[last]) await expect(digit(page, n)).toHaveAccessibleName(`${n} all placed`);
  }
  await digit(page, ANSWER[last]!).click();
  await expect(page.getByRole('heading', { name: 'Every number found!' })).toBeVisible();
  await expect(page.getByText('You solved an easy puzzle.')).toBeVisible();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(await stored(page, SAVE)).toBeNull();
  await button(page, 'Play again').click();
  await expect(page.locator('.cell[aria-selected="true"]')).toBeFocused();
  await expect(page.getByRole('gridcell', { name: /empty$/ })).not.toHaveCount(0);
});

test('a full grid with a clash is not a win, and says so', async ({ page }) => {
  await seedState(page, nearlyDone(1));
  await open(page, '/sudoku');
  await digit(page, (ANSWER[EMPTY.at(-1)!]! % 9) + 1).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('It clashes with another');
});

test('a reload brings the puzzle back, notes included', async ({ page }) => {
  await open(page);
  await cell(page, EMPTY[0]!).click();
  await page.keyboard.press(String(ANSWER[EMPTY[0]!]));
  await cell(page, EMPTY[8]!).click();
  await page.keyboard.press('Shift+Digit7');
  const before = await board(page);
  await page.reload();
  await expect(page.locator('.cell[aria-selected="true"]')).toBeVisible();
  expect(await board(page)).toEqual(before);
});

test('a damaged save gives a message and a new puzzle', async ({ page }) => {
  await seed(page, { [SAVE]: { version: 1, savedAt: 1, data: { ...PUZZLE, notes: 3 } } });
  await open(page, '/sudoku');
  await expect(page.getByRole('alert')).toHaveText("Your old game couldn't be opened, so here's a new one.");
});

test('a level changes an untouched puzzle at once, and waits for a game in progress', async ({ page }) => {
  await open(page);
  const level = button(page, /^Level/);
  await expect(level).toHaveAccessibleName('Level Easy');
  await level.click();
  await page.getByRole('radio', { name: /Hard/ }).check();
  await button(page, 'Done').click();
  await expect(level).toHaveAccessibleName('Level Hard');
  const givens = await page.locator('[data-given]').count();
  expect(givens).toBeGreaterThanOrEqual(26);
  expect(givens).toBeLessThanOrEqual(30);

  await page.keyboard.press('Escape');
  await cell(page, Number(await page.locator('.cell[aria-selected="true"]').getAttribute('data-cell'))).click();
  await page.keyboard.press('5');
  await level.click();
  const dialog = page.getByRole('dialog', { name: 'Level' });
  // Typing in the dialog does not reach the grid.
  await page.keyboard.press('6');
  await dialog.getByRole('radio', { name: /Medium/ }).check();
  await expect(dialog).toContainText('This starts with the next one.');
  await button(page, 'Done').click();
  await expect(level).toHaveAccessibleName('Level Hard');
  expect((await stored(page, SAVE)).data.moves).toBe(1);

  await button(page, 'New game').click();
  await button(page, 'Start a new one').click();
  await expect(level).toHaveAccessibleName('Level Medium');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('grid and pad fit the screen, with targets that can be tapped', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  for (const target of [at(page, 1, 1), at(page, 9, 9), digit(page, 1), digit(page, 9), button(page, 'Erase'), button(page, /^Notes/), button(page, /^Level/)]) {
    await expect(target).toBeInViewport({ ratio: 1 });
  }
  for (const target of [digit(page, 1), digit(page, 9), button(page, 'Erase'), button(page, /^Notes/), button(page, /^Level/)]) {
    const box = (await target.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  expect((await at(page, 1, 1).boundingBox())!.width).toBeGreaterThanOrEqual(36);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('the empty grid is there before the script, and nothing jumps when the puzzle arrives', async ({ page }) => {
  await page.route('**/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await page.goto('/sudoku', { waitUntil: 'commit' });
  await page.locator('.guide').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const places = () =>
    page.evaluate(() =>
      ['.sheet', '.cell:last-child', '.pad', '.digit', '.erase', '.guide', '.bar'].map((s) => {
        const { x, y, width, height } = document.querySelector(s)!.getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      }),
    );
  await expect(page.locator('[data-given]')).toHaveCount(0);
  await expect(page.locator('.cell')).toHaveCount(81);
  const before = await places();
  await expect(page.locator('[data-given]')).not.toHaveCount(0);
  expect(await places()).toEqual(before);
});

test('no serious accessibility problems, at the start, in play, in the settings and won', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const check = async (what: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations
      .filter(({ impact }) => impact === 'serious' || impact === 'critical')
      .map(({ id, nodes }) => `${what}, ${id}: ${nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
    expect(serious).toEqual([]);
  };
  await seedState(page, nearlyDone(2));
  await open(page);
  await check('start');
  await open(page, '/sudoku');
  const [first, last] = EMPTY.slice(-2) as [number, number];
  await cell(page, first).click();
  await page.keyboard.press('Shift+Digit3');
  await cell(page, last).click();
  await page.keyboard.press(String((ANSWER[last]! % 9) + 1));
  await expect(page.locator('[data-clash]')).not.toHaveCount(0);
  await check('play');
  await button(page, 'Settings').click();
  await check('settings');
  await button(page, 'Done').click();
  await cell(page, last).click();
  await page.keyboard.press(String(ANSWER[last]));
  await cell(page, first).click();
  await page.keyboard.press(String(ANSWER[first]));
  await page.getByRole('heading', { name: 'Every number found!' }).waitFor();
  await check('won');
});

test('with reduced motion nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedState(page, nearlyDone(2));
  await open(page, '/sudoku');
  for (const c of EMPTY.slice(-2)) {
    await cell(page, c).click();
    await page.keyboard.press(String(ANSWER[c]));
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  }
  await expect(page.getByRole('heading', { name: 'Every number found!' })).toBeVisible();
});

test('a whole visit makes no errors and asks no other site for anything', async ({ page, baseURL }) => {
  const errors: string[] = [];
  const requested: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('request', (request) => requested.push(request.url()));
  await open(page);
  await cell(page, EMPTY[0]!).click();
  await digit(page, 5).click();
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  expect(requested.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin)).toEqual([]);
});
