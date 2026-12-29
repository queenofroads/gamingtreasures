import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FAKE_COFFEE_SETUP as SETUP, PLAIN, WITH_COFFEE } from './servers';

const PAGES = { 'the homepage': '/', Solitaire: '/solitaire?seed=10', 'the not found page': '/nowhere' };
const NAME = 'Buy me a coffee';
const CHOICES: [string, string][] = [
  ['Espresso €3', SETUP.links.espresso],
  ['Cappuccino €5', SETUP.links.cappuccino],
  ['Coffee and cake €10', SETUP.links.cake],
  ['Choose your own amount', SETUP.links.other],
];

// Nothing here may ever reach Stripe.
test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/([^/]+\.)?stripe\.(com|network)\//, (route) => route.abort());
});

const loaded = async (page: Page, path: string) => {
  await page.goto(path);
  if (path.startsWith('/solitaire')) await page.locator('[data-card="C6"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
};
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
const popup = (page: Page) => page.getByRole('dialog', { name: `${SETUP.name} makes Gaming Treasure` });
const openButton = (page: Page, place: 'banner' | 'contentinfo') =>
  page.getByRole(place).getByRole('button', { name: NAME, exact: true });
const overflow = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('dialog[open]');
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      popup: box ? box.scrollWidth - box.clientWidth : 0,
    };
  });
const serious = async (page: Page) => {
  await settled(page);
  const { violations, passes } = await new AxeBuilder({ page }).analyze();
  expect(passes.length).toBeGreaterThan(0);
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join(', ')}`);
};

test.describe('while there is no coffee setup', () => {
  for (const [name, path] of Object.entries(PAGES)) {
    test(`${name} says nothing about coffee`, async ({ page }) => {
      await loaded(page, path);
      expect(await page.content()).not.toMatch(/coffee/i);
      await expect(page.locator('dialog')).toHaveCount(0);
    });
  }
});

test.describe('with a coffee setup', () => {
  test.use({ baseURL: WITH_COFFEE });

  for (const [name, path] of Object.entries(PAGES)) {
    test(`${name} has the button in the header and the footer`, async ({ page }) => {
      await loaded(page, path);
      await expect(page.getByRole('button', { name: NAME, exact: true })).toHaveCount(2);
      await expect(popup(page)).toHaveCount(0);
      for (const place of ['banner', 'contentinfo'] as const) {
        const button = openButton(page, place);
        await expect(button).toBeVisible();
        await expect(button).toHaveAttribute('type', 'button');
        await expect(button).toHaveAccessibleDescription('');
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });

    test(`the header button on ${name} sits at the right, beside the site's name`, async ({ page, isMobile }) => {
      await loaded(page, path);
      const button = openButton(page, 'banner');
      await expect(button).toHaveText(isMobile ? /Coffee$/ : /Buy me a coffee$/, { useInnerText: true });
      const home = (await page.getByRole('banner').getByRole('link', { name: 'Gaming Treasure' }).boundingBox())!;
      const box = (await button.boundingBox())!;
      const width = page.viewportSize()!.width;
      expect(box.x).toBeGreaterThan(home.x + home.width + 8);
      expect(width - (box.x + box.width)).toBeLessThanOrEqual(isMobile ? 24 : 60);
      // On one line with the name, so the header is no taller than before.
      expect(Math.abs(box.y + box.height / 2 - (home.y + home.height / 2))).toBeLessThan(2);
    });

    test(`on ${name} the popup opens from the header and the footer, and focus comes back`, async ({ page }) => {
      await loaded(page, path);
      for (const place of ['banner', 'contentinfo'] as const) {
        const button = openButton(page, place);
        const focusInside = () => popup(page).evaluate((box) => box.contains(document.activeElement));

        // Mouse, and the close button.
        await button.click();
        await expect(popup(page)).toBeVisible();
        expect(await focusInside()).toBe(true);
        await popup(page).getByRole('button', { name: 'Close' }).click();
        await expect(popup(page)).toBeHidden();
        await expect(button).toBeFocused();

        // Keyboard, and Escape.
        for (const key of ['Enter', 'Space']) {
          await button.press(key);
          await expect(popup(page)).toBeVisible();
          expect(await focusInside()).toBe(true);
          await page.keyboard.press('Escape');
          await expect(popup(page)).toBeHidden();
          await expect(button).toBeFocused();
        }

        // A press outside.
        await button.click();
        await page.mouse.click(4, 4);
        await expect(popup(page)).toBeHidden();
        await expect(button).toBeFocused();

        // A press inside does not close it.
        await button.click();
        await popup(page).getByText('Test story, not real.').click();
        await expect(popup(page)).toBeVisible();
        await page.keyboard.press('Escape');
      }
    });

    test(`${name} has no serious accessibility problems, open or closed`, async ({ page }) => {
      await loaded(page, path);
      expect(await serious(page)).toEqual([]);
      await openButton(page, 'banner').click();
      expect(await serious(page)).toEqual([]);
    });

    test(`${name} asks nothing of another website before a choice is pressed`, async ({ page }) => {
      const requested: string[] = [];
      page.on('request', (request) => requested.push(request.url()));
      await loaded(page, path);
      await openButton(page, 'banner').click();
      await expect(popup(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(requested.filter((url) => !url.startsWith('data:') && !url.startsWith(`${WITH_COFFEE}/`))).toEqual([]);
    });
  }

  test('the popup says what it should, in order, with four links all alike', async ({ page }) => {
    await loaded(page, '/');
    await openButton(page, 'banner').click();
    const box = popup(page);
    await expect(box.getByRole('heading')).toHaveText(`${SETUP.name} makes Gaming Treasure`);
    await expect(box.getByRole('img', { name: SETUP.name, exact: true })).toHaveAttribute('src', SETUP.photo);
    const text = (await box.innerText()).replace(/\s+/g, ' ');
    const parts = [
      'makes Gaming Treasure',
      ...SETUP.story,
      'The games are free, and they stay free. If one of them made your day a little better, a coffee is a lovely way to say so.',
      'Espresso €3',
      'Cappuccino €5',
      'Coffee and cake €10',
      'Choose your own amount',
      'Every coffee comes with the Golden Chest card back.',
      "You pay once, on Stripe's secure page.",
    ];
    const at = parts.map((part) => text.indexOf(part));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));

    const links = box.getByRole('link');
    await expect(links).toHaveCount(4);
    const looks = new Set<string>();
    const sizes = new Set<string>();
    for (const [i, [label, href]] of CHOICES.entries()) {
      const link = links.nth(i);
      await expect(link).toHaveAccessibleName(label);
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('referrerpolicy', 'strict-origin');
      await expect(link).not.toHaveAttribute('target');
      const { width, height } = (await link.boundingBox())!;
      expect(height).toBeGreaterThanOrEqual(44);
      sizes.add(`${Math.round(width)}x${Math.round(height)}`);
      looks.add(
        await link.evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.backgroundColor, s.color, s.borderTopStyle, s.borderTopColor, s.font, s.boxShadow].join();
        }),
      );
    }
    expect(sizes.size).toBe(1);
    expect(looks.size).toBe(1);
  });

  test('a choice goes to Stripe in the same tab, naming only this site', async ({ page, context }) => {
    const seen: (string | undefined)[] = [];
    await context.route(SETUP.links.cappuccino, (route) => {
      seen.push(route.request().headers()['referer']);
      return route.fulfill({ contentType: 'text/html', body: '<title>Stand-in for Stripe</title>' });
    });
    await loaded(page, '/solitaire?seed=10');
    await openButton(page, 'banner').click();
    await popup(page).getByRole('link', { name: 'Cappuccino €5' }).click();
    await expect(page).toHaveURL(SETUP.links.cappuccino);
    expect(context.pages()).toHaveLength(1);
    expect(seen).toEqual([`${WITH_COFFEE}/`]);
  });

  test('the page behind stays put while the popup is open', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await loaded(page, '/');
    await openButton(page, 'contentinfo').scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await openButton(page, 'contentinfo').click();
    await settled(page);
    await page.mouse.move(4, 4);
    await page.mouse.wheel(0, -600);
    await page.mouse.move(180, 320);
    await page.mouse.wheel(0, 2000);
    await page.mouse.wheel(0, -4000);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    // The popup itself can be scrolled to its last line.
    await popup(page).getByText("You pay once, on Stripe's secure page.").scrollIntoViewIfNeeded();
    await expect(popup(page).getByText("You pay once, on Stripe's secure page.")).toBeInViewport();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  for (const width of [320, 360, 1280]) {
    test(`nothing scrolls sideways at ${width}, open or closed`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      for (const path of [...Object.values(PAGES), '/thanks']) {
        await loaded(page, path);
        expect(await overflow(page), path).toEqual({ page: 0, popup: 0 });
        await openButton(page, 'banner').click();
        await settled(page);
        expect(await overflow(page), path).toEqual({ page: 0, popup: 0 });
      }
    });
  }

  test('opening it during Solitaire loses nothing', async ({ page }) => {
    await loaded(page, '/solitaire?seed=10');
    await page.getByRole('button', { name: /^Stock/ }).click();
    await settled(page);
    const state = () =>
      page.evaluate(() => ({
        save: localStorage.getItem('gt:game:solitaire'),
        board: document.querySelector('.solitaire')!.innerHTML,
      }));
    const before = await state();
    expect(before.save).not.toBeNull();
    await openButton(page, 'banner').click();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toBeHidden();
    const after = await state();
    expect(after.save).toBe(before.save);
    expect(after.board).toBe(before.board);
  });

  test('the Solitaire table is the same size and place as without it', async ({ page }) => {
    const measure = async (site: string) => {
      await loaded(page, `${site}${PAGES.Solitaire}`);
      return page.locator('.solitaire').boundingBox();
    };
    expect(await measure(WITH_COFFEE)).toEqual(await measure(PLAIN));
  });
});

test.describe('the Thanks page', () => {
  const save = (page: Page, slug: string) =>
    page.addInitScript((name) => {
      localStorage.setItem(`gt:game:${name}`, JSON.stringify({ version: 1, savedAt: Date.now(), data: {} }));
    }, slug);
  const main = (page: Page) => page.locator('main');

  const SHORT = 'That was kind of you.';
  const LONG = `${SHORT} Your Golden Chest card back is ready on this device.`;
  const words = (page: Page) => main(page).locator('p');

  test('thanks, keeps both settings and offers a game', async ({ page }) => {
    const start = Date.now();
    await page.goto('/thanks');
    await expect(page.getByRole('heading', { level: 1, name: 'Thank you!' })).toBeVisible();
    await expect(words(page)).toHaveText(LONG, { useInnerText: true });
    await expect(main(page).getByRole('link', { name: 'Pick a game' })).toHaveAttribute('href', '/#games');
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
    expect(await main(page).innerText()).not.toMatch(/paid|payment|received|donat|charity|support us/i);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('gt:setting:golden-chest'))).toBe('true');
    const at = Number(await page.evaluate(() => localStorage.getItem('gt:setting:coffee-at')));
    expect(at).toBeGreaterThanOrEqual(start);
    expect(at).toBeLessThanOrEqual(Date.now());
  });

  test('links back to the saved game', async ({ page }) => {
    await save(page, 'solitaire');
    // Saved later, but not a game that is ready.
    await save(page, 'chess');
    await page.goto('/thanks');
    await expect(main(page).getByRole('link', { name: 'Back to your game' })).toHaveAttribute('href', '/solitaire');
    await expect(main(page).getByRole('link', { name: 'Pick a game' })).toHaveCount(0);
  });

  test('offers the games when the only save is of a game that is not ready', async ({ page }) => {
    await save(page, 'chess');
    await page.goto('/thanks');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('gt:setting:golden-chest'))).toBe('true');
    await expect(main(page).getByRole('link', { name: 'Pick a game' })).toHaveAttribute('href', '/#games');
  });

  const BROKEN: Record<string, () => void> = {
    'storage is blocked': () => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    },
    'storage is full': () => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    },
  };
  for (const [name, breakStorage] of Object.entries(BROKEN)) {
    test(`promises no card back when ${name}`, async ({ page }) => {
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await page.addInitScript(breakStorage);
      await page.goto('/thanks');
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1, name: 'Thank you!' })).toBeVisible();
      await expect(words(page)).toHaveText(SHORT, { useInnerText: true });
      await expect(picture(page)).toBeHidden();
      await expect(main(page).getByRole('link', { name: 'Pick a game' })).toHaveAttribute('href', '/#games');
      expect(errors).toEqual([]);
    });
  }

  const picture = (page: Page) => main(page).locator('.gift');

  test('shows the card back once it is stored, with the button still on the screen', async ({ page }) => {
    await page.goto('/thanks');
    await expect(picture(page)).toBeVisible();
    await expect(picture(page)).toHaveAttribute('aria-hidden', 'true');
    await page.evaluate(() => document.fonts.ready);
    await expect(main(page).getByRole('link', { name: 'Pick a game' })).toBeInViewport({ ratio: 1 });
  });

  test('has no serious accessibility problems and nothing from another website', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    await page.goto('/thanks');
    expect(await serious(page)).toEqual([]);
    expect(requested.filter((url) => !url.startsWith('data:') && !url.startsWith(`${PLAIN}/`))).toEqual([]);
  });

  test.describe('before its script runs', () => {
    test.use({ javaScriptEnabled: false });
    test('reads well', async ({ page }) => {
      await page.goto('/thanks');
      await expect(page.getByRole('heading', { level: 1, name: 'Thank you!' })).toBeVisible();
      await expect(main(page).getByRole('link', { name: 'Pick a game' })).toBeVisible();
      await expect(words(page)).toHaveText(SHORT, { useInnerText: true });
      await expect(picture(page)).toBeHidden();
    });

    test('a page with a coffee setup shows no button that could not work', async ({ page }) => {
      await page.goto(`${WITH_COFFEE}/`);
      await expect(page.getByRole('button', { name: NAME })).toHaveCount(0);
    });
  });
});

test.describe('the Golden Chest card back', () => {
  const shown = (page: Page) => page.locator('#card-back-shown');
  const stock = (page: Page) => page.getByRole('button', { name: /^Stock/ });
  const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
  const choice = (page: Page) => settings(page).getByRole('group', { name: 'Card back' });
  const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true }).click();
  const unlock = async (page: Page) => {
    await page.goto('/thanks');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('gt:setting:golden-chest'))).toBe('true');
  };
  /** The stock and one face-down card, as they look. */
  const backs = async (page: Page) => {
    await settled(page);
    return [await stock(page).screenshot(), await page.locator('[data-card][data-up="false"]').last().screenshot()];
  };

  test('is not shown or spoken of until the gift is unlocked', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gt:setting:card-back', '"golden"'));
    await loaded(page, '/solitaire?seed=10');
    await expect(shown(page)).toHaveAttribute('href', '#card-back-plain');
    await openSettings(page);
    await expect(settings(page)).toBeVisible();
    await expect(choice(page)).toHaveCount(0);
    expect(await settings(page).innerText()).not.toMatch(/card back|golden|gift/i);
  });

  test('is on the cards after a visit to the Thanks page, and can be put away', async ({ page }) => {
    await loaded(page, '/solitaire?seed=10');
    const before = await backs(page);
    await unlock(page);
    await loaded(page, '/solitaire?seed=10');
    await expect(shown(page)).toHaveAttribute('href', '#card-back-golden');
    for (const place of ['.stock use', '[data-up="false"] use']) {
      await expect(page.locator(place).first()).toHaveAttribute('href', '#card-back');
    }
    const golden = await backs(page);
    golden.forEach((look, i) => expect(look.equals(before[i]!)).toBe(false));

    await stock(page).click();
    await settled(page);
    const state = () =>
      page.evaluate(() => ({
        save: localStorage.getItem('gt:game:solitaire'),
        board: document.querySelector('.solitaire .board')!.innerHTML,
      }));
    const game = await state();
    expect(game.save).not.toBeNull();

    await openSettings(page);
    await expect(choice(page).getByRole('radio', { name: /^Golden Chest Your thank-you gift/ })).toBeChecked();
    // It comes last.
    await expect(settings(page).getByRole('group').last()).toHaveAccessibleName('Card back');
    await choice(page).getByRole('radio', { name: /^Classic The blue pattern/ }).check();
    await expect(shown(page)).toHaveAttribute('href', '#card-back-plain');
    expect(await state()).toEqual(game);
    await settings(page).getByRole('button', { name: 'Done' }).click();

    await page.reload();
    await page.locator('[data-card="C6"]').waitFor();
    await expect(shown(page)).toHaveAttribute('href', '#card-back-plain');
    expect((await state()).save).toBe(game.save);
    await openSettings(page);
    await expect(choice(page).getByRole('radio', { name: /^Classic/ })).toBeChecked();
  });
});
