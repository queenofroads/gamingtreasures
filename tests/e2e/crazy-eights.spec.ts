import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { longHand, position, SAVE, seed } from './eights-boards';

/** Seed 4 deals the person 4S 5S QS 4H JH 10C JC on the 6 of clubs, with one bot. */
const DEAL = '/crazy-eights?seed=4';
const STATS = 'gt:stats:crazy-eights';
const BOTS = 'gt:setting:crazy-eights:bots';
/** Longer than a bot's pause and the slowed answers below together. */
const LATE = 2600;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const hand = (page: Page) => page.getByRole('group', { name: /^Your hand/ });
const inHand = (page: Page, id: string) => page.locator(`.hand [data-card="${id}"] > button`);
const pile = (page: Page) => page.getByRole('img', { name: /^Pile/ });
const stock = (page: Page) => page.getByRole('button', { name: /^Stock/ });
const seats = (page: Page) => page.getByRole('list', { name: 'Players' }).getByRole('listitem');
const panel = (page: Page) => page.locator('.panel');
const suits = (page: Page) => page.getByRole('group', { name: /^Choose the next suit/ });
const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const myTurn = (page: Page) => expect(seats(page).first()).toHaveAttribute('aria-current', 'true', { timeout: 20_000 });
const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

/** Waits for cards in flight to land. */
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

async function open(page: Page, path = '/crazy-eights') {
  await page.goto(path);
  await expect(page.locator('.hand [data-card]')).not.toHaveCount(0);
  await settled(page);
}

/** Two bots that can both answer, and a person with cards of every kind. */
const table = () =>
  position({ hands: ['S5 H8 D3 C9 H2', 'S6 S7 D9 C2', 'S9 S10 C5 D6'], top: 'S4', stock: 'C3 C4', rest: 'stock' });
/** The person holds no match, and one card is left to draw before the pile is shuffled. */
const stuck = () => position({ hands: ['D3 D4', 'S2 S5 S6'], top: 'H8', suit: 'S', stock: 'C9', reshuffles: 0 });

/** Holds every answer from a bot's worker back, and notes when one arrives. */
const slowBot = (page: Page) =>
  page.addInitScript(() => {
    const Real = window.Worker;
    (window as any).answers = 0;
    window.Worker = class extends Real {
      set onmessage(hear: any) {
        super.onmessage = (event: MessageEvent) => {
          if (!('id' in event.data)) return hear(event);
          setTimeout(() => {
            (window as any).answers++;
            hear(event);
          }, 1500);
        };
      }
    } as any;
  });
const answers = (page: Page) => page.evaluate(() => (window as any).answers as number);

function errorsOf(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test('a fresh deal shows a sorted hand and marks what can be played, not by colour alone', async ({ page }) => {
  await open(page, DEAL);
  const ids = await page.locator('.hand [data-card]').evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.card));
  expect(ids).toEqual(['S4', 'S5', 'S12', 'H4', 'H11', 'C10', 'C11']);
  await expect(pile(page)).toHaveAccessibleName('Pile, 6 of clubs on top');
  await expect(panel(page)).toContainText('Match clubsor any 6');
  await expect(seats(page)).toHaveCount(2);
  await expect(seats(page).nth(1)).toContainText('Pearl7 cards');

  await expect(hand(page).getByRole('button', { name: /can be played/ })).toHaveCount(2);
  await expect(inHand(page, 'C10')).toHaveAccessibleName('10 of clubs, can be played');
  const top = async (id: string) => (await inHand(page, id).boundingBox())!.y;
  expect(await top('C10')).toBeLessThan((await top('H11')) - 5);
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(await stored(page, SAVE)).toBeNull();
});

test('a card that does not match says so and stays', async ({ page }) => {
  await open(page, DEAL);
  await inHand(page, 'H11').click();
  await expect(panel(page)).toContainText('The Jack of hearts does not match.');
  await expect(hand(page)).toHaveAccessibleName('Your hand, 7 cards');
  await stock(page).click();
  await expect(panel(page)).toContainText('You have a card to play, so you cannot draw.');
  expect(await stored(page, SAVE)).toBeNull();
});

test('a card is played, each bot answers from its worker in turn, and what they did stays in sight', async ({ page }) => {
  const errors = errorsOf(page);
  await seed(page, table());
  await open(page);
  expect(page.workers()).toHaveLength(0);
  const before = Date.now();
  await inHand(page, 'S5').click();
  await expect(pile(page)).toHaveAccessibleName('Pile, 5 of spades on top');
  await expect(seats(page).first()).toContainText('Played the 5 of spades');
  await expect(seats(page).nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(seats(page).nth(1)).toContainText('Thinking');
  await expect(panel(page)).toContainText("Pearl's turn.");
  await expect(hand(page).getByRole('button', { name: /can be played/ })).toHaveCount(0);

  await expect(seats(page).nth(1)).toContainText('3 cardsPlayed the 7 of spades');
  expect(Date.now() - before).toBeGreaterThanOrEqual(1000);
  await expect(seats(page).nth(2)).toHaveAttribute('aria-current', 'true');
  await myTurn(page);
  expect(Date.now() - before).toBeGreaterThanOrEqual(2100);
  await expect(seats(page).nth(1)).toContainText('Played the 7 of spades');
  await expect(seats(page).nth(2)).toContainText('Played the');
  // Still there, so the page did not have to choose for itself.
  expect(page.workers()).toHaveLength(1);
  expect(page.workers()[0]!.url()).toContain('bot.worker');
  expect(errors).toEqual([]);
});

test('a tap in a bot’s turn, or twice on one card, does nothing more', async ({ page }) => {
  await seed(page, table());
  await open(page);
  await page.evaluate(() => {
    const tap = (id: string) => document.querySelector<HTMLElement>(`.hand [data-card="${id}"] > button`)!.click();
    tap('S5');
    tap('S5');
    tap('H8');
    document.querySelector<HTMLElement>('[data-stock]')!.click();
  });
  await expect(hand(page)).toHaveAccessibleName('Your hand, 4 cards');
  await inHand(page, 'H8').click();
  await expect(suits(page)).toHaveCount(0);
  const { hands } = (await stored(page, SAVE)).data;
  expect(hands.map((h: unknown[]) => h.length)).toEqual([4, 4, 4]);
});

test('an eight asks for a suit beside the card, can be taken back, and then sets the suit', async ({ page, isMobile }) => {
  await seed(page, table());
  await open(page);
  const tap = (target: ReturnType<typeof button>) => (isMobile ? target.tap() : target.click());
  await tap(inHand(page, 'H8'));
  await expect(suits(page).getByRole('button')).toHaveText(['Spades', 'Hearts', 'Diamonds', 'Clubs']);
  const box = (await suits(page).boundingBox())!;
  const card = (await inHand(page, 'H8').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(Math.abs(box.y + box.height - card.y)).toBeLessThan(30);
  for (const one of await suits(page).getByRole('button').all()) {
    const { width, height } = (await one.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
  expect(await stored(page, SAVE)).toMatchObject({ data: { turn: 0 } });

  // A second tap on the eight, or one elsewhere, takes it back.
  await tap(inHand(page, 'H8'));
  await expect(suits(page)).toHaveCount(0);
  await tap(inHand(page, 'H8'));
  await page.locator('.panel').click();
  await expect(suits(page)).toHaveCount(0);

  await tap(inHand(page, 'H8'));
  await tap(button(page, 'Diamonds'));
  await expect(pile(page)).toHaveAccessibleName('Pile, 8 of hearts on top');
  await expect(panel(page)).toContainText('Match diamondsYou chose it');
  await expect(page.getByRole('status')).toHaveText('You played the 8 of hearts and chose diamonds.');
  // Pearl holds one diamond, and has to follow.
  await expect(seats(page).nth(1)).toContainText('Played the 9 of diamonds');
});

/** Taps a card while it is still on its way, sooner than a tap that waits for it to stand still. */
const tapInFlight = (page: Page, id: string) =>
  page.waitForFunction((card) => {
    const place = document.querySelector(`.hand [data-card="${card}"]`);
    if (!place?.getAnimations().length) return false;
    place.querySelector('button')!.click();
    return true;
  }, id);

async function everySuitInReach(page: Page) {
  await expect(suits(page)).toBeVisible();
  await settled(page);
  for (const one of await suits(page).getByRole('button').all()) {
    const { x, width } = (await one.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await one.click({ trial: true });
  }
}

test('an eight tapped while the cards are still being dealt has every suit in reach', async ({ page }) => {
  // Seed 1 deals the person the 8 of clubs, which stands last, by the right edge.
  await page.goto('/crazy-eights?seed=1');
  await tapInFlight(page, 'C8');
  await everySuitInReach(page);
});

test('an eight tapped while it is still coming from the stock has every suit in reach', async ({ page }) => {
  await seed(page, position({ hands: ['H2 D3 D4', 'S2 S5'], top: 'S9', stock: 'C8' }));
  await open(page);
  await button(page, 'Draw a card').click();
  await tapInFlight(page, 'C8');
  await everySuitInReach(page);
});

test('drawing goes on until a card fits, over the one shuffle, and the shuffle is announced', async ({ page }) => {
  await seed(page, stuck());
  await open(page);
  await expect(panel(page)).toContainText('Your turn. No match.');
  await expect(stock(page)).toHaveAccessibleName('Stock, 1 card. Draw a card');
  await button(page, 'Draw a card').click();
  await expect(panel(page)).toContainText('The pile will be shuffled into a new stock.');
  await expect(page.getByRole('status')).toHaveText('You drew the 9 of clubs. Draw again.');
  for (let i = 0; i < 45 && (await button(page, 'Draw a card').count()); i++) await stock(page).click();
  await expect(panel(page)).toContainText('You drew');
  await expect(panel(page)).toContainText('Play it.');
  await expect(hand(page).getByRole('button', { name: /can be played/ })).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText('You can play it.');
  expect((await stored(page, SAVE)).data.reshuffles).toBe(1);
});

test('with nothing to draw the person passes, and when all pass the lightest hand wins', async ({ page }) => {
  // Every diamond, eight and three is in the pile, so nobody can follow.
  await seed(page, position({ hands: ['C4 C1', 'S2 S9', 'H12 H13'], top: 'D3' }));
  await open(page);
  await expect(panel(page)).toContainText('No match. Stock empty.');
  await button(page, 'Pass').click();
  await expect(seats(page).first()).toContainText('Passed');
  await expect(heading(page, 'You found the treasure!')).toBeFocused();
  await expect(page.getByText('Nobody could play or draw, so the lightest hand won, with 5 points.')).toBeVisible();
  await expect(seats(page).nth(1)).toContainText('11 points');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('a tie for the lightest hand is a draw', async ({ page }) => {
  await seed(page, position({ hands: ['C4 C1', 'S5'], top: 'D3' }));
  await open(page);
  await button(page, 'Pass').click();
  await expect(heading(page, 'You share the treasure.')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Pearl passed. It is a draw.');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('the last card wins, and Play again deals at once', async ({ page }) => {
  await seed(page, position({ hands: ['D3', 'S2 S4'], top: 'D9', rest: 'stock' }));
  await open(page);
  await inHand(page, 'D3').click();
  await expect(heading(page, 'You found the treasure!')).toBeFocused();
  await expect(page.locator('.chest use')).toHaveCount(5);
  await expect(page.getByText('You played your last card. 1 win from 1 game on this device.')).toBeVisible();
  expect(await stored(page, SAVE)).toBeNull();
  await expect(button(page, 'Undo')).toBeDisabled();
  const again = button(page, 'Play again');
  await expect(again).toBeInViewport({ ratio: 1 });
  await again.click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 7 cards');
  await expect(stock(page)).toBeFocused();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 1 });
});

test('a bot that goes out wins, which counts as a loss', async ({ page }) => {
  await seed(page, position({ hands: ['D3 C4', 'S2 S4', 'D5'], top: 'D9' }));
  await open(page);
  await inHand(page, 'D3').click();
  await expect(heading(page, 'Finn got there first.')).toBeVisible();
  await expect(page.getByText('You had 1 card left.')).toBeVisible();
  await expect(page.locator('.chest use').first()).toHaveAttribute('href', '#chest-shut');
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('a first turn that has only drawn is saved and asked about', async ({ page }) => {
  // The opening deal of a two-player game, with a hand that fits nothing.
  await seed(
    page,
    position({ hands: ['H1 H2 H3 H4 D1 D2 D3', 'S1 S2 S3 S4 S5 S6 S7'], top: 'C9', rest: 'stock', stock: 'H5', reshuffles: 0 }),
  );
  await open(page);
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.evaluate(() => sessionStorage.removeItem('seeded'));
  await open(page);
  await button(page, 'Draw a card').click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 8 cards');
  expect((await stored(page, SAVE)).data.hands[0]).toHaveLength(8);
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog', { name: 'Bury this game and deal a new one?' })).toBeVisible();
});

test('a draw that shuffles the pile is progress too, though it leaves few cards in the hand and one in the pile', async ({ page }) => {
  await seed(page, position({ hands: ['D3', 'S5'], top: 'H8', suit: 'S', reshuffles: 0 }));
  await open(page);
  await button(page, 'Draw a card').click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 2 cards');
  expect((await stored(page, SAVE)).data).toMatchObject({ reshuffles: 1, discard: [{ id: 'H8' }] });
  await button(page, 'New game').click();
  await expect(page.getByRole('dialog', { name: 'Bury this game and deal a new one?' })).toBeVisible();
});

test('a reload brings the game back', async ({ page }) => {
  await open(page, DEAL);
  await inHand(page, 'C10').click();
  await myTurn(page);
  const saved = (await stored(page, SAVE)).data;
  await page.reload();
  await expect(hand(page).locator('[data-card]')).toHaveCount(saved.hands[0].length);
  expect((await stored(page, SAVE)).data).toEqual(saved);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Continue playing' }).getByRole('link', { name: 'Crazy Eights' })).toBeVisible();
});

test('leaving in a bot’s turn keeps the turn, and the bot plays on the way back', async ({ page }) => {
  await slowBot(page);
  await seed(page, table());
  await open(page);
  await inHand(page, 'S5').click();
  await expect(seats(page).nth(1)).toContainText('Thinking');
  await page.goto('/');
  await page.waitForTimeout(LATE);
  expect(page.workers()).toHaveLength(0);
  expect((await stored(page, SAVE)).data).toMatchObject({ turn: 1, suit: 'S' });
  await open(page);
  await expect(seats(page).nth(1)).toContainText('Played the 7 of spades');
});

test('a damaged save gives a message and a fresh deal', async ({ page }) => {
  const broken = table();
  broken.stock.pop();
  await seed(page, broken);
  await open(page);
  await expect(page.getByRole('alert')).toContainText("couldn't be opened");
  await expect(hand(page)).toHaveAccessibleName('Your hand, 7 cards');
});

test('a late answer from the bot never lands after Undo', async ({ page }) => {
  await slowBot(page);
  await seed(page, table());
  await open(page);
  await inHand(page, 'S5').click();
  await expect(seats(page).nth(1)).toContainText('Thinking');
  await button(page, 'Undo').click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 5 cards');
  await expect.poll(() => answers(page)).toBe(1);
  await page.waitForTimeout(LATE);
  await expect(pile(page)).toHaveAccessibleName('Pile, 4 of spades on top');
  expect((await stored(page, SAVE)).data).toEqual(table());
  // The bot still answers the next move.
  await inHand(page, 'S5').click();
  await expect(seats(page).nth(1)).toContainText('Played the 7 of spades');
});

test('a late answer from the bot never lands after New game', async ({ page }) => {
  await slowBot(page);
  await seed(page, table());
  await open(page);
  await inHand(page, 'S5').click();
  await expect(seats(page).nth(1)).toContainText('Thinking');
  await button(page, 'New game').click();
  await button(page, 'Deal a new one').click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 7 cards');
  const top = await pile(page).getAttribute('aria-label');
  await expect.poll(() => answers(page)).toBe(1);
  await page.waitForTimeout(LATE);
  expect(await pile(page).getAttribute('aria-label')).toBe(top);
  await expect(seats(page).nth(1)).toContainText('7 cards');
  expect(await stored(page, SAVE)).toBeNull();
  expect(await stored(page, STATS)).toEqual({ played: 1, won: 0 });
});

test('without a worker the bots play all the same', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException('No workers here.', 'SecurityError');
      }
    } as any;
  });
  await seed(page, table());
  await open(page);
  await inHand(page, 'S5').click();
  await expect(seats(page).nth(1)).toContainText('Played the 7 of spades');
  await myTurn(page);
});

test('Undo goes back past forced draws to the last choice', async ({ page }) => {
  await seed(page, position({ hands: ['D3 C4', 'D5 S2 S4'], top: 'D9', stock: 'C1 C2 H5', rest: 'pile' }));
  await open(page);
  await inHand(page, 'D3').click();
  await expect(button(page, 'Draw a card')).toBeVisible();
  await button(page, 'Draw a card').click();
  await expect(hand(page)).toHaveAccessibleName('Your hand, 2 cards');
  await button(page, 'Undo').click();
  await expect(pile(page)).toHaveAccessibleName('Pile, 9 of diamonds on top');
  await expect(hand(page)).toHaveAccessibleName('Your hand, 2 cards');
  await expect(inHand(page, 'D3')).toBeVisible();
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('the number of bots starts with the next game and is remembered', async ({ page }) => {
  await open(page, DEAL);
  await button(page, 'Settings').click();
  await expect(page.getByRole('radio', { name: /One bot/ })).toBeChecked();
  await expect(page.getByText('This starts with your next game.')).toBeVisible();
  await page.getByRole('radio', { name: /Three bots/ }).check();
  await button(page, 'Done').click();
  await expect(seats(page)).toHaveCount(2);
  await button(page, 'New game').click();
  await expect(seats(page)).toHaveCount(4);
  await expect(hand(page)).toHaveAccessibleName('Your hand, 5 cards');
  await page.reload();
  await expect(seats(page)).toHaveCount(4);
});

test('a whole turn can be played with the keyboard alone', async ({ page }) => {
  await seed(page, position({ hands: ['S5 S6 H8 C9', 'S7 S2 S3 D2 D3'], top: 'S4', rest: 'stock' }));
  await open(page);
  await button(page, 'Settings').focus();
  await page.keyboard.press('Tab');
  await expect(stock(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(inHand(page, 'S5')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(inHand(page, 'S6')).toBeFocused();
  await myTurn(page);
  await expect(inHand(page, 'S6')).toBeFocused();

  // The eight stands last, so one step back from the first card reaches it.
  await page.keyboard.press('ArrowLeft');
  await expect(inHand(page, 'H8')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(button(page, 'Spades')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(suits(page)).toHaveCount(0);
  await expect(inHand(page, 'H8')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(button(page, 'Diamonds')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toContainText('Match diamonds');
  await expect(inHand(page, 'C9')).toBeFocused();
});

test('drawing by keyboard ends on the stock, so a key too many plays nothing', async ({ page }) => {
  await seed(page, position({ hands: ['D3 D4', 'S2 S5 S6'], top: 'S9', stock: 'C1 S7', rest: 'stock' }));
  await open(page);
  await button(page, 'Draw a card').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Draw a card')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stock(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toContainText('You have a card to play');
  await expect(hand(page)).toHaveAccessibleName('Your hand, 4 cards');
});

test('cards travel from the hand and the bots to the pile, and from the stock to the hand', async ({ page }) => {
  await page.addInitScript(() => {
    const flights: string[] = ((window as any).flights = []);
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const id = (this as HTMLElement).dataset.card;
      const from = (args[0] as Keyframe[])[0]!.transform;
      if (id) flights.push(`${id} to ${(this.parentElement as HTMLElement).dataset.pile} ${from}`);
      return animate.apply(this, args);
    };
  });
  await seed(page, position({ hands: ['S5 D3', 'S7 S6 D2'], top: 'S4', stock: 'H3 S9' }));
  await open(page);
  const flights = () => page.evaluate(() => (window as any).flights as string[]);
  expect(await flights()).toEqual([]);
  await inHand(page, 'S5').click();
  await expect.poll(async () => (await flights()).join()).toMatch(/S5 to top-1 translate\(-?[\d.]+px, [\d.]+px\)/);
  await expect(button(page, 'Draw a card')).toBeVisible();
  expect((await flights()).join()).toMatch(/S7 to top-1 translate\(-?[\d.]+px, -[\d.]+px\)/);
  await button(page, 'Draw a card').click();
  expect((await flights()).join()).toMatch(/H3 to seat-0 translate\(-?[\d.]+px, -[\d.]+px\)/);
});

test('with reduced motion nothing moves in a turn or at the end', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const moved: string[] = ((window as any).moved = []);
    const look = () => {
      for (const { effect } of document.getAnimations()) {
        const { duration, delay } = effect!.getComputedTiming();
        if (Number(duration) > 0 || Number(delay) > 0) moved.push((effect as KeyframeEffect).target!.outerHTML.slice(0, 60));
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await seed(page, position({ hands: ['S5 S9', 'S7 S6 D2'], top: 'S4', rest: 'stock' }));
  await open(page);
  await inHand(page, 'S5').click();
  await myTurn(page);
  await inHand(page, 'S9').click();
  await expect(heading(page, 'You found the treasure!')).toBeVisible();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => (window as any).moved)).toEqual([]);
});

test('thirty cards fit without scrolling, and each can be read and tapped', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, longHand());
  await open(page);
  const cards = await page.locator('.hand .place > button').evaluateAll((all) =>
    all.map((el) => {
      const { left, top, width, bottom } = el.getBoundingClientRect();
      // How far down the card can be tapped before another one covers it.
      let reach = 0;
      while (reach < 200 && el.contains(document.elementFromPoint(left + width / 2, top + reach + 1))) reach++;
      return { left, right: left + width, bottom, width, reach };
    }),
  );
  expect(cards).toHaveLength(30);
  for (const { left, right, bottom, width, reach } of cards) {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(width).toBeGreaterThanOrEqual(44);
    expect(reach).toBeGreaterThanOrEqual(40);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // A card in the middle of it all answers a tap on its strip.
  await inHand(page, 'S7').click({ position: { x: 20, y: 8 } });
  await expect(pile(page)).toHaveAccessibleName('Pile, 7 of spades on top');
});

test('the table fits the screen, and nothing moves when the page comes to life', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((key) => localStorage.setItem(key, '3'), BOTS);
  await page.addInitScript(() => {
    (window as any).shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) (window as any).shift += (entry as any).value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  // Hold the scripts back so the page is painted before they run.
  await page.route('**/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await page.goto('/crazy-eights', { waitUntil: 'commit' });
  const board = page.locator('.board');
  await board.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const early = await board.boundingBox();
  await expect(page.locator('.hand [data-card]')).toHaveCount(5);
  await settled(page);
  expect(await board.boundingBox()).toEqual(early);
  expect(early!.y + early!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await page.evaluate(() => (window as any).shift)).toBeLessThan(0.01);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test.describe('accessibility', () => {
  const SCREENS: Record<string, (page: Page) => Promise<unknown>> = {
    'the person’s turn': (page) => open(page, DEAL),
    'an eight that waits for a suit': async (page) => {
      await seed(page, longHand());
      await open(page);
      await inHand(page, 'H8').click();
    },
    'a bot’s turn': async (page) => {
      await slowBot(page);
      await seed(page, table());
      await open(page);
      await inHand(page, 'H8').click();
      await button(page, 'Clubs').click();
    },
    'a forced draw': async (page) => {
      await seed(page, stuck());
      await open(page);
    },
    'the settings': async (page) => {
      await open(page, DEAL);
      await button(page, 'Settings').click();
    },
    'a lost game': async (page) => {
      await seed(page, position({ hands: ['D3 C4', 'D5'], top: 'D9' }));
      await open(page);
      await inHand(page, 'D3').click();
      await heading(page, 'Pearl got there first.').waitFor();
    },
  };
  for (const [name, visit] of Object.entries(SCREENS)) {
    test(`${name} has no problems`, async ({ page }) => {
      await visit(page);
      await settled(page);
      const { violations, passes } = await new AxeBuilder({ page }).analyze();
      expect(passes.length).toBeGreaterThan(0);
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
});

test.describe('the Golden Chest card back', () => {
  const shown = (page: Page) => page.locator('#card-back-shown');
  const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
  const choice = (page: Page) => settings(page).getByRole('group', { name: 'Card back' });
  const unlock = (page: Page) =>
    page.addInitScript(() => localStorage.setItem('gt:setting:golden-chest', 'true'));
  /** The stock and a bot's small fan, as they look. */
  const backs = async (page: Page) => {
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    return [await stock(page).screenshot(), await seats(page).nth(1).locator('.fan').screenshot()];
  };

  test('is not shown or spoken of until the gift is unlocked', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gt:setting:card-back', '"golden"'));
    await open(page, DEAL);
    await expect(shown(page)).toHaveAttribute('href', '#card-back-plain');
    await button(page, 'Settings').click();
    await expect(settings(page)).toBeVisible();
    await expect(choice(page)).toHaveCount(0);
    expect(await settings(page).innerText()).not.toMatch(/card back|golden|gift/i);
  });

  test('is on the stock and the small cards once unlocked', async ({ page }) => {
    await open(page, DEAL);
    const plain = await backs(page);
    await unlock(page);
    await open(page, DEAL);
    await expect(shown(page)).toHaveAttribute('href', '#card-back-golden');
    const golden = await backs(page);
    golden.forEach((look, i) => expect(look.equals(plain[i]!)).toBe(false));
  });

  test('can be put away at once, with the game unchanged', async ({ page }) => {
    await unlock(page);
    await seed(page, table());
    await open(page);
    await inHand(page, 'S5').click();
    await myTurn(page);
    await settled(page);
    const game = () =>
      page.evaluate((key) => [localStorage.getItem(key), document.querySelector('.crazy-eights .board')!.innerHTML], SAVE);
    const before = await game();
    await button(page, 'Settings').click();
    await expect(choice(page).getByRole('radio', { name: /^Golden Chest Your thank-you gift/ })).toBeChecked();
    // It comes last.
    await expect(settings(page).getByRole('group').last()).toHaveAccessibleName('Card back');
    await choice(page).getByRole('radio', { name: /^Classic The blue pattern/ }).check();
    await expect(shown(page)).toHaveAttribute('href', '#card-back-plain');
    expect(await game()).toEqual(before);
  });
});

test('Rules jumps to the rules', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Rules' }).click();
  await expect(heading(page, 'How to play')).toBeInViewport();
});

test('nothing is requested from another address, the worker included', async ({ page, baseURL }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  await open(page, DEAL);
  await inHand(page, 'C10').click();
  await myTurn(page);
  expect(requested.some((url) => url.includes('bot.worker'))).toBe(true);
  expect(
    requested.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(baseURL!).origin),
  ).toEqual([]);
});
