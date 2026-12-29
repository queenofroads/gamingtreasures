/** Follows one finger or the mouse from a press on a card to its release. No game rules here. */

/** Pixels a press may wander and still be a tap. */
const THRESHOLD = 6;

export interface Offset {
  x: number;
  y: number;
}

interface Piles {
  open: HTMLElement[];
  shut: HTMLElement[];
}

interface Handlers {
  /** The press became a drag. Returns the piles that would take the cards, and those that would not. */
  onLift: () => Piles;
  /**
   * Always called once. `lifted` is false for a press that never became a drag, and
   * `held` is true when the drag was called off with the finger or button still down.
   */
  onEnd: (result: {
    lifted: boolean;
    held: boolean;
    pile: HTMLElement | null;
    offset: Offset;
  }) => void;
}

export interface Drag {
  readonly lifted: boolean;
  cancel: () => void;
}

type Zone = { left: number; right: number; top: number; bottom: number };

const overlapAcross = (card: DOMRect, zone: Zone) =>
  Math.min(card.right, zone.right) - Math.max(card.left, zone.left);

/** How much of the card lies inside the zone, in square pixels. */
function covered(card: DOMRect, zone: Zone): number {
  const width = overlapAcross(card, zone);
  const height = Math.min(card.bottom, zone.bottom) - Math.max(card.top, zone.top);
  return Math.max(0, width) * Math.max(0, height);
}

/**
 * The legal pile that the card covers most, so a sloppy drop still counts. Null when it
 * covers its old place at least as much: home gets no slack sideways, so a drop just
 * short of halfway already reaches the next pile. Null too when the card lies mostly on a
 * pile that will not take it, as that is where it was aimed.
 */
function nearest(card: DOMRect, { open, shut }: Piles, home: Zone): HTMLElement | null {
  const slack = card.width * 0.2;
  let best: HTMLElement | null = null;
  let most = covered(card, { ...home, top: home.top - slack, bottom: home.bottom + slack });
  for (const pile of open) {
    const r = pile.getBoundingClientRect();
    const area = covered(card, {
      left: r.left - slack,
      right: r.right + slack,
      top: r.top - slack,
      bottom: r.bottom + slack,
    });
    if (area > most) {
      most = area;
      best = pile;
    }
  }
  if (!best) return null;
  const onBest = covered(card, best.getBoundingClientRect());
  const refused = shut.some((pile) => {
    const r = pile.getBoundingClientRect();
    // The rows sit close together, so a drop on one can also reach into the other.
    return overlapAcross(card, r) > card.width / 2 && covered(card, r) > onBest;
  });
  return refused ? null : best;
}

/** `source` is the pile the cards are lifted from. */
export function beginDrag(
  down: PointerEvent,
  cards: HTMLElement[],
  source: HTMLElement,
  handlers: Handlers,
): Drag {
  const offset: Offset = { x: 0, y: 0 };
  let lifted = false;
  let done = false;
  let piles: Piles = { open: [], shut: [] };
  /** Where the first card lay in its pile, from the pile's left edge. */
  let homeLeft = 0;
  let over: HTMLElement | null = null;

  const setOver = (pile: HTMLElement | null) => {
    if (pile === over) return;
    if (over) delete over.dataset.over;
    if (pile) pile.dataset.over = '';
    over = pile;
  };

  const home = (): Zone => {
    const pile = source.getBoundingClientRect();
    const left = pile.left + homeLeft;
    return { left, right: left + cards[0]!.offsetWidth, top: pile.top, bottom: pile.bottom };
  };

  /** The page must not slide away under a card that follows the pointer. */
  const blockWheel = (event: WheelEvent) => event.preventDefault();

  const move = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    // The release can go missing, as when a menu opens over the page.
    if (event.pointerType === 'mouse' && event.buttons === 0) return finish(false);
    offset.x = event.clientX - down.clientX;
    offset.y = event.clientY - down.clientY;
    if (!lifted) {
      if (Math.hypot(offset.x, offset.y) < THRESHOLD) return;
      lifted = true;
      piles = handlers.onLift();
      try {
        cards[0]!.setPointerCapture(down.pointerId);
      } catch {
        // The pointer has just gone; its cancel event ends the drag.
      }
      for (const card of cards) {
        for (const flight of card.getAnimations()) flight.cancel();
        card.dataset.dragging = '';
      }
      homeLeft = cards[0]!.offsetLeft;
      window.addEventListener('wheel', blockWheel, { passive: false });
    }
    for (const card of cards) card.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    setOver(nearest(cards[0]!.getBoundingClientRect(), piles, home()));
  };

  const finish = (drop: boolean, held = false) => {
    if (done) return;
    done = true;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', stop);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('wheel', blockWheel);
    const pile = drop ? over : null;
    setOver(null);
    for (const card of cards) {
      delete card.dataset.dragging;
      card.style.transform = '';
    }
    handlers.onEnd({ lifted, held, pile, offset });
  };
  const up = (event: PointerEvent) => event.pointerId === down.pointerId && finish(true);
  const stop = (event: PointerEvent) => event.pointerId === down.pointerId && finish(false);
  const cancel = () => finish(false, true);

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', stop);
  window.addEventListener('blur', cancel);

  return {
    get lifted() {
      return lifted;
    },
    cancel,
  };
}
