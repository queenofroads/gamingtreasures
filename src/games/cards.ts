import { shuffle } from '../lib/random';

export type Suit = 'S' | 'H' | 'D' | 'C';

/** A card in a game where hands, not face-up flags, decide who sees it. Ace is 1, king is 13. */
export interface DeckCard {
  id: string;
  suit: Suit;
  rank: number;
}

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];

export function fullDeck(): DeckCard[] {
  return SUITS.flatMap((suit) =>
    Array.from({ length: 13 }, (_, i) => ({ id: `${suit}${i + 1}`, suit, rank: i + 1 })),
  );
}

export function shuffledDeck(random: () => number): DeckCard[] {
  return shuffle(fullDeck(), random);
}
