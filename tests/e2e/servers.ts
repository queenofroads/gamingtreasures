/**
 * The browser tests look at two copies of the site, one without a coffee setup and one with a
 * made-up one, and at the test-only site in tests/harness.
 */
// Set E2E_PORT if something else is already on the usual ports.
declare const process: { env: Record<string, string | undefined> };
const PORT = Number(process.env.E2E_PORT ?? 4387);
export const PLAIN = `http://localhost:${PORT}`;
export const WITH_COFFEE = `http://localhost:${PORT + 1}`;
export const HARNESS = `http://localhost:${PORT + 2}`;
/** Obviously not real: test links, which a normal build refuses, and our own icon as the photo. */
export const FAKE_COFFEE_SETUP = {
  name: 'Test Person',
  photo: '/favicon.svg',
  story: ['Test story, not real.', 'A second test paragraph, also not real.'],
  links: {
    espresso: 'https://buy.stripe.com/test_NotRealEspresso',
    cappuccino: 'https://buy.stripe.com/test_NotRealCappuccino',
    cake: 'https://buy.stripe.com/test_NotRealCake',
    other: 'https://buy.stripe.com/test_NotRealOther',
  },
};
