import { describe, expect, it } from 'vitest';
import { COFFEE_SETUP, coffeeReady, paymentLink, type CoffeeSetup } from '../../src/lib/site';

// The names of the files in public/, as paths on the site.
const PUBLIC = Object.keys(import.meta.glob('../../public/**')).map((file) => file.replace('../../public', ''));

const LINK = 'https://buy.stripe.com/TestOnly123';

describe('a payment link', () => {
  it('accepts a payment link from Stripe, with or without spaces round it', () => {
    expect(paymentLink(LINK)).toBe(LINK);
    expect(paymentLink(`  ${LINK}\n`)).toBe(LINK);
  });

  it.each([
    ['nothing', ''],
    ['only spaces', '   '],
    ['not an address', 'TestOnly123'],
    ['no https://', 'buy.stripe.com/TestOnly123'],
    ['http', 'http://buy.stripe.com/TestOnly123'],
    ['a script', 'javascript:alert(1)'],
    ['another site', 'https://example.com/TestOnly123'],
    ['the Stripe dashboard', 'https://dashboard.stripe.com/TestOnly123'],
    ['a look-alike site', 'https://buy.stripe.com.example.com/TestOnly123'],
    ['another look-alike', 'https://buystripe.com/TestOnly123'],
    ['the site in front of an @', 'https://buy.stripe.com@example.com/TestOnly123'],
    ['a user name', 'https://someone@buy.stripe.com/TestOnly123'],
    ['a port', 'https://buy.stripe.com:8080/TestOnly123'],
    ['a query', 'https://buy.stripe.com/TestOnly123?client_reference_id=1'],
    ['a fragment', 'https://buy.stripe.com/TestOnly123#x'],
    ['no path', 'https://buy.stripe.com'],
    ['only a slash', 'https://buy.stripe.com/'],
    ['a slash at the end', 'https://buy.stripe.com/TestOnly123/'],
    ['more than one path part', 'https://buy.stripe.com/TestOnly123/more'],
    ['a gap still to fill in', 'https://buy.stripe.com/<your-link>'],
    ['a test link in a normal build', 'https://buy.stripe.com/test_TestOnly123'],
  ])('refuses %s', (_, address) => {
    expect(paymentLink(address)).toBeNull();
  });
});

const READY: CoffeeSetup = {
  name: 'Test Person',
  photo: '/favicon.svg',
  story: ['Test story, not real.'],
  links: {
    espresso: 'https://buy.stripe.com/TestEspresso',
    cappuccino: 'https://buy.stripe.com/TestCappuccino',
    cake: 'https://buy.stripe.com/TestCake',
    other: 'https://buy.stripe.com/TestOther',
  },
};

describe('the coffee setup', () => {
  it('is ready when every part is filled in', () => {
    expect(coffeeReady(READY)).toEqual(READY);
  });

  it.each<[string, Partial<CoffeeSetup>]>([
    ['no name', { name: '' }],
    ['a name of spaces', { name: '  ' }],
    ['no photo', { photo: '' }],
    ['a photo on another site', { photo: 'https://example.com/me.jpg' }],
    ['a photo on another site without https:', { photo: '//example.com/me.jpg' }],
    ['a photo behind a backslash', { photo: '/\\example.com/me.jpg' }],
    ['a photo path without the slash', { photo: 'me.jpg' }],
    ['no story', { story: [] }],
    ['an empty story', { story: ['', '  '] }],
    ...(['espresso', 'cappuccino', 'cake', 'other'] as const).flatMap(
      (name): [string, Partial<CoffeeSetup>][] => [
        [`no ${name} link`, { links: { ...READY.links, [name]: '' } }],
        [`a bad ${name} link`, { links: { ...READY.links, [name]: 'https://example.com/x' } }],
      ],
    ),
    ['two equal links', { links: { ...READY.links, cake: READY.links.espresso } }],
    ['two links equal but for spaces', { links: { ...READY.links, other: ` ${READY.links.cake} ` } }],
  ])('is not ready with %s', (_, change) => {
    expect(coffeeReady({ ...READY, ...change })).toBeNull();
  });

  it('is committed either wholly empty or ready', () => {
    const { name, photo, story, links } = COFFEE_SETUP;
    const filled = [name, photo, ...story, ...Object.values(links)].some((part) => part !== '');
    if (filled) expect(coffeeReady(COFFEE_SETUP)).not.toBeNull();
  });

  it('names a photo that is in public/', () => {
    // Or the list is empty and the check below would mean nothing.
    expect(PUBLIC).toContain('/favicon.svg');
    if (COFFEE_SETUP.photo !== '') expect(PUBLIC).toContain(COFFEE_SETUP.photo.trim());
  });
});
