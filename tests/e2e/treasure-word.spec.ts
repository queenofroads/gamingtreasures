import { expect, test, type Page } from '@playwright/test';
import { dayNumber, wordForDay } from '../../src/games/treasure-word/engine';
import { expectAccessible, expectFits, expectStill, key, moving, seed, status, stored, watch } from './words';

const SAVE = 'gt:game:treasure-word';
const STATS = 'gt:stats:treasure-word';
const LIST = '**/treasure-word/words.txt';
const DAY = dayNumber(new Date(2027, 0, 14));
const ANSWER = wordForDay(DAY);
const WRONG = ['planet', 'sailor', 'gentle', 'cheese', 'muddle', 'rabbit', 'stormy'];

// The browser's calendar is far from UTC, so a day worked out in UTC would show.
test.use({ timezoneId: 'Pacific/Auckland' });
const at = (time: string) => new Date(`2027-01-${time}+13:00`);

const row = (page: Page, n: number) => page.locator('.pit li').nth(n - 1);
const cards = async (page: Page, n: number) => (await row(page, n).locator('.spot').allInnerTexts()).join('');
const message = (page: Page) => page.locator('.message');
const date = (page: Page) => page.locator('.surface');

async function open(page: Page, guesses: string[] = [], day = DAY, time = '14T09:00:00') {
  await page.clock.install({ time: at(time) });
  if (guesses.length) await seed(page, 'treasure-word', { day, guesses });
  await page.goto('/treasure-word');
  await expect(date(page)).toContainText('January');
}
async function guess(page: Page, word: string) {
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}

test("it opens on the player's own date, without the answer in the page", async ({ page }) => {
  await open(page);
  await expect(date(page)).toHaveText('Thursday 14 January');
  await expect(message(page)).toHaveText('Six letters lie buried here. Type a word and dig.');
  await expect(page.getByRole('button', { name: 'New game' })).toHaveCount(0);
  await guess(page, 'planet');
  await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
  expect((await page.content()).toLowerCase()).not.toContain(ANSWER);
});

test('a dig marks every letter by shape and in words, on the board and the keys', async ({ page }) => {
  await open(page);
  for (const letter of 'cheese') await key(page, letter).click();
  expect(await cards(page, 1)).toBe('CHEESE');
  await page.getByRole('button', { name: 'Dig', exact: true }).click();
  // The answer is "choice".
  const marks = await row(page, 1).locator('.spot').evaluateAll((all) => all.map((s) => (s as HTMLElement).dataset.mark));
  expect(marks).toEqual(['coin', 'coin', 'none', 'none', 'none', 'coin']);
  await expect(row(page, 1)).toContainText('cheese: C right place, H right place, E not in the word');
  await expect(status(page)).toContainText('Dig 1, cheese: C right place');
  await expect(key(page, 'e')).toHaveAccessibleName('E, right place');
  await expect(key(page, 's')).toHaveAccessibleName('S, not in the word');
  await expect(message(page)).toHaveText('6 of 7 digs left.');
  await guess(page, 'planet');
  await expect(key(page, 'p')).toHaveAccessibleName('P, not in the word');
  await expect(key(page, 'e')).toHaveAccessibleName('E, right place');
});

test('short, repeated and unknown words are handed back and cost nothing', async ({ page }) => {
  await open(page, ['planet']);
  await guess(page, 'gold');
  await expect(message(page)).toContainText('You have 4.');
  await page.keyboard.press('Backspace');
  expect(await cards(page, 2)).toBe('GOL');
  await page.getByRole('button', { name: 'Rub out' }).click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await guess(page, 'planet');
  await expect(message(page)).toContainText('already dug with “planet”');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
  await guess(page, 'zzzzzz');
  await expect(message(page)).toHaveText("We don't know “zzzzzz”. It didn't cost you a dig.");
  await expect(status(page)).toContainText("We don't know");
  expect((await stored(page, SAVE)).data.guesses).toEqual(['planet']);
  expect(await cards(page, 2)).toBe('ZZZZZZ');
});

test('finding the word shows it, counts it and stays after a reload without counting twice', async ({ page }) => {
  const faults = watch(page);
  await open(page, ['planet']);
  await guess(page, ANSWER);
  await expect(page.getByRole('heading', { name: 'Treasure found!' })).toBeFocused();
  await expect(status(page)).toHaveText(/^Dig 2, choice: C right place, .* You won\.$/);
  await expect(page.locator('.end')).toContainText(`The word was ${ANSWER}, on dig 2 of 7. The next one comes in 1`);
  await expect(page.locator('.end')).toContainText('1 win from 1 game on this device.');
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Treasure found!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Treasure found!' })).not.toBeFocused();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
  expect(faults).toEqual([]);
});

test('seven wrong digs show the word and count as a loss', async ({ page }) => {
  await open(page, WRONG.slice(0, 6));
  await guess(page, WRONG[6]!);
  await expect(page.getByRole('heading', { name: 'It stayed buried.' })).toBeVisible();
  await expect(page.locator('.end')).toContainText(`The word was ${ANSWER}.`);
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a reload keeps the digs', async ({ page }) => {
  await open(page);
  await guess(page, 'planet');
  await expect(message(page)).toHaveText('6 of 7 digs left.');
  await page.reload();
  expect(await cards(page, 1)).toBe('PLANET');
  await expect(message(page)).toHaveText('6 of 7 digs left.');
});

test.describe('the word list', () => {
  test('typing works before it arrives, and a word sent early is dug when it does', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(LIST, async (route) => {
      await held;
      await route.continue();
    });
    await open(page);
    await guess(page, 'planet');
    expect(await cards(page, 1)).toBe('PLANET');
    await expect(message(page)).toContainText('Fetching the word list');
    release();
    await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
  });

  test('a word changed while waiting is not dug by itself', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(LIST, async (route) => {
      await held;
      await route.continue();
    });
    await open(page);
    await guess(page, 'planet');
    await page.keyboard.press('Backspace');
    const arrived = page.waitForResponse(LIST);
    release();
    await (await arrived).finished();
    await page.waitForTimeout(200);
    await expect(row(page, 1)).toHaveAttribute('data-row', 'current');
    expect(await cards(page, 1)).toBe('PLANE');
  });

  for (const [kind, answer] of [
    ['cannot be reached', null],
    ['is an error page', { status: 500, body: 'no' }],
    ['is some other page', { status: 200, body: '<h1>Sign in to the wifi</h1>' }],
  ] as const) {
    test(`when it ${kind} the page says so, and Try again checks the waiting word`, async ({ page }) => {
      let broken = true;
      await page.route(LIST, (route) =>
        !broken ? route.continue() : answer ? route.fulfill(answer) : route.abort(),
      );
      await open(page);
      await expect(message(page)).toContainText("The word list didn't load");
      await guess(page, 'planet');
      expect(await cards(page, 1)).toBe('PLANET');
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(message(page)).toContainText("The word list didn't load");
      broken = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
    });
  }
});

test.describe('midnight', () => {
  /** As if the visitor had gone to another tab and come back. */
  const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  for (const [kind, guesses] of [
    ['finished', ['planet', ANSWER]],
    ['unfinished', ['planet']],
  ] as const) {
    test(`yesterday's ${kind} word gives way to today's`, async ({ page }) => {
      await open(page, [...guesses], DAY, '15T00:00:05');
      await expect(date(page)).toHaveText('Friday 15 January');
      await expect(page.locator('[data-row="dug"]')).toHaveCount(0);
      await expect(page.locator('.keyboard')).toBeVisible();
      expect(await stored(page, SAVE)).toBeNull();
      // Only an unfinished one is counted here. The other was counted when it ended.
      expect(await stored(page, STATS)).toEqual(kind === 'unfinished' ? { played: 1, won: 0 } : null);
    });
  }

  test('coming back on the same day keeps what was being typed', async ({ page }) => {
    await open(page, ['planet']);
    await page.keyboard.type('gol');
    await comeBack(page);
    await page.clock.runFor(5000);
    expect(await cards(page, 2)).toBe('GOL');
    expect(await cards(page, 1)).toBe('PLANET');
  });

  test('a page out of sight waits for the visitor before it moves on', async ({ page }) => {
    await open(page, ['planet'], DAY, '14T23:59:50');
    const show = (state: string) =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await show('hidden');
    await page.clock.runFor(12_000);
    expect((await stored(page, SAVE)).data.guesses).toEqual(['planet']);
    await show('visible');
    await expect(date(page)).toHaveText('Friday 15 January');
    expect(await stored(page, SAVE)).toBeNull();
  });

  test('an untouched page moves to the new day and keeps the half-typed word', async ({ page }) => {
    await open(page, [], DAY, '14T23:59:50');
    await page.keyboard.type('plan');
    await page.clock.runFor(12_000);
    await expect(date(page)).toHaveText('Friday 15 January');
    expect(await cards(page, 1)).toBe('PLAN');
    expect(await stored(page, STATS)).toBeNull();
  });

  test('a game left open past midnight ends, and says why', async ({ page }) => {
    await open(page, ['planet'], DAY, '14T23:59:50');
    await page.keyboard.type('gol');
    await page.clock.runFor(12_000);
    await expect(date(page)).toHaveText('Friday 15 January');
    await expect(message(page)).toContainText("It's a new day");
    await expect(page.locator('.spot b')).toHaveCount(0);
  });

  test("a result on screen stays, offering today's word, and goes on coming back", async ({ page }) => {
    await open(page, ['planet', ANSWER], DAY, '14T23:58:30');
    await expect(page.locator('.end')).toContainText('The next one comes in 2 minutes.');
    await page.clock.runFor(100_000);
    await expect(page.locator('.end')).toContainText("Today's word is ready.");
    await expect(page.getByRole('button', { name: "Dig for today's word" })).toBeVisible();
    await comeBack(page);
    await expect(date(page)).toHaveText('Friday 15 January');
    await expect(page.locator('.end')).toHaveCount(0);
  });

  test('letters typed the moment the keys appear are not lost', async ({ page }) => {
    await open(page, ['planet', ANSWER], DAY, '14T23:59:50');
    await page.clock.runFor(12_000);
    await page.getByRole('button', { name: "Dig for today's word" }).evaluate(async (button: HTMLElement) => {
      const appeared = new Promise<void>((done) => {
        new MutationObserver((_, watch) => {
          if (!document.querySelector('.keyboard')) return;
          watch.disconnect();
          done();
        }).observe(document.body, { childList: true, subtree: true });
      });
      button.click();
      await appeared;
      for (const key of 'plan') window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    });
    await expect.poll(() => cards(page, 1)).toBe('PLAN');
  });

  test("the button on an old result opens today's word", async ({ page }) => {
    await open(page, ['planet', ANSWER], DAY, '14T23:59:50');
    await page.clock.runFor(12_000);
    await page.getByRole('button', { name: "Dig for today's word" }).click();
    await expect(date(page)).toHaveText('Friday 15 January');
    await guess(page, 'planet');
    // The dig waits for the word list, which may still be on its way.
    await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
    expect((await stored(page, SAVE)).data).toEqual({ day: DAY + 1, guesses: ['planet'] });
  });
});

test.describe('Share', () => {
  const RESULT = /^Treasure Word, 14 January 2027\nFound on dig 2 of 7\n[●✦·]( [●✦·]){5}\n●( ●){5}$/;

  test('copies the marks and no letters', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (text: string) => void ((window as any).copied = text) },
      });
    });
    await open(page, ['planet', ANSWER]);
    await page.getByRole('button', { name: 'Share result' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    await expect(status(page)).toContainText('Your result is copied');
    expect(await page.evaluate(() => (window as any).copied)).toMatch(RESULT);
  });

  for (const [kind, clipboard] of [['refuses', true], ['has no clipboard', false]] as const) {
    test(`shows the text to copy by hand when the browser ${kind}`, async ({ page }) => {
      await page.addInitScript((there) => {
        const value = there ? { writeText: () => Promise.reject(new Error('no')) } : undefined;
        Object.defineProperty(navigator, 'clipboard', { value });
      }, clipboard);
      await open(page, ['planet', ANSWER]);
      await page.getByRole('button', { name: 'Share result' }).click();
      const box = page.getByRole('textbox', { name: /copy it from here/ });
      await expect(box).toHaveValue(RESULT);
      await expect(box).toBeFocused();
      expect(await page.evaluate(() => getSelection()!.toString())).toMatch(RESULT);
      await expectAccessible(page);
    });
  }
});

test('the whole game can be played from the keys on screen with Tab and Enter', async ({ page }) => {
  await open(page);
  for (const letter of ANSWER) {
    await key(page, letter).focus();
    await page.keyboard.press('Enter');
  }
  expect(await cards(page, 1)).toBe(ANSWER.toUpperCase());
  await page.getByRole('button', { name: 'Dig', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Treasure found!' })).toBeFocused();
});

test('Enter after typing digs, even with a link in focus', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Rules' }).focus();
  await guess(page, 'planet');
  await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
  expect(new URL(page.url()).hash).toBe('');
});

test('the board fits and nothing runs off the side', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, WRONG.slice(0, 6));
  await expectFits(page);
  await guess(page, WRONG[6]!);
  await page.locator('.end').waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const last = page.getByRole('link', { name: 'Try another' });
  await expect(last).toBeInViewport({ ratio: 1 });
});

test('nothing jumps when the page comes to life', async ({ page }) => {
  await expectStill(page, '/treasure-word', () => expect(date(page)).not.toHaveText(/^\s*$/));
});

test('no accessibility faults at the start, in play and at both ends', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expectAccessible(page);
  await guess(page, 'planet');
  await page.keyboard.type('gold');
  await expectAccessible(page);
  for (const guesses of [['planet', ANSWER], WRONG]) {
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k!, v!),
      [SAVE, JSON.stringify({ version: 1, savedAt: 1, data: { day: DAY, guesses } })],
    );
    await page.reload();
    await page.locator('.end').waitFor();
    await expectAccessible(page);
  }
});

test('motion is off when the visitor asks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await guess(page, 'planet');
  await expect(row(page, 1)).toHaveAttribute('data-row', 'dug');
  expect(await moving(page)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await guess(page, 'sailor');
  await expect.poll(() => moving(page)).toBeGreaterThan(0);
});
