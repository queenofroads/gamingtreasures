import type { TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import Card, { cardName } from '../../components/Card';
import { beginDrag, type Drag, type Offset } from '../../table/drag';
import { createFlight, reducedMotion } from '../../table/flight';
import End from '../../table/End';
import Frame from '../../table/Frame';
import { useGame, type Change } from '../../table/useGame';
import type { DeckCard } from '../cards';
import {
  canAutoFinish,
  CELLS,
  COLUMNS,
  FOUNDATIONS,
  foundationMove,
  freecell,
  hasLegalMove,
  isFreeCellState,
  maxRun,
  type FreeCellState,
  type Move,
  type Pile,
} from './engine';
import './table.css';

/** Two taps on one card within this many milliseconds send it away. */
const DOUBLE_TAP = 400;
const FINISH_STEP = 75;
/** How long a refusal stays under the board. */
const WORDS_STAY = 4000;
const NOT_IN_ORDER = 'Those cards are not in order.';
const NO_MOVES = 'No moves left. Undo or start again.';

type Selection = { from: Pile; count: number };

/** What is in the player's hands, beside the game itself. */
interface Hands {
  selection: Selection | null;
  finishing: boolean;
  /** Why the last try was refused. */
  words: string;
}

const pileId = (pile: Pile) => `${pile.kind}-${pile.index}`;
const samePile = (a: Pile, b: Pile) => pileId(a) === pileId(b);
const pileName = (pile: Pile) => `${pile.kind === 'tableau' ? 'column' : pile.kind} ${pile.index + 1}`;
const pileCards = (state: FreeCellState, pile: Pile): DeckCard[] => {
  if (pile.kind === 'foundation') return state.foundations[pile.index]!;
  if (pile.kind === 'tableau') return state.tableau[pile.index]!;
  const held = state.cells[pile.index];
  return held ? [held] : [];
};
const cardCount = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
const tooMany = (most: number) => `You can move ${cardCount(most)} at once now.`;

const isRed = (c: DeckCard) => c.suit === 'H' || c.suit === 'D';
/** True when each card may sit on the one before it in a column. */
const inOrder = (cards: DeckCard[]) =>
  cards.every((c, i) => i === 0 || (cards[i - 1]!.rank === c.rank + 1 && isRed(cards[i - 1]!) !== isRed(c)));
/** The longest run that can go anywhere at all. */
const longest = (state: FreeCellState) => Math.max(...state.tableau.map((_, i) => maxRun(state, i)));

/** Where the selected cards may go. */
function destinations(state: FreeCellState, { from, count }: Selection): Pile[] {
  return freecell
    .legalMoves(state)
    .flatMap((m) => (m.count === count && samePile(m.from, from) ? [m.to] : []));
}

/** The move putting the last card of a column into the first free cell. */
function cellMove(state: FreeCellState, from: Pile): Move | null {
  const index = state.cells.indexOf(null);
  return from.kind === 'tableau' && index >= 0
    ? { type: 'move', from, count: 1, to: { kind: 'cell', index } }
    : null;
}

function describe(before: FreeCellState, move: Move, after: FreeCellState): string {
  // "You won." says enough.
  if (freecell.result(after) === 'won') return '';
  const lead = pileCards(before, move.from).at(-move.count)!;
  return (
    `${cardName(lead)}${move.count > 1 ? ` and ${move.count - 1} more` : ''} moved to ${pileName(move.to)}.` +
    (hasLegalMove(after) ? '' : ` ${NO_MOVES}`)
  );
}

const NO_CARDS: DeckCard[] = [];
const empty = <T,>(length: number, value: T): T[] => Array.from({ length }, () => value);

export default function Table() {
  // As with the game, `live` is the truth between two drawings.
  const live = useRef<Hands>({ selection: null, finishing: false, words: '' });
  const [hands, setHands] = useState(live.current);

  const board = useRef<HTMLDivElement>(null);
  const [flight] = useState(createFlight);
  const drag = useRef<Drag | null>(null);
  const ignoreClick = useRef(false);
  const lastTap = useRef({ id: '', at: 0 });
  const timer = useRef(0);
  const wordsTimer = useRef(0);
  /** What the next drawing of the table should show moving. */
  const motion = useRef<{ deal?: boolean; still?: boolean; held?: { ids: string[]; offset: Offset } }>({});
  const drawnState = useRef<FreeCellState | null>(null);
  /** What to focus once the table is drawn, as a selector. */
  const focusNext = useRef<string | null>(null);

  const game = useGame<FreeCellState, Move>({
    slug: 'freecell',
    engine: freecell,
    isState: isFreeCellState,
    options: () => null,
    started: (s) => s.moves > 0,
    describe,
    cards: true,
    undoStop: () => true,
    onChange,
  });
  const { state, say } = game;

  function show(patch: Partial<Hands>) {
    live.current = { ...live.current, ...patch };
    setHands(live.current);
  }

  function onChange({ kind, after }: Change<FreeCellState>) {
    drag.current?.cancel();
    clearTimeout(wordsTimer.current);
    show({ selection: null, words: '' });
    if (kind === 'move') {
      if (freecell.result(after) === 'won') show({ finishing: false });
      return;
    }
    if (kind === 'undo') return;
    clearTimeout(timer.current);
    show({ finishing: false });
    focusNext.current = null;
    lastTap.current = { id: '', at: 0 };
    motion.current = kind === 'deal' ? { deal: true } : { still: true };
  }

  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => game.live() && flight.note(board.current!));
    resized.observe(board.current!);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      // Or picking the same card up again at once would send it away as a double tap.
      lastTap.current = { id: '', at: 0 };
      if (drag.current?.lifted) drag.current.cancel();
      else if (live.current.selection) show({ selection: null });
    };
    document.addEventListener('keydown', onKey);
    return () => {
      resized.disconnect();
      document.removeEventListener('keydown', onKey);
      drag.current?.cancel();
      clearTimeout(timer.current);
      clearTimeout(wordsTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!state || drawnState.current === state) return;
    const { deal, still, held } = motion.current;
    motion.current = {};
    if (still) flight.note(board.current!);
    else flight.fly(board.current!, { deal, held });
    drawnState.current = state;
    if (focusNext.current) {
      board.current!.querySelector<HTMLElement>(focusNext.current)?.focus({ preventScroll: true });
      focusNext.current = null;
    }
  }, [state]);

  /** No input reaches the game while cards are dragged, while it finishes, or after the win. */
  const locked = () => {
    const now = game.live();
    return !now || freecell.result(now) !== 'playing' || live.current.finishing || !!drag.current?.lifted;
  };

  /** Says why something cannot be done, and shows it for a little while. */
  function refuse(words: string) {
    clearTimeout(wordsTimer.current);
    show({ words });
    say(words);
    wordsTimer.current = window.setTimeout(() => show({ words: '' }), WORDS_STAY);
  }

  /** Makes a move and plans how it will look. False when the rules forbid it. */
  function play(move: Move, held?: Offset): boolean {
    const before = game.live()!;
    if (!game.play(move)) return false;
    const moved = pileCards(before, move.from).slice(-move.count);
    if (held) motion.current.held = { ids: moved.map((c) => c.id), offset: held };
    if (board.current!.contains(document.activeElement)) {
      focusNext.current = `[data-card="${moved[0]!.id}"] button`;
    }
    return true;
  }

  /** The button pressed goes away with the result, so the first cell takes the focus. */
  function playAgain() {
    game.deal();
    focusNext.current = '[data-pile="cell-0"] button';
  }

  function finish() {
    if (locked()) return;
    show({ finishing: true, selection: null });
    const step = () => {
      const state = game.live()!;
      const sources: Pile[] = [
        ...state.cells.map((_, index): Pile => ({ kind: 'cell', index })),
        ...state.tableau.map((_, index): Pile => ({ kind: 'tableau', index })),
      ];
      const next = sources
        .flatMap((from) => foundationMove(state, from) ?? [])
        .sort((a, b) => pileCards(state, a.from).at(-1)!.rank - pileCards(state, b.from).at(-1)!.rank)[0];
      // Nothing fits, which only an odd save can cause: hand the game back.
      if (!next || !play(next)) show({ finishing: false });
      else if (live.current.finishing) {
        if (reducedMotion()) step();
        else timer.current = window.setTimeout(step, FINISH_STEP);
      }
    };
    step();
  }

  /** False when the click only marks the end of a drag, or the table is not taking input. */
  function accepts(): boolean {
    if (ignoreClick.current) {
      ignoreClick.current = false;
      return false;
    }
    return !locked();
  }

  /** `count` is how many cards a tap picks up; 0 for a foundation or the bare table. */
  function tapPile(pile: Pile, count: number) {
    if (!accepts()) return;
    const state = game.live()!;
    const { selection } = live.current;
    const cards = pileCards(state, pile);
    const id = count ? cards.at(-count)!.id : '';
    const twice = id !== '' && lastTap.current.id === id && Date.now() - lastTap.current.at < DOUBLE_TAP;
    lastTap.current = { id: '', at: 0 };

    if (twice && count === 1) {
      const away = foundationMove(state, pile) ?? cellMove(state, pile);
      if (away && play(away)) return;
    }
    if (selection) {
      if (samePile(selection.from, pile) && selection.count === count) {
        show({ selection: null });
        say('Selection cleared.');
        return;
      }
      if (play({ type: 'move', ...selection, to: pile })) return;
      // An empty column takes a shorter run than a card does; the cards stay picked up.
      if (pile.kind === 'tableau' && !cards.length && selection.count > maxRun(state, pile.index)) {
        refuse(tooMany(maxRun(state, pile.index)));
        return;
      }
    }
    if (!count) {
      if (selection) show({ selection: null });
      return;
    }
    const run = cards.slice(-count);
    const no = !inOrder(run) ? NOT_IN_ORDER : count > longest(state) ? tooMany(longest(state)) : '';
    if (no) {
      show({ selection: null });
      refuse(no);
      return;
    }
    lastTap.current = { id, at: Date.now() };
    const next: Selection = { from: pile, count };
    clearTimeout(wordsTimer.current);
    show({ selection: next, words: '' });
    const places = destinations(state, next).map(pileName);
    say(
      `${cardName(run[0]!)}${count > 1 ? ` and ${count - 1} more` : ''} selected. ` +
        (places.length ? `Can move to ${places.join(', ')}.` : 'It has nowhere to go yet.'),
    );
  }

  function tapNowhere() {
    if (accepts() && live.current.selection) show({ selection: null });
  }

  function press(event: TargetedPointerEvent<HTMLElement>, pile: Pile, count: number) {
    // A second finger is left out until the first lets go.
    // On a Mac, Ctrl and a click open a menu.
    if (event.button !== 0 || event.ctrlKey || drag.current || locked()) return;
    const source = event.currentTarget.parentElement!;
    const places = [...source.children]
      .filter((el): el is HTMLElement => el instanceof HTMLElement && 'card' in el.dataset)
      .slice(-count);
    const selection: Selection = { from: pile, count };
    /** Empty columns that would take these cards if there were more free space. */
    let cramped = new Map<string, number>();

    drag.current = beginDrag(event, places, source, {
      onLift: () => {
        show({ selection, words: '' });
        const now = game.live()!;
        const legal = new Set(destinations(now, selection).map(pileId));
        cramped = new Map(
          now.tableau.flatMap((column, index) => {
            const most = maxRun(now, index);
            return !column.length && count > most ? [[`tableau-${index}`, most] as const] : [];
          }),
        );
        const piles = [...board.current!.querySelectorAll<HTMLElement>('[data-pile]')];
        const takes = (el: HTMLElement) => legal.has(el.dataset.pile!) || cramped.has(el.dataset.pile!);
        return {
          open: piles.filter(takes),
          shut: piles.filter((el) => !takes(el) && el !== source),
        };
      },
      onEnd: ({ lifted, held, pile: target, offset }) => {
        drag.current = null;
        if (!lifted) return;
        // The browser may send a click when the button comes up.
        ignoreClick.current = true;
        const forget = () => setTimeout(() => (ignoreClick.current = false));
        if (held) window.addEventListener('pointerup', forget, { once: true });
        else forget();
        const to =
          target &&
          destinations(game.live()!, selection).find((p) => pileId(p) === target.dataset.pile);
        if (to && play({ type: 'move', ...selection, to }, offset)) return;
        show({ selection: null });
        const most = target && cramped.get(target.dataset.pile!);
        if (most) refuse(tooMany(most));
        flight.goHome(places, offset);
      },
    });
  }

  const { selection, finishing, words } = hands;
  const targets = new Set(state && selection ? destinations(state, selection).map(pileId) : []);
  const won = game.result === 'won';
  const most = state ? longest(state) : 0;
  const stuck = !!state && !won && !finishing && !hasLegalMove(state);

  /** One card in its place on a pile. `count` is how many a tap on it picks up. */
  function placed(pile: Pile, card: DeckCard, count: number, position: string, top?: string) {
    const id = pileId(pile);
    const onFoundation = pile.kind === 'foundation';
    const last = card === pileCards(state!, pile).at(-1);
    const picked = !!selection && samePile(selection.from, pile) && count > 0 && count <= selection.count;
    const target = last && targets.has(id);
    const movable = count > 0 && count <= most && inOrder(pileCards(state!, pile).slice(-count));
    return (
      <div
        key={card.id}
        class="place"
        data-card={card.id}
        data-lead={(picked && count === selection.count) || undefined}
        style={{ top, '--run': count }}
        onPointerDown={movable ? (event) => press(event, pile, count) : undefined}
      >
        <Card
          card={card}
          selected={picked}
          label={`${cardName(card)}, ${position}${target ? ', can move here' : ''}`}
          onActivate={count || (onFoundation && last) ? () => tapPile(pile, count) : undefined}
        />
      </div>
    );
  }

  const onPile = (act: () => void) => (event: Event) => {
    event.stopPropagation();
    act();
  };

  function slot(name: string, mark: string, target: boolean) {
    return (
      <button type="button" class="slot" aria-label={`${name}, empty${target ? ', can move here' : ''}`}>
        <svg viewBox="-50 -70 100 140" aria-hidden="true">
          <use href={mark} />
        </svg>
      </button>
    );
  }

  /** A cell or a foundation, in the top row. */
  function top(pile: Pile, cards: DeckCard[]) {
    const id = pileId(pile);
    const target = targets.has(id);
    const cell = pile.kind === 'cell';
    const name = `${cell ? 'Cell' : 'Foundation'} ${pile.index + 1}`;
    const where = `${cell ? 'in' : 'on'} ${pileName(pile)}`;
    return (
      <div
        key={id}
        class="pile"
        role="group"
        aria-label={name}
        data-pile={id}
        data-target={target}
        // The fifth track of the grid is the space between the two groups.
        style={{ gridColumn: cell ? pile.index + 1 : pile.index + 6 }}
        onClick={onPile(() => tapPile(pile, 0))}
      >
        {!cards.length && slot(name, cell ? '#mark-cell' : '#mark-foundation', target)}
        {cards.slice(-2).map((card) => placed(pile, card, cell ? 1 : 0, where))}
      </div>
    );
  }

  function column(cards: DeckCard[], index: number) {
    const pile: Pile = { kind: 'tableau', index };
    const id = pileId(pile);
    const target = targets.has(id);
    const name = `Column ${index + 1}`;
    return (
      <div
        key={id}
        class="pile column"
        role="group"
        aria-label={cards.length ? `${name}, ${cardCount(cards.length)}` : name}
        data-pile={id}
        data-target={target}
        style={{ gridColumn: index < 4 ? index + 1 : index + 2, '--up': Math.max(cards.length, 1) }}
        onClick={onPile(() => tapPile(pile, 0))}
      >
        {!cards.length && slot(name, '#mark-column', target)}
        {cards.map((card, i) =>
          placed(
            pile,
            card,
            cards.length - i,
            `column ${index + 1}, card ${i + 1} of ${cards.length}`,
            `calc(var(--up-step) * ${i})`,
          ),
        )}
      </div>
    );
  }

  return (
    <Frame title="FreeCell" class="freecell" game={game} busy={finishing} dragging={() => !!drag.current?.lifted}>
      <div
        ref={board}
        class="board"
        onPointerDownCapture={() => (ignoreClick.current = false)}
        onClick={tapNowhere}
        // A held key would play on by itself.
        onKeyDown={(event) => event.repeat && (event.key === 'Enter' || event.key === ' ') && event.preventDefault()}
      >
        {empty(CELLS, 0).map((_, index) =>
          top({ kind: 'cell', index }, state?.cells[index] ? [state.cells[index]!] : NO_CARDS),
        )}
        {empty(FOUNDATIONS, 0).map((_, index) =>
          top({ kind: 'foundation', index }, state?.foundations[index] ?? NO_CARDS),
        )}

        {state && won ? (
          <End result="won" heading="You found the treasure!" stats={game.stats} onAgain={playAgain}>
            Solved in {state.moves} moves.
          </End>
        ) : (
          empty(COLUMNS, 0).map((_, index) => column(state?.tableau[index] ?? NO_CARDS, index))
        )}

        <div class="under">
          {/* Read out by the status line, so hidden here from screen readers. */}
          <p class="words" aria-hidden="true">
            {words}
          </p>
          {stuck && <p class="stuck">{NO_MOVES}</p>}
          {state && !won && !finishing && canAutoFinish(state) && (
            <button type="button" class="button gold finish" onClick={onPile(finish)}>
              Finish
            </button>
          )}
        </div>
      </div>
    </Frame>
  );
}
