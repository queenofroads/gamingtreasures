/** What the tests of Hangman and Treasure Word share. */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Stored before the first visit only, so a reload meets whatever the game left. */
export const seed = (page: Page, slug: string, data: unknown) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, value!);
    },
    [`gt:game:${slug}`, JSON.stringify({ version: 1, savedAt: 1, data })],
  );

export const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

export const key = (page: Page, letter: string) => page.locator(`[data-key="${letter}"]`);
export const status = (page: Page) => page.getByRole('status');

/** Every complaint and every request to another site, from now on. */
export function watch(page: Page) {
  const faults: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && faults.push(m.text()));
  page.on('pageerror', (e) => faults.push(e.message));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') faults.push(r.url());
  });
  return faults;
}

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

/** The board is on the screen without scrolling, with nothing off to the side and keys to tap. */
export async function expectFits(page: Page) {
  const at = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - innerWidth,
    bottom: document.querySelector('.board')!.getBoundingClientRect().bottom - innerHeight,
    keys: [...document.querySelectorAll('.keyboard button')].map((b) => {
      const { width, height } = b.getBoundingClientRect();
      return [width, height];
    }),
  }));
  expect(at.sideways).toBeLessThanOrEqual(0);
  expect(at.bottom).toBeLessThanOrEqual(0);
  expect(at.keys.length).toBeGreaterThan(25);
  expect(Math.min(...at.keys.map((k) => k[0]!))).toBeGreaterThanOrEqual(32);
  expect(Math.min(...at.keys.map((k) => k[1]!))).toBeGreaterThanOrEqual(44);
}

/** Holds the scripts back and compares the first drawing with the finished one. */
export async function expectStill(page: Page, path: string, ready: () => Promise<unknown>) {
  await page.route('**/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  const boxes = () =>
    page.evaluate(() =>
      ['.board', '.keyboard', '.guide', '[data-key="m"]'].map((s) => {
        const { x, y, width, height } = document.querySelector(s)!.getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      }),
    );
  await page.goto(path, { waitUntil: 'commit' });
  await page.locator('.guide').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const before = await boxes();
  await ready();
  expect(await boxes()).toEqual(before);
}

/** The CSS animations and transitions that are running or about to. */
export const moving = (page: Page) =>
  page.evaluate(
    () => document.getAnimations().filter((a) => Number(a.effect!.getComputedTiming().duration) > 0).length,
  );
