import type { Page } from '@playwright/test';
import { fullDeck, type DeckCard, type Suit } from '../../src/games/cards';
import type { CrazyEightsState } from '../../src/games/crazy-eights/engine';

export const SAVE = 'gt:game:crazy-eights';

const cards = (ids: string): DeckCard[] =>
  ids.split(' ').filter(Boolean).map((id) => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)) }));

interface Position {
  /** By seat, as in ['S9 H8', 'D2']. */
  hands: string[];
  top: string;
  /** Drawn from the left. Every card not named lies in the pile, or in the stock with `rest`. */
  stock?: string;
  rest?: 'stock' | 'pile';
  suit?: Suit;
  turn?: number;
  reshuffles?: number;
}

export function position({ hands, top, stock = '', rest = 'pile', suit, turn = 0, reshuffles = 1 }: Position): CrazyEightsState {
  const held = hands.map(cards);
  const [first] = cards(top);
  const next = cards(stock).reverse();
  const named = new Set([...held.flat(), first!, ...next].map((c) => c.id));
  const others = fullDeck().filter((c) => !named.has(c.id));
  return {
    hands: held,
    stock: rest === 'stock' ? [...others, ...next] : next,
    discard: rest === 'pile' ? [...others, first!] : [first!],
    suit: suit ?? first!.suit,
    turn,
    passes: 0,
    seed: 1,
    reshuffles,
  };
}

/** Stored before the first visit only, so a reload meets whatever the game left. */
export const seed = (page: Page, data: CrazyEightsState) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, value!);
    },
    [SAVE, JSON.stringify({ version: 1, savedAt: Date.now(), data })],
  );

/** Thirty cards, more than a game is likely to reach. */
export const longHand = () =>
  position({
    hands: [
      'S1 S2 S3 S4 S5 S6 S7 S9 S10 S11 H1 H2 H3 H4 H5 H6 H7 H9 H10 C2 C3 C4 C5 C9 C10 D3 D12 D13 H8 S8',
      'D1 D2',
      'D4 C6 C7',
      'D5 D6 D7 C11 C12',
    ],
    top: 'S13',
    rest: 'stock',
  });
