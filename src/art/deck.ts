import { cardBack, goldenBack, playCard, smallCard, type Suit } from './shapes';

/**
 * Every card drawn once, 100 by 140 around 0,0, for a table to point at by id. Made at
 * build time, so the drawings never ship as script: card-H12, card-H12-small, card-back.
 *
 * card-back is a switch that shows card-back-plain or card-back-golden: see table/cardBack.tsx.
 */

const SUITS: Record<string, Suit> = { S: 'spade', H: 'heart', D: 'diamond', C: 'club' };
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const drawing = (id: string, inner: string) => `<g id="${id}">${inner}</g>`;

export const DECK =
  Object.entries(SUITS)
    .flatMap(([letter, suit]) =>
      RANKS.map(
        (rank, i) =>
          drawing(`card-${letter}${i + 1}`, playCard(rank, suit)) +
          drawing(`card-${letter}${i + 1}-small`, smallCard(rank, suit)),
      ),
    )
    .join('') +
  drawing('card-back-plain', cardBack({ x: 0, y: 0 })) +
  drawing('card-back-golden', goldenBack({ x: 0, y: 0 })) +
  drawing('card-back', '<use id="card-back-shown" href="#card-back-plain"/>');
