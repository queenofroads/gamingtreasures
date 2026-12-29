/**
 * Moves cards, or pieces, on screen from where they were to where the page has just drawn them.
 * Only looks change: the game never waits for a card to land.
 *
 * Each one is an element with its own data-card, the same for as long as it is the same card, and
 * data-up when it can lie face down. The board must be positioned. Dealt cards come from the
 * element with data-stock, or from the middle of the board's top edge when there is none.
 */
import type { Offset } from './drag';

interface Seen extends Offset {
  up: boolean;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const EASE = 'cubic-bezier(.2, .8, .3, 1)';

export function createFlight() {
  let seen = new Map<string, Seen>();
  let stock: Offset | null = null;

  /** Where an element rests on the board. */
  function placeOf(el: HTMLElement, board: HTMLElement): Offset {
    const at: Offset = { x: 0, y: 0 };
    for (let part: HTMLElement | null = el; part && part !== board; part = part.offsetParent as HTMLElement | null) {
      at.x += part.offsetLeft;
      at.y += part.offsetTop;
    }
    return at;
  }

  /** Notes where every card rests, whatever flight it may be on. */
  function look(board: HTMLElement) {
    const now = new Map<string, Seen>();
    const places = [...board.querySelectorAll<HTMLElement>('[data-card]')];
    for (const place of places) {
      now.set(place.dataset.card!, { ...placeOf(place, board), up: place.dataset.up === 'true' });
    }
    const pack = board.querySelector<HTMLElement>('[data-stock]');
    stock = pack && placeOf(pack, board);
    return { now, places };
  }

  return {
    /** Takes note without moving anything, as after a resize. */
    note(board: HTMLElement) {
      seen = look(board).now;
    },

    /**
     * `fromStock` are the cards that were in the stock a moment ago. `held` are cards let
     * go by hand, which start from where they were dropped.
     */
    fly(
      board: HTMLElement,
      options: { deal?: boolean; fromStock?: Set<string>; held?: { ids: string[]; offset: Offset } },
    ) {
      const before = seen;
      const { now, places } = look(board);
      seen = now;
      if (reducedMotion()) return;

      let drawn = 0;
      for (const place of places) {
        const id = place.dataset.card!;
        const to = now.get(id)!;
        const known = options.deal ? undefined : before.get(id);
        // A pile shows only its last few cards, so one can come into view without moving.
        if (!known && !options.deal && !options.fromStock?.has(id)) continue;
        const held = options.held?.ids.includes(id) ? options.held.offset : { x: 0, y: 0 };
        const from = known ?? stock ?? { x: (board.clientWidth - place.offsetWidth) / 2, y: 0 };
        const x = from.x + held.x - to.x;
        const y = from.y + held.y - to.y;

        // A dealt card waits its turn, row by row, as from a hand.
        const row = [...place.parentElement!.children].indexOf(place);
        const column = Number(place.parentElement!.dataset.pile?.split('-')[1] ?? 0);
        const delay = options.deal ? (row * 5 + column) * 18 : known ? 0 : drawn++ * 45;

        if (Math.abs(x) > 1 || Math.abs(y) > 1) {
          const flight = place.animate(
            [
              { transform: `translate(${x}px, ${y}px)`, zIndex: 20 },
              { transform: 'none', zIndex: 20 },
            ],
            { duration: held.x || held.y ? 160 : 230, delay, easing: EASE, fill: 'backwards' },
          );
          // A card leaving the stock must not catch the next tap meant for the stock.
          if (!known && !options.deal) {
            place.style.pointerEvents = 'none';
            flight.finished.catch(() => {}).finally(() => (place.style.pointerEvents = ''));
          }
        }
        if (to.up && known?.up === false) {
          place.firstElementChild!.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], {
            duration: 200,
            easing: 'ease-out',
          });
        }
      }
    },

    /** Cards let go over nothing glide home. */
    goHome(places: HTMLElement[], offset: Offset) {
      if (reducedMotion()) return;
      for (const place of places) {
        place.animate(
          [
            { transform: `translate(${offset.x}px, ${offset.y}px)`, zIndex: 20 },
            { transform: 'none', zIndex: 20 },
          ],
          { duration: 220, easing: EASE },
        );
      }
    },
  };
}
