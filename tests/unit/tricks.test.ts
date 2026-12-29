import { describe, expect, it } from 'vitest';
import { fullDeck, type DeckCard, type Suit } from '../../src/games/cards';
import { dealHands, dealHidden, idOf, indexOf, shownVoids, trickWinner } from '../../src/games/tricks';
import { createRandom, shuffle } from '../../src/lib/random';

const card = (id: string): DeckCard => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) });
const plays = (first: number, text: string) =>
  text.split(' ').map((id, i) => ({ seat: (first + i) % 4, card: card(id) }));
const suitOf = (index: number) => Math.floor(index / 13);

describe('tricks', () => {
  it('goes to the highest card of the suit led, or the highest trump', () => {
    expect(trickWinner(plays(2, 'D13 D1 D2 C1'))).toBe(3);
    expect(trickWinner(plays(2, 'D13 D1 S2 S3'), 'S')).toBe(1);
    expect(trickWinner(plays(2, 'S13 D1 S1 S3'), 'S')).toBe(0);
    expect(trickWinner(plays(2, 'S13 D1 S1 S3'))).toBe(0);
  });

  it('numbers the cards both ways', () => {
    for (const c of fullDeck()) expect(idOf(indexOf(c))).toBe(c.id);
    expect(new Set(fullDeck().map(indexOf)).size).toBe(52);
  });

  it('learns from a missed suit, and from leading the guarded suit too soon', () => {
    // Bits: spades 1, hearts 2, diamonds 4, clubs 8.
    expect(shownVoids([plays(1, 'D5 D6 C2 D7')], 'S')).toEqual([0, 0, 0, 4]);
    expect(shownVoids([plays(0, 'S5 S6 S2 S7')], 'S')).toEqual([14, 0, 0, 0]);
    expect(shownVoids([plays(1, 'D5 D6 S2 D7'), plays(0, 'S5 S6 S7 S8')], 'S')).toEqual([0, 0, 0, 4]);
    expect(shownVoids([[]], 'S')).toEqual([0, 0, 0, 0]);
  });
});

describe('dealHidden', () => {
  it('always finds a deal that fits what the seats have shown', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const random = createRandom(seed);
      const hands = dealHands(seed, 0).map((h) =>
        shuffle(h, random).slice(0, 1 + Math.floor(random() * 13)).map(indexOf),
      );
      // Every suit a seat really lacks is known, which is the tightest case there is.
      const voids = hands.map((h) => [0, 1, 2, 3].reduce((v, s) => v | (h.some((c) => suitOf(c) === s) ? 0 : 1 << s), 0));
      const room = hands.map((h, seat) => (seat ? h.length : 0));
      const cards = hands.slice(1).flat();
      const dealt = dealHidden(cards, room, voids, random);
      expect(dealt.map((h) => h.length)).toEqual(room);
      expect(dealt.flat().sort()).toEqual([...cards].sort());
      dealt.forEach((h, seat) => h.forEach((c) => expect(voids[seat]! & (1 << suitOf(c))).toBe(0)));
    }
  });
});
