import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { HARNESS } from './servers';

/**
 * The shared table parts that Solitaire does not use, on the test-only site in tests/harness.
 * Its game: take one to three coins, and whoever takes the last wins. Seed 0 deals 9, seed 3 deals 12.
 * Its bot leaves a multiple of four when it can, and otherwise takes one.
 */
test.use({ baseURL: HARNESS });

const SAVE = 'gt:game:coins';
const STATS = 'gt:stats:coins';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const taken = (page: Page) => page.locator('[data-taken]');
const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const thinking = (page: Page) => page.getByText('Thinking', { exact: true });
/** Longer than the pause and the slow bot together. */
const LATE = 2500;

async function open(page: Page, query = '') {
  // A kept game takes no seed from the address, so fix the one it draws: 3, which deals 12.
  if (query.includes('keep=yes')) {
    await page.addInitScript(() => {
      crypto.getRandomValues = (array) => (new Uint32Array(array!.buffer).fill(3), array);
    });
  }
  await page.goto(`/?seed=3${query}`);
  await expect(taken(page)).toHaveAttribute('data-taken', '');
}
const take = async (page: Page, n: number, then: string) => {
  await button(page, `Take ${n}`).click();
  await expect(taken(page)).toHaveAttribute('data-taken', then);
};

test('a bot answers from its worker after a steady pause, and Undo takes back both moves', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  expect(page.workers()).toHaveLength(0);
  const before = Date.now();
  await button(page, 'Take 1').click();
  await expect(thinking(page)).toBeVisible();
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3');
  expect(Date.now() - before).toBeGreaterThanOrEqual(700);
  await expect(thinking(page)).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-bot-ran-here');
  expect(page.workers()).toHaveLength(1);
  await expect(page.getByRole('status')).toHaveText('Seat 1 took 3.');

  await button(page, 'Undo').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '');
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(await stored(page, SAVE)).toBeNull();
  expect(errors).toEqual([]);
});

test('three bots play one after another', async ({ page }) => {
  await open(page, '&seats=4');
  await take(page, 1, '1 3 1 3');
  await take(page, 2, '1 3 1 3 2 2');
  await expect(page.getByRole('heading', { name: 'The bot got there first.' })).toBeVisible();
  await page.waitForTimeout(LATE);
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3 1 3 2 2');
});

for (const worker of ['good', 'refused']) {
  test.describe(`a late answer from a slow bot, ${worker === 'good' ? 'in its worker' : 'on the page'}, never lands`, () => {
    /** Presses the button while the bot is thinking. All in the page, as a slow bot there holds it up. */
    const interrupt = async (page: Page, name: string) => {
      await open(page, `&trick=slow&worker=${worker}`);
      await page.evaluate(async (name) => {
        const press = (text: string) =>
          [...document.querySelectorAll('button')].find((b) => b.textContent === text)!.click();
        press('Take 1');
        while (!document.querySelector('.seats')!.textContent!.includes('Thinking')) {
          await new Promise(requestAnimationFrame);
        }
        press(name);
      }, name);
    };

    test('after Undo', async ({ page }) => {
      await interrupt(page, 'Undo');
      await expect(taken(page)).toHaveAttribute('data-taken', '');
      await page.waitForTimeout(LATE);
      await expect(taken(page)).toHaveAttribute('data-taken', '');
      // The next question gets its own answer: 10 left, so take 2.
      await button(page, 'Take 2').click();
      await expect(taken(page)).toHaveAttribute('data-taken', '2 2', { timeout: 8000 });
    });

    test('after New game', async ({ page }) => {
      await interrupt(page, 'New game');
      await button(page, 'Start a new one').click();
      await expect(taken(page)).toHaveAttribute('data-taken', '');
      await page.waitForTimeout(LATE);
      await expect(taken(page)).toHaveAttribute('data-taken', '');
      expect(await stored(page, SAVE)).toBeNull();
      expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
    });

    test('after leaving, and the bot starts again on the way back', async ({ page }) => {
      await interrupt(page, 'Leave');
      await expect(taken(page)).toHaveCount(0);
      await page.waitForTimeout(LATE);
      expect((await stored(page, SAVE)).data.taken).toEqual([1]);
      expect(page.workers()).toHaveLength(0);
      await page.goto('/');
      await expect(taken(page)).toHaveAttribute('data-taken', '1 3');
    });
  });
}

test('a move picked up from another page drops the question', async ({ page }) => {
  await open(page, '&trick=slow');
  await button(page, 'Take 1').click();
  await expect(thinking(page)).toBeVisible();
  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key)!);
    save.data.taken = [1, 1];
    localStorage.setItem(key, JSON.stringify(save));
    document.dispatchEvent(new Event('visibilitychange'));
  }, SAVE);
  await page.waitForTimeout(LATE);
  await expect(taken(page)).toHaveAttribute('data-taken', '1 1');
});

test('a tab in the background leaves the bots to the one in front', async ({ page }) => {
  const look = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await open(page);
  await button(page, 'Take 1').click();
  await look('hidden');
  await page.waitForTimeout(1500);
  await expect(taken(page)).toHaveAttribute('data-taken', '1');
  await look('visible');
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3');
});

for (const [worker, why] of [
  ['missing', 'cannot be loaded'],
  ['refused', 'is refused by the browser'],
  ['silent', 'never starts'],
] as const) {
  test(`when the worker ${why}, the bot plays from the page`, async ({ page }) => {
    await open(page, `&worker=${worker}`);
    await button(page, 'Take 1').click();
    await expect(taken(page)).toHaveAttribute('data-taken', '1 3', { timeout: 8000 });
    await expect(page.locator('html')).toHaveAttribute('data-bot-ran-here');
    await take(page, 1, '1 3 1 3');
  });
}

for (const worker of ['good', 'refused']) {
  for (const trick of ['throws', 'illegal', 'nonsense']) {
    test(`a bot that ${trick === 'throws' ? trick : `gives ${trick === 'illegal' ? 'an illegal move' : 'nonsense'}`} makes the first legal move, with the worker ${worker}`, async ({ page }) => {
      await open(page, `&trick=${trick}&worker=${worker}`);
      await take(page, 3, '3 1');
      await take(page, 3, '3 1 3 1');
    });
  }
}

test('Undo by the rules alone works after a reload; by memory it cannot', async ({ page }) => {
  await open(page, '&undo=state');
  await take(page, 1, '1 3');
  await take(page, 1, '1 3 1 3');
  await page.goto('/?undo=memory');
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3 1 3');
  await expect(button(page, 'Undo')).toBeDisabled();
  await page.goto('/?undo=state');
  await button(page, 'Undo').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3');
  await button(page, 'Undo').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '');
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('a game without Undo or settings has no such buttons', async ({ page }) => {
  await open(page, '&undo=none');
  await expect(button(page, 'New game')).toBeVisible();
  await expect(button(page, 'Undo')).toHaveCount(0);
  await expect(button(page, 'Settings')).toHaveCount(0);
});

const violations = async (page: Page) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  return (await new AxeBuilder({ page }).include('.table').analyze()).violations.map(({ id }) => id);
};

test('a lost game shows the shut chest, counts as played and cannot be taken back', async ({ page }) => {
  await open(page);
  await take(page, 3, '3 1');
  await take(page, 3, '3 1 3 1');
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog', { name: 'Bury this game and start a new one?' })).toBeVisible();
  await button(page, 'Keep playing').click();
  await take(page, 3, '3 1 3 1 3 1');
  await expect(page.getByRole('heading', { name: 'The bot got there first.' })).toBeFocused();
  await expect(page.getByText('It took 6 turns. 0 wins from 1 game on this device.')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Seat 1 took 1. You lost.');
  await expect(page.locator('.chest use')).toHaveCount(2);
  await expect(page.locator('.chest use').first()).toHaveAttribute('href', '#chest-shut');
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
  expect(await stored(page, SAVE)).toBeNull();
  expect(await violations(page)).toEqual([]);

  await button(page, 'Play again').click();
  await expect(page.getByRole('status')).toHaveText('New game started.');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a draw counts as played and not won', async ({ page }) => {
  await open(page);
  await button(page, 'Call it a draw').click();
  await expect(page.getByRole('heading', { name: 'A fair share each.' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Seat 0 took 0. It is a draw.');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a bot that ends the game takes an open question about New game away', async ({ page }) => {
  await open(page, '&trick=slow');
  // Two coins left, and the bot's turn.
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, savedAt: 1, data: { seats: 2, day: 1, heap: 5, taken: [1, 1, 1], people: false } }));
    document.dispatchEvent(new Event('visibilitychange'));
  }, SAVE);
  await expect(thinking(page)).toBeVisible();
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The bot got there first.' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('with people on one device nothing is counted and each move is said', async ({ page }) => {
  await open(page, '&people=yes');
  await take(page, 3, '3');
  await take(page, 3, '3 3');
  await expect(thinking(page)).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '3');
  for (const all of ['3 3', '3 3 3', '3 3 3 3']) await take(page, 3, all);
  await expect(page.getByRole('status')).toHaveText('Seat 1 took 3.');
  await expect(page.getByText('It took 4 turns.', { exact: true })).toBeVisible();
  // The second person won, and that is no loss: nobody here played for the site.
  await expect(page.getByRole('heading', { name: 'Player 2 found the treasure!' })).toBeFocused();
  await expect(page.locator('.chest use').first()).toHaveAttribute('href', '#chest-glow');
  expect(await stored(page, STATS)).toBeNull();
  expect(page.workers()).toHaveLength(0);
});

test('a kept game is shown again when it is over, counted once, until its day is past', async ({ page }) => {
  await open(page, '&keep=yes&trick=throws&day=5');
  await take(page, 3, '3 1');
  await take(page, 3, '3 1 3 1');
  await take(page, 3, '3 1 3 1 3 1');
  await expect(button(page, 'Play again')).toHaveCount(0);
  // Kept, but over: the homepage must not offer to continue it.
  expect((await stored(page, SAVE)).finished).toBe(true);
  await page.goto('/?keep=yes&day=5');
  await expect(page.getByText('It took 6 turns. 0 wins from 1 game on this device.')).toBeVisible();
  await expect(taken(page)).toHaveAttribute('data-changes', 'load');
  // It ended before the page was opened, so it is no news.
  await expect(page.getByRole('heading', { name: 'The bot got there first.' })).not.toBeFocused();

  await page.goto('/?keep=yes&day=6');
  await expect(page.getByText(/left on day 6/)).toBeVisible();
  await expect(taken(page)).toHaveAttribute('data-taken', '');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await stored(page, SAVE)).toBeNull();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a seed in the address neither replays a kept game nor is dealt from', async ({ page }) => {
  await open(page, '&keep=yes&trick=throws&day=5');
  await take(page, 3, '3 1');
  // Unfinished, then finished: the save wins over the seed both times.
  await page.goto('/?seed=4&keep=yes&trick=throws&day=5');
  await expect(taken(page)).toHaveAttribute('data-taken', '3 1');
  await take(page, 3, '3 1 3 1');
  await take(page, 3, '3 1 3 1 3 1');
  await page.goto('/?seed=3&keep=yes&trick=throws&day=5');
  await expect(taken(page)).toHaveAttribute('data-taken', '3 1 3 1 3 1');
  await expect(page.getByText('It took 6 turns. 0 wins from 1 game on this device.')).toBeVisible();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });

  // With nothing saved, seed 0 would deal 9.
  await page.evaluate((key) => localStorage.removeItem(key), SAVE);
  await page.goto('/?seed=0&keep=yes&day=5');
  await expect(page.getByText('12 left on day 5')).toBeVisible();
});

test("an earlier day's unfinished game counts as played and makes way for today's", async ({ page }) => {
  await open(page, '&keep=yes&day=5');
  await take(page, 1, '1 3');
  expect(await stored(page, SAVE)).not.toHaveProperty('finished');
  await page.goto('/?keep=yes&day=6');
  await expect(page.getByText(/left on day 6/)).toBeVisible();
  await expect(taken(page)).toHaveAttribute('data-taken', '');
  expect(await stored(page, SAVE)).toBeNull();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

const choosePlayers = async (page: Page, name: 'Bots' | 'People') => {
  await button(page, 'Settings').click();
  await page.getByRole('radio', { name }).check();
  await button(page, 'Done').click();
};

test('changing who plays starts with the next game, and that game keeps it after a reload', async ({ page }) => {
  await open(page, '&settings=yes');
  await take(page, 1, '1 3');
  await choosePlayers(page, 'People');
  await take(page, 1, '1 3 1 3');
  await button(page, 'New game').click();
  await button(page, 'Start a new one').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });

  // Now two people. Going back to bots at seat 1's turn must not leave that seat to nobody.
  await take(page, 1, '1');
  await choosePlayers(page, 'Bots');
  await take(page, 1, '1 1');
  await page.goto('/?settings=yes');
  await expect(taken(page)).toHaveAttribute('data-taken', '1 1');
  await take(page, 1, '1 1 1');
  await page.waitForTimeout(1500);
  await expect(taken(page)).toHaveAttribute('data-taken', '1 1 1');
  await button(page, 'Undo').click();
  await expect(taken(page)).toHaveAttribute('data-changes', 'load move undo');
  await expect(taken(page)).toHaveAttribute('data-taken', '1 1');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('choosing people before the end does not hide a loss to a bot', async ({ page }) => {
  await open(page, '&settings=yes');
  await take(page, 3, '3 1');
  await take(page, 3, '3 1 3 1');
  await choosePlayers(page, 'People');
  await take(page, 3, '3 1 3 1 3 1');
  await expect(page.getByText('0 wins from 1 game on this device.')).toBeVisible();
});

test('a second tap before the page is drawn again does not play for the bot', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const one = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Take 1')!;
    one.click();
    one.click();
  });
  await expect(taken(page)).toHaveAttribute('data-taken', '1 3');
});

test('a bot does not finish dropped questions before the next one', async ({ page }) => {
  await open(page, '&trick=slow');
  for (let i = 0; i < 4; i++) {
    await button(page, 'Take 1').click();
    await expect(thinking(page)).toBeVisible();
    // Long enough for the worker to have started on it.
    await page.waitForTimeout(200);
    await button(page, 'Undo').click();
    await expect(taken(page)).toHaveAttribute('data-taken', '');
  }
  await button(page, 'Take 2').click();
  await expect(taken(page)).toHaveAttribute('data-taken', '2 2', { timeout: 3500 });
  expect(page.workers()).toHaveLength(1);
});

test('the table hears of every change', async ({ page }) => {
  await open(page);
  await take(page, 1, '1 3');
  await button(page, 'Undo').click();
  await button(page, 'New game').click();
  await expect(taken(page)).toHaveAttribute('data-changes', 'deal move move undo deal');
});

test('six seats fit, with the turn told in words', async ({ page }) => {
  await open(page, '&seats=6&people=yes');
  const seats = page.getByRole('list', { name: 'Players' }).getByRole('listitem');
  await expect(seats).toHaveCount(6);
  await expect(seats.first()).toHaveText('You0 coinsTo play');
  await take(page, 1, '1');
  await expect(seats.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(seats.nth(1)).toHaveText('Pip 10 coinsTo play');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(await violations(page)).toEqual([]);
});

for (const title of ['Crazy Eights', 'Chinese Checkers']) {
  test(`${title} and all five tools fit the bar at any width`, async ({ page }) => {
    await open(page, `&settings=yes&title=${encodeURIComponent(title)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 600, 640, 641, 740, 768, 820, 896, 897, 900, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const bar = await page.evaluate(() => {
        const h1 = document.querySelector('.bar h1')!;
        // The compact bar keeps the title for screen readers only.
        const hidden = getComputedStyle(h1).position === 'absolute';
        const boxes = [...document.querySelectorAll('.bar > *')]
          .filter((el) => !(hidden && el === h1))
          .map((el) => el.getBoundingClientRect());
        return {
          hidden,
          lines: hidden ? 1 : Math.round(h1.clientHeight / parseFloat(getComputedStyle(h1).lineHeight)),
          tools: [...document.querySelectorAll('.tool')].map((el) => el.getBoundingClientRect().height),
          // Each in turn, left to right, none over another and none off the screen.
          crowded: boxes.filter((box, i) => box.left < (boxes[i - 1]?.right ?? 0) - 0.5 || box.right > innerWidth + 0.5).length,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(bar, `at ${width}px`).toMatchObject({ hidden: width <= 640, lines: 1, crowded: 0, sideways: 0 });
      expect(bar.tools).toHaveLength(5);
      expect(Math.min(...bar.tools), `at ${width}px`).toBeGreaterThanOrEqual(44);
    }
  });
}

test('a page without cards does not carry the pack', async ({ page }) => {
  await open(page);
  await expect(page.locator('#chest-shut')).toHaveCount(1);
  await expect(page.locator('[id^="card-"]')).toHaveCount(0);
});
