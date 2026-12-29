import type { CSSProperties, TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import Card, { cardName } from '../../components/Card';
import CardBackChoice, { showCardBack } from '../../table/cardBack';
import { beginDrag, type Drag, type Offset } from '../../table/drag';
import { createFlight, reducedMotion } from '../../table/flight';
import Choice, { readChoice, useChoice } from '../../table/Choice';
import End from '../../table/End';
import Frame from '../../table/Frame';
import { useGame, type Change } from '../../table/useGame';
import {
  canAutoFinish,
  foundationMove,
  isSolitaireState,
  solitaire,
  type Move,
  type Pile,
  type PlayingCard,
  type SolitaireState,
} from './engine';
import './table.css';

/** The setting for how many cards are drawn from the stock. */
const DRAW = ['solitaire:draw', [1, 3], 1] as const;
/** Two taps on one card within this many milliseconds send it to a foundation. */
const DOUBLE_TAP = 400;
const FINISH_STEP = 75;

type Selection = { from: Pile; count: number };

/** What is in the player's hands, beside the game itself. */
interface Hands {
  selection: Selection | null;
  finishing: boolean;
}

const pileId = (pile: Pile) => (pile.kind === 'waste' ? 'waste' : `${pile.kind}-${pile.index}`);
const samePile = (a: Pile, b: Pile) => pileId(a) === pileId(b);
const pileName = (pile: Pile) =>
  pile.kind === 'waste'
    ? 'waste'
    : `${pile.kind === 'foundation' ? 'foundation' : 'column'} ${pile.index + 1}`;
const pileCards = (state: SolitaireState, pile: Pile): PlayingCard[] =>
  pile.kind === 'waste'
    ? state.waste
    : (pile.kind === 'foundation' ? state.foundations : state.tableau)[pile.index]!;
const cardCount = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;

/** Where the selected cards may go. */
function destinations(state: SolitaireState, { from, count }: Selection): Pile[] {
  return solitaire
    .legalMoves(state)
    .flatMap((m) => (m.type === 'move' && m.count === count && samePile(m.from, from) ? [m.to] : []));
}

function describe(before: SolitaireState, move: Move, after: SolitaireState): string {
  // "You won." says enough.
  if (solitaire.result(after) === 'won') return '';
  if (move.type === 'recycle') return 'Stock turned over.';
  if (move.type === 'draw') {
    const drawn = after.waste.length - before.waste.length;
    const top = cardName(after.waste.at(-1)!);
    return drawn === 1 ? `Drew the ${top}.` : `Drew ${cardCount(drawn)}, ${top} on top.`;
  }
  const lead = pileCards(before, move.from).at(-move.count)!;
  const uncovered = pileCards(after, move.from).at(-1);
  const turned = uncovered && !pileCards(before, move.from).at(-move.count - 1)?.up;
  return (
    `${cardName(lead)}${move.count > 1 ? ` and ${move.count - 1} more` : ''} moved to ${pileName(move.to)}.` +
    (turned ? ` ${cardName(uncovered)} turned up.` : '')
  );
}

export default function Table() {
  // As with the game, `live` is the truth between two drawings.
  const live = useRef<Hands>({ selection: null, finishing: false });
  const [hands, setHands] = useState(live.current);

  const board = useRef<HTMLDivElement>(null);
  const [flight] = useState(createFlight);
  const drag = useRef<Drag | null>(null);
  const ignoreClick = useRef(false);
  const lastTap = useRef({ id: '', at: 0 });
  const timer = useRef(0);
  /** What the next drawing of the table should show moving. */
  const motion = useRef<{ deal?: boolean; still?: boolean; held?: { ids: string[]; offset: Offset } }>({});
  const drawnState = useRef<SolitaireState | null>(null);
  /** What to focus once the table is drawn, as a selector. */
  const focusNext = useRef<string | null>(null);

  const game = useGame<SolitaireState, Move>({
    slug: 'solitaire',
    engine: solitaire,
    isState: isSolitaireState,
    options: () => ({ drawCount: readChoice(...DRAW) }),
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

  function onChange({ kind, after }: Change<SolitaireState>) {
    drag.current?.cancel();
    show({ selection: null });
    if (kind === 'move') {
      if (solitaire.result(after) === 'won') show({ finishing: false });
      return;
    }
    if (kind === 'undo') return;
    clearTimeout(timer.current);
    show({ finishing: false });
    focusNext.current = null;
    lastTap.current = { id: '', at: 0 };
    motion.current = kind === 'deal' ? { deal: true } : { still: true };
  }

  // Before the page is painted with its first cards.
  useLayoutEffect(showCardBack, []);

  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => game.live() && flight.note(board.current!));
    resized.observe(board.current!);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      if (drag.current?.lifted) drag.current.cancel();
      else if (live.current.selection) show({ selection: null });
    };
    document.addEventListener('keydown', onKey);
    return () => {
      resized.disconnect();
      document.removeEventListener('keydown', onKey);
      drag.current?.cancel();
      clearTimeout(timer.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!state || drawnState.current === state) return;
    const { deal, still, held } = motion.current;
    motion.current = {};
    if (still) flight.note(board.current!);
    else {
      const fromStock = new Set(drawnState.current?.stock.map((c) => c.id));
      flight.fly(board.current!, { deal, held, fromStock });
    }
    drawnState.current = state;
    if (focusNext.current) {
      board.current!.querySelector<HTMLElement>(focusNext.current)?.focus({ preventScroll: true });
      focusNext.current = null;
    }
  }, [state]);

  /** No input reaches the game while cards are dragged, while it finishes, or after the win. */
  const locked = () => {
    const now = game.live();
    return !now || solitaire.result(now) !== 'playing' || live.current.finishing || !!drag.current?.lifted;
  };

  /** Makes a move and plans how it will look. False when the rules forbid it. */
  function play(move: Move, held?: Offset): boolean {
    const before = game.live()!;
    if (!game.play(move)) return false;
    if (move.type === 'move') {
      const moved = pileCards(before, move.from).slice(-move.count);
      if (held) motion.current.held = { ids: moved.map((c) => c.id), offset: held };
      if (board.current!.contains(document.activeElement)) {
        focusNext.current = `[data-card="${moved[0]!.id}"] button`;
      }
    }
    return true;
  }

  /** The button pressed goes away with the result, so the stock takes the focus. */
  function playAgain() {
    game.deal();
    focusNext.current = '[data-stock]';
  }

  function finish() {
    if (locked()) return;
    show({ finishing: true, selection: null });
    const step = () => {
      const state = game.live()!;
      const next = state.tableau
        .flatMap((_, index) => foundationMove(state, { kind: 'tableau', index }) ?? [])
        .sort((a, b) => lowest(state, a) - lowest(state, b))[0];
      // Nothing fits, which only an odd save can cause: hand the game back.
      if (!next || !play(next)) show({ finishing: false });
      else if (live.current.finishing) {
        if (reducedMotion()) step();
        else timer.current = window.setTimeout(step, FINISH_STEP);
      }
    };
    step();
  }
  const lowest = (state: SolitaireState, move: Move) =>
    move.type === 'move' ? pileCards(state, move.from).at(-1)!.rank : 0;

  /** False when the click only marks the end of a drag, or the table is not taking input. */
  function accepts(): boolean {
    if (ignoreClick.current) {
      ignoreClick.current = false;
      return false;
    }
    return !locked();
  }

  function tapStock() {
    if (!accepts()) return;
    play(game.live()!.stock.length ? { type: 'draw' } : { type: 'recycle' });
  }

  /** `count` is how many cards a tap picks up; 0 for a face-down card or the bare table. */
  function tapPile(pile: Pile, count: number) {
    if (!accepts()) return;
    const state = game.live()!;
    const { selection } = live.current;
    const id = count ? pileCards(state, pile).at(-count)!.id : '';
    const twice = id !== '' && lastTap.current.id === id && Date.now() - lastTap.current.at < DOUBLE_TAP;
    lastTap.current = { id: '', at: 0 };

    if (twice && count === 1 && pile.kind !== 'foundation') {
      const up = foundationMove(state, pile);
      if (up && play(up)) return;
    }
    if (selection) {
      if (samePile(selection.from, pile) && selection.count === count) {
        show({ selection: null });
        say('Selection cleared.');
        return;
      }
      if (play({ type: 'move', ...selection, to: pile })) return;
    }
    if (!count) {
      if (selection) show({ selection: null });
      return;
    }
    lastTap.current = { id, at: Date.now() };
    const next: Selection = { from: pile, count };
    show({ selection: next });
    const places = destinations(state, next).map(pileName);
    say(
      `${cardName(pileCards(state, pile).at(-count)!)}${count > 1 ? ` and ${count - 1} more` : ''} selected. ` +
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

    drag.current = beginDrag(event, places, source, {
      onLift: () => {
        show({ selection });
        const legal = new Set(destinations(game.live()!, selection).map(pileId));
        const piles = [...board.current!.querySelectorAll<HTMLElement>('[data-pile], [data-stock]')];
        const takes = (el: HTMLElement) => legal.has(el.dataset.pile ?? '');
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
        flight.goHome(places, offset);
      },
    });
  }

  const { selection, finishing } = hands;
  const targets = new Set(state && selection ? destinations(state, selection).map(pileId) : []);
  const won = game.result === 'won';

  /** One card in its place on a pile, able to be tapped and dragged. */
  function placed(pile: Pile, card: PlayingCard, count: number, position: string, style?: CSSProperties) {
    const id = pileId(pile);
    const picked =
      !!selection && samePile(selection.from, pile) && count <= selection.count && count > 0;
    const target = count === 1 && targets.has(id);
    return (
      <div
        key={card.id}
        class="place"
        data-card={card.id}
        data-up={card.up}
        data-lead={(picked && count === selection.count) || undefined}
        style={{ ...style, '--run': count }}
        onPointerDown={count ? (event) => press(event, pile, count) : undefined}
      >
        <Card
          card={card}
          selected={picked}
          label={`${cardName(card)}, ${position}${target ? ', can move here' : ''}`}
          onActivate={count ? () => tapPile(pile, count) : undefined}
        />
      </div>
    );
  }

  const onPile = (act: () => void) => (event: Event) => {
    event.stopPropagation();
    act();
  };

  function waste(cards: PlayingCard[], fan: number) {
    const pile: Pile = { kind: 'waste' };
    // The last few are enough: the fan, and the card that shows when one is dragged away.
    const shown = cards.slice(-fan - 1);
    const fanned = Math.min(fan, cards.length);
    return (
      <div
        class="pile waste"
        role="group"
        aria-label={`Waste, ${cardCount(cards.length)}`}
        data-pile="waste"
        onClick={onPile(() => tapPile(pile, Math.min(cards.length, 1)))}
      >
        {shown.map((card, i) => {
          const fromTop = shown.length - 1 - i;
          const step = Math.max(0, fanned - 1 - fromTop);
          return placed(pile, card, fromTop === 0 ? 1 : 0, 'top of the waste', {
            left: `calc(var(--card-width) * ${step * 0.42})`,
          });
        })}
      </div>
    );
  }

  function foundation(cards: PlayingCard[], index: number) {
    const pile: Pile = { kind: 'foundation', index };
    const id = pileId(pile);
    const target = targets.has(id);
    const name = `Foundation ${index + 1}`;
    return (
      <div
        key={id}
        class="pile"
        role="group"
        aria-label={name}
        data-pile={id}
        data-target={target}
        onClick={onPile(() => tapPile(pile, 0))}
      >
        {!cards.length && (
          <button type="button" class="slot" aria-label={`${name}, empty${target ? ', can move here' : ''}`}>
            <svg viewBox="-50 -70 100 140" aria-hidden="true">
              <use href="#mark-foundation" />
            </svg>
          </button>
        )}
        {cards.slice(-2).map((card) => placed(pile, card, card === cards.at(-1) ? 1 : 0, `on foundation ${index + 1}`))}
      </div>
    );
  }

  function column(cards: PlayingCard[], index: number) {
    const pile: Pile = { kind: 'tableau', index };
    const id = pileId(pile);
    const down = cards.filter((c) => !c.up).length;
    const target = targets.has(id);
    const name = `Column ${index + 1}`;
    return (
      <div
        key={id}
        class="pile column"
        role="group"
        aria-label={cards.length ? `${name}, ${cardCount(cards.length)}, ${down} face down` : name}
        data-pile={id}
        data-target={target}
        style={{ '--down': down, '--up': Math.max(cards.length - down, 1) }}
        onClick={onPile(() => tapPile(pile, 0))}
      >
        {!cards.length && (
          <button type="button" class="slot" aria-label={`${name}, empty${target ? ', can move here' : ''}`}>
            <svg viewBox="-50 -70 100 140" aria-hidden="true">
              <use href="#mark-column" />
            </svg>
          </button>
        )}
        {cards.map((card, i) =>
          placed(pile, card, card.up ? cards.length - i : 0, `column ${index + 1}, card ${i + 1} of ${cards.length}`, {
            top: `calc(var(--down-step) * ${Math.min(i, down)} + var(--up-step) * ${Math.max(i - down, 0)})`,
          }),
        )}
      </div>
    );
  }

  return (
    <Frame
      title="Solitaire"
      class="solitaire"
      game={game}
      settings={<Settings />}
      busy={finishing}
      dragging={() => !!drag.current?.lifted}
    >
      <div
        ref={board}
        class="board"
        data-won={won}
        onPointerDownCapture={() => (ignoreClick.current = false)}
        onClick={tapNowhere}
        // A held key would play on by itself.
        onKeyDown={(event) => event.repeat && (event.key === 'Enter' || event.key === ' ') && event.preventDefault()}
      >
        <button
          type="button"
          class="pile stock"
          data-stock={state?.stock.length ?? 0}
          aria-label={
            !state?.stock.length
              ? `Stock, empty.${state?.waste.length ? ' Turn the waste over' : ''}`
              : `Stock, ${cardCount(state.stock.length)}. Draw ${state.drawCount === 3 ? 'three' : 'one'}`
          }
          onClick={onPile(tapStock)}
        >
          <svg viewBox="-50 -70 100 140" aria-hidden="true">
            <use href={state?.stock.length ? '#card-back' : state?.waste.length ? '#mark-recycle' : '#mark-column'} />
          </svg>
        </button>
        {waste(state?.waste ?? [], state?.drawCount ?? 1)}
        {(state?.foundations ?? [[], [], [], []]).map(foundation)}

        {state && !won && !finishing && canAutoFinish(state) && (
          <button type="button" class="button gold finish" onClick={onPile(finish)}>
            Finish
          </button>
        )}

        {state && won ? (
          <End result="won" heading="You found the treasure!" stats={game.stats} onAgain={playAgain}>
            Solved in {state.moves} moves.
          </End>
        ) : (
          (state?.tableau ?? [[], [], [], [], [], [], []]).map(column)
        )}
      </div>
    </Frame>
  );
}

function Settings() {
  const [draw, setDraw] = useChoice(...DRAW);
  return (
    <>
      <Choice
        legend="Cards drawn from the stock"
        options={[
          { value: 1, label: 'Draw one', note: 'The easier game' },
          { value: 3, label: 'Draw three', note: 'Only the top card can be played' },
        ]}
        value={draw}
        onChange={setDraw}
      />
      <p>This starts with your next deal.</p>
      <CardBackChoice />
    </>
  );
}
