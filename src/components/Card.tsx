import type { DeckCard } from '../games/cards';
import './card.css';

const SUIT_NAMES = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RANK_NAMES: Record<number, string> = { 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' };

export const cardName = ({ rank, suit }: DeckCard) =>
  `${RANK_NAMES[rank] ?? rank} of ${SUIT_NAMES[suit]}`;

interface Props {
  /** Face up unless `up` is false. */
  card: DeckCard & { up?: boolean };
  /** Told to screen readers. The table draws the frame, as one may go round several cards. */
  selected?: boolean;
  /** Makes the card a button. Without it the card is only a picture. */
  onActivate?: () => void;
  /** What a screen reader says. The card's name when left out. */
  label?: string;
}

/** The page must include `<TableArt cards />`, which holds the drawings. */
export default function Card({ card, selected = false, onActivate, label }: Props) {
  const drawing = card.up !== false ? (
    <>
      <use class="card-full" href={`#card-${card.id}`} />
      <use class="card-small" href={`#card-${card.id}-small`} />
    </>
  ) : (
    <use href="#card-back" />
  );
  const picture = (
    <svg viewBox="-50 -70 100 140" aria-hidden="true" focusable="false">
      {drawing}
    </svg>
  );

  if (!onActivate) {
    return (
      <div class="card" aria-hidden="true">
        {picture}
      </div>
    );
  }
  return (
    <button
      type="button"
      class="card"
      aria-label={label ?? cardName(card)}
      aria-pressed={selected}
      onClick={(event) => {
        event.stopPropagation();
        onActivate();
      }}
    >
      {picture}
    </button>
  );
}
