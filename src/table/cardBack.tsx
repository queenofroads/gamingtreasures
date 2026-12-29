/**
 * The back of the cards. The Golden Chest is a thank-you gift, which the Thanks page unlocks.
 * Until then nothing on a table shows or speaks of it.
 */
import { useLayoutEffect } from 'preact/hooks';
import { getSetting } from '../lib/storage';
import Choice, { readChoice, useChoice } from './Choice';

const BACK = ['card-back', ['golden', 'plain'], 'golden'] as const;

const unlocked = () => getSetting<unknown>('golden-chest', false) === true;

/** Points #card-back-shown at the right drawing. Does nothing if the page has no pack. */
export function showCardBack(): void {
  const back = unlocked() ? readChoice(...BACK) : 'plain';
  document.getElementById('card-back-shown')?.setAttribute('href', `#card-back-${back}`);
}

/** The setting for it: nothing at all while the gift is locked. */
export default function CardBackChoice() {
  return unlocked() ? <Backs /> : null;
}

function Backs() {
  const [back, setBack] = useChoice(...BACK);
  // The gift may have been unlocked in another window since the cards were drawn.
  useLayoutEffect(showCardBack, []);
  return (
    <Choice
      legend="Card back"
      options={[
        { value: 'golden', label: 'Golden Chest', note: 'Your thank-you gift' },
        { value: 'plain', label: 'Classic', note: 'The blue pattern' },
      ]}
      value={back}
      onChange={(next) => {
        setBack(next);
        showCardBack();
      }}
    />
  );
}
