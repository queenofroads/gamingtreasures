import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectFits, expectStill, key, moving, seed, status, stored, watch } from './words';

const SAVE = 'gt:game:hangman';
const STATS = 'gt:stats:hangman';
const turtle = (guesses = '') => ({ category: 'Sea creatures', word: 'sea turtle', guesses: [...guesses] });
const up = (page: Page) => page.locator('.letter').allInnerTexts();

async function open(page: Page, guesses = 'e') {
  await seed(page, 'hangman', turtle(guesses));
  await page.goto('/hangman');
  await expect(page.locator('.letter')).toHaveCount(9);
}

test('a new game shows the category, blank cards and six misses, and keeps the word out of the page', async ({ page }) => {
  await page.goto('/hangman?seed=3');
  await expect(page.locator('.letter').first()).toBeVisible();
  await expect(page.locator('.category')).not.toHaveText(/^\s*$/);
  await expect(page.getByText('6 misses left')).toBeVisible();
  expect((await up(page)).join('')).toBe('');
  await expect(page.locator('.word')).toContainText('The word: blank, blank');
});

test('letters turn up everywhere, and a miss sinks the raft a little', async ({ page }) => {
  await open(page);
  expect(await up(page)).toEqual(['', 'E', '', '', '', '', '', '', 'E']);
  await key(page, 't').click();
  expect(await up(page)).toEqual(['', 'E', '', 'T', '', '', 'T', '', 'E']);
  await expect(key(page, 't')).toHaveAccessibleName('T, in the word');
  await expect(status(page)).toContainText('T is in 2 places');

  await key(page, 'z').click();
  await expect(key(page, 'z')).toHaveAccessibleName('Z, not in the word');
  await expect(page.locator('.raft')).toHaveAttribute('data-misses', '1');
  await expect(page.locator('.left')).toHaveText('5 misses left');
  await expect(status(page)).toHaveText('No Z. 5 misses left.');

  await key(page, 'z').click({ force: true });
  await expect(page.locator('.left')).toHaveText('5 misses left');
  await expect(status(page)).toHaveText('You have tried Z.');
});

test('winning on a real keyboard, then playing again with another word', async ({ page }) => {
  const faults = watch(page);
  await open(page);
  await page.keyboard.type('saturl');
  await expect(page.getByRole('heading', { name: 'The raft is safe!' })).toBeFocused();
  await expect(page.locator('.end')).toContainText('Sea turtle it is, with 6 misses left. 1 win from 1 game');
  await expect(page.locator('.keyboard')).toHaveCount(0);
  expect(await stored(page, SAVE)).toBeNull();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.locator('.left')).toHaveText('6 misses left');
  expect((await up(page)).join('')).toBe('');
  expect(faults).toEqual([]);
});

test('the sixth miss sinks the raft, saves the sailor and shows the word', async ({ page }) => {
  await open(page);
  await page.keyboard.type('zxqwvk');
  await expect(page.getByRole('heading', { name: 'The raft went under.' })).toBeFocused();
  await expect(page.locator('.end')).toContainText('The answer was “sea turtle”.');
  await expect(status(page)).toHaveText('No K. 0 misses left. You lost.');
  await expect(page.locator('.swimmer')).toHaveCount(1);
  expect((await up(page)).join('')).toBe('SEATURTLE');
  await expect(page.locator('[data-up="missed"]')).toHaveCount(7);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a reload brings the game back, and a damaged save brings a new one', async ({ page }) => {
  await open(page);
  await page.keyboard.type('az');
  await page.reload();
  await expect(page.locator('.left')).toHaveText('5 misses left');
  expect((await up(page)).join('')).toBe('EAE');

  await page.evaluate((k) => localStorage.setItem(k, '{"version":1,"savedAt":1,"data":{"word":"nonsense"}}'), SAVE);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText("couldn't be opened");
  await expect(page.locator('.left')).toHaveText('6 misses left');
});

test('New game asks first, and typing does nothing while it asks', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.type('zxq');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.left')).toHaveText('6 misses left');
  expect((await stored(page, SAVE)).data.guesses).toEqual(['e']);

  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Start a new one' }).click();
  await expect(key(page, 'e')).toHaveAccessibleName('E');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a letter with a modifier key held, or held down itself, is not a guess', async ({ page }) => {
  await open(page);
  for (const held of ['Control', 'Alt', 'Meta', 'Shift']) {
    await page.keyboard.down(held);
    await page.evaluate((mod) => {
      const flag = { [`${mod.toLowerCase().replace('control', 'ctrl')}Key`]: true };
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, ...flag }));
    }, held);
    await page.keyboard.up(held);
  }
  await page.evaluate(() =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, repeat: true })),
  );
  await expect(page.locator('.left')).toHaveText('6 misses left');
  await page.keyboard.press('z');
  await expect(page.locator('.left')).toHaveText('5 misses left');
});

test('the letters on screen can be reached and pressed from a keyboard', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Rules' }).focus();
  await page.keyboard.press('Tab');
  await expect(key(page, 'q')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.left')).toHaveText('5 misses left');
  await expect(key(page, 'q')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.locator('.left')).toHaveText('4 misses left');
});

test('words are not repeated until they have all been played', async ({ page }) => {
  await open(page, '');
  await page.keyboard.press('e');
  await page.keyboard.press('z');
  const recent = await stored(page, 'gt:setting:hangman:recent');
  expect(recent).toHaveLength(1);
});

test('the board fits, for the longest phrase too', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, 'hangman', { category: 'Treasure and maps', word: 'message in a bottle', guesses: ['e'] });
  await page.goto('/hangman');
  await expect(page.locator('.letter')).toHaveCount(16);
  await expectFits(page);
  const keys = (await page.locator('.keyboard').boundingBox())!;
  const word = (await page.locator('.word').boundingBox())!;
  expect(word.y + word.height).toBeLessThanOrEqual(keys.y);
  await page.keyboard.type('zxqwvk');
  await page.locator('.end').waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('nothing jumps when the page comes to life', async ({ page }) => {
  await expectStill(page, '/hangman?seed=3', () => page.locator('.letter').first().waitFor());
});

test('no accessibility faults at the start, in play, in the question and at both ends', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/hangman?seed=3');
  await page.locator('.letter').first().waitFor();
  await expectAccessible(page);
  await page.keyboard.type('ez');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await expectAccessible(page);
  for (const [guesses, last] of [['esatur', 'l'], ['ezxqwv', 'k']]) {
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k!, v!),
      [SAVE, JSON.stringify({ version: 1, savedAt: 1, data: turtle(guesses) })],
    );
    await page.reload();
    await expect(page.locator('.letter')).toHaveCount(9);
    await page.keyboard.press(last!);
    await page.locator('.end').waitFor();
    await expectAccessible(page);
  }
});

test('motion is off when the visitor asks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.keyboard.type('sz');
  await expect(page.locator('.left')).toHaveText('5 misses left');
  expect(await moving(page)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('x');
  await expect.poll(() => moving(page)).toBeGreaterThan(0);
});
