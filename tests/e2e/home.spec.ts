import { expect, test, type Page } from '@playwright/test';
import { GAMES } from '../../src/games/catalog';

const READY = GAMES.filter((game) => game.ready);

const tiles = (page: Page) => page.getByRole('list', { name: 'Games', exact: true }).getByRole('listitem');
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search games' });

function seedSaves(page: Page, slugs: string[]) {
  return page.addInitScript((names) => {
    for (const slug of names) {
      localStorage.setItem(
        `gt:game:${slug}`,
        JSON.stringify({ version: 1, savedAt: Date.now(), data: {} }),
      );
    }
  }, slugs);
}

test('the first screen shows the heading, the promise and both buttons', async ({ page }) => {
  await page.goto('/');
  for (const item of [
    page.getByRole('heading', { level: 1, name: 'Dig up a good game.' }),
    page.locator('main').getByText('Free to play. No ads. No sign-up.'),
    page.getByRole('link', { name: 'Play Solitaire' }),
    page.getByRole('link', { name: 'Surprise me' }),
  ]) {
    await expect(item).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByTestId('map')).toBeInViewport({ ratio: 0.5 });
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
});

test(`all ${GAMES.length} games are listed and only those that are ready are links`, async ({ page }) => {
  await page.goto('/');
  await expect(tiles(page)).toHaveCount(GAMES.length);
  const links = await tiles(page).getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  expect(links).toEqual(READY.map(({ slug }) => `/${slug}`));
  await expect(tiles(page).filter({ hasText: 'Coming soon' })).toHaveCount(GAMES.length - READY.length);
  await expect(tiles(page).filter({ hasText: 'Crazy Eights' })).toContainText('You + 1 to 3 bots');
});

test('the FreeCell tile opens FreeCell', async ({ page }) => {
  await page.goto('/');
  await tiles(page).getByRole('link', { name: /FreeCell/ }).click();
  await expect(page).toHaveURL((url) => url.pathname.replace(/\/$/, '') === '/freecell');
  await expect(page.getByRole('heading', { level: 1, name: 'FreeCell' })).toBeAttached();
  await expect(page.locator('[data-card]')).toHaveCount(52);
});

test('searching finds a game by another name', async ({ page }) => {
  await page.goto('/');
  await search(page).fill('klondike');
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page)).toContainText('Solitaire');
});

test('the Board filter leaves the 4 board games', async ({ page }) => {
  await page.goto('/');
  const board = page.getByRole('button', { name: 'Board', exact: true });
  await board.click();
  await expect(board).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles(page)).toHaveCount(4);
});

test('a search with no match says so and can be reset', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await search(page).fill('zzz');
  await expect(page.getByText('No treasure under that name.')).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Show all games' }).click();
  await expect(tiles(page)).toHaveCount(GAMES.length);
  await expect(search(page)).toHaveValue('');
  await expect(search(page)).toBeFocused();
  await expect(page.getByText('No treasure under that name.')).toHaveCount(0);
});

test('screen readers hear the count, the message when nothing matches, and the return to all games', async ({ page }) => {
  await page.goto('/');
  await expect(search(page)).toBeEnabled();
  const status = page.getByRole('status');
  await expect(status).toHaveText('');
  await search(page).fill('klondike');
  await expect(status).toHaveText(`1 of ${GAMES.length} games shown`);
  await search(page).fill('zzz');
  await expect(status).toHaveText('No treasure under that name.');
  await page.getByRole('button', { name: 'Show all games' }).click();
  await expect(status).toHaveText(`All ${GAMES.length} games shown`);
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await expect(status).toHaveText(`4 of ${GAMES.length} games shown`);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(status).toHaveText(`All ${GAMES.length} games shown`);
});

test('Continue playing is hidden without a save', async ({ page }) => {
  await page.goto('/');
  await expect(search(page)).toBeEnabled();
  await expect(page.getByText('Continue playing')).toHaveCount(0);
});

test('Continue playing lists saved games that are ready, above the full list', async ({ page }) => {
  await seedSaves(page, [...GAMES.map(({ slug }) => slug), 'not-a-game']);
  await page.goto('/');
  const saved = page.getByRole('region', { name: 'Continue playing' });
  await expect(saved.getByRole('link')).toHaveCount(READY.length);
  await expect(saved.getByRole('link', { name: 'Solitaire' })).toHaveAttribute('href', '/solitaire');
  const savedBox = await saved.boundingBox();
  const firstTile = await tiles(page).first().boundingBox();
  expect(savedBox!.y + savedBox!.height).toBeLessThanOrEqual(firstTile!.y);
});

test('Continue playing appears without moving the page', async ({ page }) => {
  await seedSaves(page, ['solitaire']);
  // Hold the scripts back so the page is painted before they run.
  await page.route('**/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await tiles(page).first().waitFor();
  const before = await tiles(page).first().boundingBox();
  await expect(page.getByRole('region', { name: 'Continue playing' })).toBeVisible();
  const after = await tiles(page).first().boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
});

test('the Continue playing drawing stays whole when its tile is filtered out', async ({ page }) => {
  await seedSaves(page, ['solitaire']);
  await page.goto('/');
  const drawing = page.getByRole('region', { name: 'Continue playing' }).locator('svg');
  const board = page.getByRole('button', { name: 'Board', exact: true });
  await expect(drawing).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await drawing.screenshot({ animations: 'disabled' });
  await board.click();
  await expect(tiles(page)).toHaveCount(4);
  const after = await drawing.screenshot({ animations: 'disabled' });
  expect(after.equals(before)).toBe(true);
});

for (const [kind, value] of [
  ['is not JSON', 'junk'],
  ['is null', 'null'],
  ['has no version', '{"savedAt":1,"data":{}}'],
  ['has no time', '{"version":1,"data":{}}'],
  ['has no data', '{"version":1,"savedAt":1}'],
]) {
  test(`a save that ${kind} does not move the page`, async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem('gt:game:solitaire', text!), value);
    // Hold the scripts back so the page is painted before they run.
    await page.route('**/*.js', async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    await tiles(page).first().waitFor();
    const before = await tiles(page).first().boundingBox();
    await expect(search(page)).toBeEnabled();
    await expect(page.locator('html')).not.toHaveAttribute('data-saved');
    const after = await tiles(page).first().boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
    await expect(page.getByText('Continue playing')).toHaveCount(0);
  });
}

for (const [kind, finished] of [['finished', true], ['unfinished', false]] as const) {
  test(`a kept ${kind} game ${finished ? 'is not' : 'is'} one to continue`, async ({ page }) => {
    await page.addInitScript(
      (over) =>
        localStorage.setItem(
          'gt:game:solitaire',
          JSON.stringify({ version: 1, savedAt: 1, data: {}, ...(over && { finished: true }) }),
        ),
      finished,
    );
    // Hold the scripts back so the page is painted before they run.
    await page.route('**/*.js', async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    await tiles(page).first().waitFor();
    await expect(page.locator('html[data-saved]')).toHaveCount(finished ? 0 : 1);
    const before = await tiles(page).first().boundingBox();
    await expect(search(page)).toBeEnabled();
    await expect(page.getByRole('region', { name: 'Continue playing' })).toHaveCount(finished ? 0 : 1);
    const after = await tiles(page).first().boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
  });
}

test('Surprise me opens a ready game', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Surprise me' }).click();
  await expect(page).toHaveURL((url) => READY.some(({ slug }) => url.pathname.replace(/\/$/, '') === `/${slug}`));
});

test('nothing is requested from another address', async ({ page, baseURL }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  await page.goto('/');
  await search(page).fill('chess');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForLoadState('networkidle');
  await page.goto('/nowhere');
  await page.waitForLoadState('networkidle');

  expect(requested.length).toBeGreaterThan(1);
  const elsewhere = requested.filter(
    (url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin,
  );
  expect(elsewhere).toEqual([]);
});

test('the page never scrolls sideways', async ({ page }) => {
  await seedSaves(page, ['solitaire']);
  for (const path of ['/', '/nowhere']) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  }
});

test('the keyboard reaches search, filters and ready games, and skips games to come', async ({ page }) => {
  await page.goto('/');
  await expect(search(page)).toBeEnabled();
  const reached: string[] = [];
  for (let i = 0; i < 20 + READY.length; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (el === document.body) return '';
      const outlined = getComputedStyle(el).outlineStyle !== 'none';
      // Drawings contain text too, such as the K on a card, so read the name itself.
      const label = el.querySelector<HTMLElement>('.name') ?? el;
      return `${el.getAttribute('aria-label') ?? label.innerText}${outlined ? '' : ' (no visible focus)'}`;
    });
    if (!focused) break;
    reached.push(focused);
  }
  expect(reached.slice(reached.indexOf('Search games'))).toEqual([
    'Search games', 'All', 'Cards', 'Board', 'Puzzles', ...READY.map(({ name }) => name), 'See the games',
  ]);
});

test('an unknown address gives a way back to the games', async ({ page }) => {
  const response = await page.goto('/nowhere');
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await page.locator('main').getByRole('link', { name: 'Back to the games' }).click();
  await expect(tiles(page)).toHaveCount(GAMES.length);
});

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });
  test('the games are still there and nothing dead is shown', async ({ page }) => {
    await page.goto('/');
    await expect(tiles(page)).toHaveCount(GAMES.length);
    await expect(page.getByRole('link', { name: 'Play Solitaire' })).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveCount(0);
  });
});
