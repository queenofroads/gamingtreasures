/**
 * Fill in every part. While any is empty, nothing about coffee appears anywhere on the site.
 * On Stripe, set each payment link to send visitors on to your site's address followed by /thanks
 */
export const COFFEE_SETUP: CoffeeSetup = {
  // Your first name, as visitors will see it.
  name: '',
  // Your photo: put the file in the public folder and write its name after a slash, like /me.jpg
  photo: '',
  // Why you made the site, in your own words. Each paragraph goes between its own quotes.
  story: [],
  // Four Stripe payment links, all different, each starting with https://buy.stripe.com/
  links: {
    // The link for 3 euros.
    espresso: '',
    // The link for 5 euros.
    cappuccino: '',
    // The link for 10 euros.
    cake: '',
    // The link where the visitor chooses the amount.
    other: '',
  },
};

export interface CoffeeSetup {
  name: string;
  photo: string;
  story: string[];
  links: Record<'espresso' | 'cappuccino' | 'cake' | 'other', string>;
}

// Only the browser tests build with --mode coffee-test.
const testing = import.meta.env.MODE === 'coffee-test';

/** The address to link to, or null unless it is a Stripe payment link. */
export function paymentLink(address: string): string | null {
  const link = address.trim();
  const found = /^https:\/\/buy\.stripe\.com\/(test_)?[A-Za-z0-9]+$/.exec(link);
  // A test link takes no money, so it is only for the tests.
  return found && (testing || !found[1]) ? link : null;
}

/** The setup, or null unless every part of it is filled in and good. */
export function coffeeReady(setup: CoffeeSetup): CoffeeSetup | null {
  const name = setup.name.trim();
  const photo = setup.photo.trim();
  const story = setup.story.map((paragraph) => paragraph.trim()).filter(Boolean);
  const espresso = paymentLink(setup.links.espresso);
  const cappuccino = paymentLink(setup.links.cappuccino);
  const cake = paymentLink(setup.links.cake);
  const other = paymentLink(setup.links.other);
  // A file of our own: a second slash or a backslash at the start would lead to another site.
  if (!name || !/^\/(?![/\\])[^\\]+$/.test(photo) || story.length === 0) return null;
  if (!espresso || !cappuccino || !cake || !other) return null;
  if (new Set([espresso, cappuccino, cake, other]).size < 4) return null;
  return { name, photo, story, links: { espresso, cappuccino, cake, other } };
}

// The browser tests bring their own made-up setup, which a normal build never reads.
const setup: CoffeeSetup | null = testing
  ? JSON.parse(import.meta.env.TEST_COFFEE_SETUP || 'null')
  : COFFEE_SETUP;

/** What the coffee popup shows, or null to leave coffee out. */
export const COFFEE = setup && coffeeReady(setup);
