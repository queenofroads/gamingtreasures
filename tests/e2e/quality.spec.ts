import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { nearlyWon, seedState, tallColumn } from './boards';

const DEAL = '/solitaire?seed=10';
const card = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Text that is still fading in has a contrast of its own, so wait for it. */
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

async function win(page: Page) {
  await seedState(page, nearlyWon());
  await page.goto('/solitaire');
  await button(page, 'Finish').click();
  await page.getByRole('heading', { name: 'You found the treasure!' }).waitFor();
}

test.describe('accessibility', () => {
  const SCREENS: Record<string, (page: Page) => Promise<unknown>> = {
    'the homepage': (page) => page.goto('/'),
    'the homepage with a game to continue': async (page) => {
      await seedState(page, tallColumn());
      await page.goto('/');
      await page.getByRole('heading', { name: 'Continue playing' }).waitFor();
    },
    'a search with no match': async (page) => {
      await page.goto('/');
      await page.getByRole('searchbox').fill('zzz');
      await button(page, 'Show all games').waitFor();
    },
    'the not found page': (page) => page.goto('/nowhere'),
    Solitaire: async (page) => {
      await page.goto(DEAL);
      await card(page, 'C6').waitFor();
    },
    'Solitaire with a card selected': async (page) => {
      await page.goto(DEAL);
      await card(page, 'C6').click();
      await page.locator('[data-target="true"]').waitFor();
    },
    'the Solitaire settings': async (page) => {
      await page.goto(DEAL);
      await button(page, 'Settings').click();
      await page.getByRole('dialog', { name: 'Settings' }).waitFor();
    },
    'a won game': win,
  };

  for (const [name, visit] of Object.entries(SCREENS)) {
    test(`${name} has no serious problems`, async ({ page }) => {
      await visit(page);
      await settled(page);
      const { violations, passes } = await new AxeBuilder({ page }).analyze();
      expect(passes.length).toBeGreaterThan(0);
      const serious = violations
        .filter(({ impact }) => impact === 'serious' || impact === 'critical')
        .map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join(', ')}`);
      expect(serious).toEqual([]);
    });
  }
});

test.describe('motion', () => {
  /** Notes everything that takes time to move, from before the page's own scripts run. */
  const watch = (page: Page) =>
    page.addInitScript(() => {
      const seen = ((window as any).moved = new Set<string>());
      const lasts = (animation: Animation) => {
        const { duration, delay } = animation.effect!.getComputedTiming();
        return Number(duration) > 0 || Number(delay) > 0;
      };
      const note = (animation: Animation) => {
        const { target } = animation.effect as KeyframeEffect;
        if (lasts(animation)) seen.add(`${animation.constructor.name} on ${target?.outerHTML.slice(0, 60)}`);
      };
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        note(animation);
        return animation;
      };
      const look = () => {
        document.getAnimations().forEach(note);
        requestAnimationFrame(look);
      };
      look();
    });
  const moved = async (page: Page) => {
    await page.waitForTimeout(150);
    return page.evaluate(() => [...((window as any).moved as Set<string>)]);
  };

  /** Each step leaves something behind that would move for a visitor who has not asked for stillness. */
  const STEPS: Record<string, (page: Page) => Promise<unknown>> = {
    'the homepage': async (page) => {
      await page.goto('/');
      await expect(page.getByRole('searchbox')).toBeEnabled();
      await page.locator('[data-slug="solitaire"] a').hover();
    },
    'a deal, a move, a drag and the settings': async (page) => {
      await page.goto(DEAL);
      await card(page, 'C6').click();
      await card(page, 'H7').click();
      await page.getByRole('button', { name: /^Stock/ }).click();
      const { x, y } = (await card(page, 'H11').boundingBox())!;
      await page.mouse.move(x + 20, y + 20);
      await page.mouse.down();
      await page.mouse.move(x + 60, y + 200, { steps: 4 });
      await page.mouse.up();
      await button(page, 'Settings').click();
      await page.getByRole('dialog', { name: 'Settings' }).waitFor();
    },
    'Finish and a win': win,
  };

  for (const [name, act] of Object.entries(STEPS)) {
    test(`with reduced motion nothing moves during ${name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await watch(page);
      await act(page);
      expect(await moved(page)).toEqual([]);
    });
    test(`without it, things do move during ${name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await watch(page);
      await act(page);
      expect(await moved(page)).not.toEqual([]);
    });
  }
});

test('the tallest column fits a 1280 by 800 screen with every rank whole', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the phone has its own test');
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedState(page, tallColumn());
  await page.goto('/solitaire');
  await card(page, 'S1').waitFor();
  await settled(page);
  await page.evaluate(() => document.fonts.ready);

  const column = await page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d')!;
    const places = [...document.querySelectorAll<HTMLElement>('[data-pile="tableau-6"] [data-up="true"]')];
    return places.map((place) => {
      const box = place.getBoundingClientRect();
      const label = document.querySelector(`#card-${place.dataset.card} text`)!;
      const scale = box.height / 140;
      pen.font = `${label.getAttribute('font-size')}px Caprasimo`;
      const ink = pen.measureText(label.textContent!).actualBoundingBoxDescent;
      return {
        top: box.top,
        bottom: box.bottom,
        rankEnds: box.top + (70 + Number(label.getAttribute('y')) + ink) * scale,
      };
    });
  });
  expect(column).toHaveLength(13);
  expect(column.at(-1)!.bottom).toBeLessThanOrEqual(800);
  for (let i = 1; i < column.length; i++) {
    expect(column[i - 1]!.rankEnds, `rank ${14 - i}`).toBeLessThanOrEqual(column[i]!.top);
  }
});

test('the drawing under Continue playing uses the same lettering as its tile', async ({ page }) => {
  await seedState(page, tallColumn());
  await page.goto('/');
  const drawing = page.getByRole('region', { name: 'Continue playing' }).locator('svg');
  await drawing.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  // The tile's own drawing, shown at the thumbnail's size, must be the same picture.
  const thumbnail = await drawing.screenshot();
  await drawing.evaluate((svg) => {
    svg.innerHTML = document.querySelector('#art-solitaire')!.innerHTML;
  });
  expect((await drawing.screenshot()).equals(thumbnail)).toBe(true);
});
