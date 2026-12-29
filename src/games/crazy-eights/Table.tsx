import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import Card, { cardName } from '../../components/Card';
import { useBots } from '../../table/bots';
import CardBackChoice, { showCardBack } from '../../table/cardBack';
import Choice, { readChoice, useChoice } from '../../table/Choice';
import End from '../../table/End';
import { createFlight } from '../../table/flight';
import Frame from '../../table/Frame';
import Seats from '../../table/Seats';
import { useGame, type Change } from '../../table/useGame';
import { SUITS, type DeckCard, type Suit } from '../cards';
import { chooseMove } from './bot';
import {
  crazyEights,
  handValue,
  isCrazyEightsState,
  isPlayable,
  viewFor,
  type CrazyEightsState,
  type CrazyEightsView,
  type Move,
} from './engine';
import './table.css';

/** The setting for how many bots play. */
const BOTS = ['crazy-eights:bots', [1, 2, 3], 1] as const;
const NAMES = ['You', 'Pearl', 'Finn', 'Marlow'];
const EIGHT = 8;
/** Milliseconds before a bot's turn begins, and between the cards it draws within the turn. */
const TURN_PAUSE = 1100;
const DRAW_PAUSE = 600;

const SUIT_NAMES: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const SUIT_SHAPES: Record<Suit, string> = { S: 'spade', H: 'heart', D: 'diamond', C: 'club' };
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const COURT: Record<number, string> = { 1: 'ace', 11: 'jack', 12: 'queen', 13: 'king' };
/** Suits in a hand stand red beside black. */
const HAND_ORDER: readonly Suit[] = ['S', 'H', 'C', 'D'];

/** What a seat did in its latest turn. */
interface Act {
  drew: number;
  /** The newest card drawn. */
  got?: DeckCard;
  played?: DeckCard;
  /** The suit named with an eight. */
  suit?: Suit;
  passed?: boolean;
}

const topOf = (s: CrazyEightsState) => s.discard.at(-1)!;
const cardCount = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;

/**
 * True once the person has acted, who always goes first. Drawing a card leaves the pile as it
 * was, and drawing after a shuffle leaves one card in it however long the game has run.
 */
const started = (s: CrazyEightsState) =>
  crazyEights.turn(s) !== 0 ||
  s.reshuffles > 0 ||
  s.discard.length > 1 ||
  s.hands[0]!.length !== s.hands[1]!.length;

/** By suit and then by rank, with the eights, which fit any suit, at the end. */
const sorted = (hand: readonly DeckCard[]) => {
  const place = (c: DeckCard) => (c.rank === EIGHT ? 100 : 0) + HAND_ORDER.indexOf(c.suit) * 20 + c.rank;
  return [...hand].sort((a, b) => place(a) - place(b));
};

/** What the person may do now, or null when it is not their turn. */
function openTo(state: CrazyEightsState): Move['type'] | null {
  if (crazyEights.result(state) !== 'playing' || crazyEights.turn(state) !== 0) return null;
  return crazyEights.legalMoves(state)[0]!.type;
}

const midTurn = (act: Act | null | undefined): act is Act => !!act && !act.played && !act.passed;

/** Adds a move to what each seat did, starting afresh when it opens a new turn. */
function record(acts: readonly (Act | null)[], before: CrazyEightsState, after: CrazyEightsState) {
  const seat = before.turn;
  const last = acts[seat];
  const act: Act = midTurn(last) ? { ...last } : { drew: 0 };
  const grew = after.hands[seat]!.length - before.hands[seat]!.length;
  if (grew > 0) {
    act.drew++;
    act.got = after.hands[seat]!.at(-1)!;
  } else if (grew < 0) {
    act.played = topOf(after);
    if (act.played.rank === EIGHT) act.suit = after.suit;
  } else act.passed = true;
  return NAMES.map((_, i) => (i === seat ? act : (acts[i] ?? null)));
}

export default function Table() {
  const board = useRef<HTMLDivElement>(null);
  const [flight] = useState(createFlight);
  const drawnState = useRef<CrazyEightsState | null>(null);
  /** How the next drawing should show the cards, when not as a move. */
  const motion = useRef<'deal' | 'still' | null>(null);
  /** What takes the focus if the button that had it goes away with the next drawing. */
  const focusNext = useRef<string | null>(null);
  /** What each seat did last. Always changed together with the game, which draws it. */
  const acts = useRef<(Act | null)[]>([]);
  /** The eight that waits for a suit. */
  const [naming, setNaming] = useState<string | null>(null);
  /** Why the last tap did nothing. */
  const [hint, setHint] = useState<string | null>(null);

  const game = useGame<CrazyEightsState, Move>({
    slug: 'crazy-eights',
    engine: crazyEights,
    isState: isCrazyEightsState,
    cards: true,
    options: () => ({ bots: readChoice(...BOTS) }),
    started,
    describe,
    // Drawing and passing are forced, so Undo goes back to the last real choice.
    undoStop: (s) => openTo(s) === 'play',
    onChange,
  });
  const { state } = game;

  const thinking = useBots<CrazyEightsState, Move, CrazyEightsView>({
    game,
    engine: crazyEights,
    isBot: (seat) => seat > 0,
    viewFor,
    chooseMove,
    worker: () => new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' }),
    pause: (s) => (midTurn(acts.current[s.turn]) ? DRAW_PAUSE : TURN_PAUSE),
  });

  function onChange({ kind, before, after }: Change<CrazyEightsState>) {
    setNaming(null);
    setHint(null);
    if (kind === 'move') {
      acts.current = record(acts.current, before!, after);
      return;
    }
    acts.current = [];
    if (kind === 'undo') return;
    motion.current = kind === 'deal' ? 'deal' : 'still';
    focusNext.current = null;
  }

  function describe(before: CrazyEightsState, _: Move, after: CrazyEightsState): string {
    const seat = before.turn;
    const who = NAMES[seat]!;
    const act = acts.current[seat]!;
    const said = act.passed
      ? `${who} passed.`
      : act.played
        ? `${who} played the ${cardName(act.played)}${act.suit ? ` and chose ${SUIT_NAMES[act.suit]}` : ''}.`
        : seat === 0
          ? `You drew the ${cardName(act.got!)}.`
          : `${who} drew a card.`;
    const open = openTo(after);
    if (!open) return said;
    const next = {
      play: seat === 0 ? 'You can play it.' : 'Your turn.',
      draw: seat === 0 ? 'Draw again.' : 'Your turn. Nothing matches, so draw a card.',
      pass: 'Nothing matches and there is nothing left to draw, so pass.',
    }[open];
    return `${said} ${next}`;
  }

  // Before the page is painted with its first cards.
  useLayoutEffect(showCardBack, []);

  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => {
      if (game.live()) flight.note(board.current!);
      placeSuits();
    });
    resized.observe(board.current!);
    return () => resized.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!state || drawnState.current === state) return;
    const was = drawnState.current;
    const how = motion.current;
    drawnState.current = state;
    motion.current = null;
    if (how === 'still') flight.note(board.current!);
    else {
      // After a refill the drawn card comes from what was the pile.
      const fromStock = new Set([...(was?.stock ?? []), ...(was?.discard ?? [])].map((c) => c.id));
      flight.fly(board.current!, { deal: how === 'deal', fromStock });
    }
    if (focusNext.current && !board.current!.contains(document.activeElement)) {
      const next = board.current!.querySelector<HTMLElement>(focusNext.current);
      (next ?? board.current!.querySelector<HTMLElement>('[data-stock]')!).focus({ preventScroll: true });
    }
    focusNext.current = null;
  }, [state]);

  /**
   * Keeps the choice of suit over its card, but on the board. It goes by where the card rests,
   * as the card may still be on its way there.
   */
  function placeSuits() {
    const box = board.current?.querySelector<HTMLElement>('.suits');
    if (!box) return;
    const card = box.parentElement!;
    let x = 0;
    for (let part = card; part !== board.current; part = part.offsetParent as HTMLElement) x += part.offsetLeft;
    const middle = x + (card.offsetWidth - box.offsetWidth) / 2;
    const left = Math.max(7, Math.min(middle, board.current!.clientWidth - 7 - box.offsetWidth));
    box.style.left = `${left - x}px`;
    box.style.setProperty('--point', `${x + card.offsetWidth / 2 - left}px`);
  }

  useLayoutEffect(() => {
    if (!naming) return;
    placeSuits();
    board.current!.querySelector<HTMLElement>('.suits button')!.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) putBack();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [naming]);

  /** The eight stays in the hand. */
  function putBack() {
    if (!naming) return;
    if (board.current!.querySelector('.suits')?.contains(document.activeElement)) {
      board.current!.querySelector<HTMLElement>(`[data-card="${naming}"] button`)!.focus({ preventScroll: true });
    }
    setNaming(null);
  }

  /** Makes the person's move, and never a bot's. */
  function play(move: Move) {
    const now = game.live();
    if (!now || !openTo(now)) return;
    const hadFocus = board.current!.contains(document.activeElement);
    const hand = sorted(now.hands[0]!);
    if (!game.play(move) || !hadFocus) return;
    const at = move.type === 'play' ? hand.findIndex((c) => c.id === move.card) : -1;
    const beside = at < 0 ? undefined : (hand[at + 1] ?? hand[at - 1]);
    // After the last Draw it is the stock, where one key press too many plays nothing.
    focusNext.current = beside ? `.hand [data-card="${beside.id}"] button` : '[data-stock]';
  }

  function refuse(why: string) {
    setHint(why);
    game.say(why);
  }

  function tapCard(card: DeckCard) {
    const now = game.live();
    // Two taps can come before a drawing, so the card may have gone.
    if (!now || !openTo(now) || !now.hands[0]!.some((c) => c.id === card.id)) return;
    setHint(null);
    if (!isPlayable(card, topOf(now), now.suit)) {
      setNaming(null);
      refuse(`The ${cardName(card)} does not match.`);
    } else if (card.rank !== EIGHT) play({ type: 'play', card: card.id });
    else if (naming === card.id) putBack();
    else {
      setNaming(card.id);
      game.say('Choose the next suit.');
    }
  }

  function tapStock() {
    const now = game.live();
    const open = now && openTo(now);
    if (open === 'draw') play({ type: 'draw' });
    else if (open === 'play') refuse('You have a card to play, so you cannot draw.');
    else if (open === 'pass') refuse('There is nothing left to draw, so pass.');
  }

  /** The arrow keys walk through the hand, or through the four suits. */
  function walk(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const here = document.activeElement;
    const group = here?.closest('.suits') ?? here?.closest('.hand');
    if (!step || !group) return;
    event.preventDefault();
    const all = [...group.querySelectorAll<HTMLElement>(group.matches('.hand') ? '.place > button' : 'button')];
    all[(all.indexOf(here as HTMLElement) + step + all.length) % all.length]!.focus();
  }

  const open = state && openTo(state);
  const over = game.result !== 'playing';
  const hand = state ? sorted(state.hands[0]!) : [];
  const top = state && topOf(state);

  return (
    <Frame title="Crazy Eights" class="crazy-eights" game={game} settings={<Settings />}>
      <div
        ref={board}
        class="board"
        onClick={putBack}
        onKeyDown={(event) => {
          // A held key would play on by itself.
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
          else walk(event);
        }}
      >
        {state ? (
          <Seats
            seats={state.hands.map((cards, seat) => ({
              name: NAMES[seat],
              line: <SeatLine cards={cards} seat={seat} act={acts.current[seat] ?? null} blocked={isBlocked(state)} />,
            }))}
            turn={over ? null : crazyEights.turn(state)}
            thinking={thinking}
          />
        ) : (
          <div />
        )}

        <div class="centre">
          <div class="stack">
            <button
              type="button"
              class="pile stock"
              data-stock={state?.stock.length ?? 0}
              data-call={open === 'draw'}
              aria-label={`Stock, ${state?.stock.length ? cardCount(state.stock.length) : 'empty'}${open === 'draw' ? '. Draw a card' : ''}`}
              onClick={(event) => {
                event.stopPropagation();
                putBack();
                tapStock();
              }}
            >
              <svg viewBox="-50 -70 100 140" aria-hidden="true">
                <use href={!state || state.stock.length ? '#card-back' : '#mark-empty'} />
              </svg>
            </button>
            <span aria-hidden="true">{state ? `${state.stock.length} left` : ''}</span>
          </div>
          <div class="stack">
            <div class="pile" role="img" aria-label={top ? `Pile, ${cardName(top)} on top` : 'Pile'} data-pile="top-1">
              {/* The card beneath shows while the new one is on its way. */}
              {state?.discard.slice(-2).map((card) => (
                <div key={card.id} class="place" data-card={card.id} data-up="true">
                  <Card card={card} />
                </div>
              ))}
            </div>
            <span aria-hidden="true">Pile</span>
          </div>
          <div class="panel">
            {state && <Panel state={state} open={open ?? null} acts={acts.current} hint={hint} onAct={play} />}
          </div>
        </div>

        {state && over ? (
          <End
            result={game.result as 'won' | 'lost' | 'draw'}
            heading={endHeading(state)}
            stats={game.stats}
            onAgain={() => {
              game.deal();
              focusNext.current = '[data-stock]';
            }}
          >
            {endDetail(state)}
          </End>
        ) : (
          <div
            class="hand"
            role="group"
            aria-label={`Your hand, ${cardCount(hand.length)}`}
            data-pile="seat-0"
            data-few={hand.length <= 8}
            data-turn={!!open}
            style={rowsFor(hand.length)}
          >
            {hand.map((card) => {
              const playable = open === 'play' && isPlayable(card, top!, state!.suit);
              const waiting = naming === card.id;
              return (
                <div
                  key={card.id}
                  class="place"
                  data-card={card.id}
                  data-up="true"
                  data-playable={playable || undefined}
                  data-naming={waiting || undefined}
                >
                  <Card
                    card={card}
                    selected={waiting}
                    label={`${cardName(card)}${playable ? ', can be played' : ''}`}
                    onActivate={() => tapCard(card)}
                  />
                  {waiting && (
                    <div
                      class="suits"
                      role="group"
                      aria-label={`Choose the next suit for the ${cardName(card)}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <p>Choose the next suit</p>
                      {SUITS.map((suit) => (
                        <button key={suit} type="button" onClick={() => play({ type: 'play', card: card.id, suit })}>
                          <SuitMark suit={suit} />
                          {SUIT_NAMES[suit][0]!.toUpperCase() + SUIT_NAMES[suit].slice(1)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** How many rows a hand takes and how many cards stand in each, for every row length in table.css. */
function rowsFor(count: number) {
  const style: Record<string, number> = {};
  for (const most of [4, 5, 7, 8, 10]) {
    const rows = Math.max(1, Math.ceil(count / most));
    style[`--rows-${most}`] = rows;
    style[`--per-${most}`] = Math.max(1, Math.ceil(count / rows));
  }
  return style;
}

/** Everyone passed in turn, so the lightest hand wins. */
const isBlocked = (s: CrazyEightsState) => crazyEights.result(s) !== 'playing' && s.hands.every((h) => h.length);

function endHeading(s: CrazyEightsState): string {
  const { winners } = crazyEights.outcome(s)!;
  if (winners.includes(0)) return winners.length > 1 ? 'You share the treasure.' : 'You found the treasure!';
  const names = winners.map((seat) => NAMES[seat]);
  return `${[names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')} got there first.`;
}

function endDetail(s: CrazyEightsState): string {
  const { winners } = crazyEights.outcome(s)!;
  if (isBlocked(s)) {
    return `Nobody could play or draw, so the lightest hand won, with ${handValue(s.hands[winners[0]!]!)} points.`;
  }
  return winners[0] === 0 ? 'You played your last card.' : `You had ${cardCount(s.hands[0]!.length)} left.`;
}

const SuitMark = ({ suit }: { suit: Suit }) => (
  <svg class="suit" data-suit={suit} viewBox="-50 -50 100 100" aria-hidden="true">
    <use href={`#s-${SUIT_SHAPES[suit]}`} />
  </svg>
);

/** A card, or only a suit, small enough to stand in a line of text. */
const Chip = ({ suit, rank }: { suit: Suit; rank?: number }) => (
  <span class="chip" data-suit={suit}>
    <span class="visually-hidden">{rank ? `the ${cardName({ id: '', suit, rank })}` : SUIT_NAMES[suit]}</span>
    {rank && <span aria-hidden="true">{RANKS[rank]}</span>}
    <SuitMark suit={suit} />
  </span>
);

interface SeatLineProps {
  cards: readonly DeckCard[];
  seat: number;
  act: Act | null;
  blocked: boolean;
}

/** Cards that show in a small fan. Any more lie under the last of them. */
const FAN = 7;

/** A small fan of the seat's cards, how many there are, and what it did last. */
function SeatLine({ cards, seat, act, blocked }: SeatLineProps) {
  return (
    <>
      <span class="held">
        <span class="pile fan" data-pile={`seat-${seat}`} aria-hidden="true">
          {/* The person's cards lie on the table already, so here a few stand for them. */}
          {(seat ? cards : cards.slice(0, FAN)).map((card, i) => (
            <span
              key={card.id}
              class="place"
              data-card={seat ? card.id : undefined}
              data-up="false"
              style={{ left: `${Math.min(i, FAN - 1) * 3}px` }}
            >
              <Card card={{ ...card, up: false }} />
            </span>
          ))}
        </span>
        <b>
          {cards.length}
          <span class="visually-hidden">{cards.length === 1 ? ' card' : ' cards'}</span>
        </b>
      </span>
      <span class="act">{blocked ? `${handValue(cards)} points` : act && <ActLine act={act} />}</span>
    </>
  );
}

const ActLine = ({ act }: { act: Act }) => (
  <>
    {act.drew > 0 && <span>Drew {act.drew}</span>}
    {act.passed && <span>Passed</span>}
    {act.played && (
      <span>
        {!act.suit && !act.drew && 'Played '}
        <Chip {...act.played} />
        {act.suit && (
          <>
            {' as '}
            <Chip suit={act.suit} />
          </>
        )}
      </span>
    )}
  </>
);

interface PanelProps {
  state: CrazyEightsState;
  open: Move['type'] | null;
  acts: readonly (Act | null)[];
  hint: string | null;
  onAct: (move: Move) => void;
}

/** What to match, whose turn it is and, when there is nothing to play, the one thing to do. */
function Panel({ state, open, acts, hint, onAct }: PanelProps) {
  if (crazyEights.result(state) !== 'playing') {
    return (
      <p class="prompt">{isBlocked(state) ? 'Nobody can move.' : `${NAMES[state.turn]} played the last card.`}</p>
    );
  }
  const top = topOf(state);
  const chooser = acts.findIndex((act) => act?.played?.id === top.id);
  const also =
    top.rank !== EIGHT
      ? `or any ${COURT[top.rank] ?? top.rank}`
      : chooser < 0
        ? 'chosen with an eight'
        : `${NAMES[chooser]} chose it`;

  const mine = acts[0];
  let words: ComponentChildren;
  if (hint) words = hint;
  else if (!open) words = `${NAMES[state.turn]}'s turn.`;
  else if (open === 'pass') words = 'No match. Stock empty.';
  else if (open === 'draw' && !state.stock.length) words = 'No match. The pile will be shuffled into a new stock.';
  else if (midTurn(mine)) {
    words = (
      <>
        You drew <Chip {...mine.got!} />. {open === 'play' ? 'Play it.' : 'No match.'}
      </>
    );
  } else words = open === 'play' ? 'Your turn. Play a raised card.' : 'Your turn. No match.';

  return (
    <>
      <p class="match">
        <span class="medal">
          <SuitMark suit={state.suit} />
        </span>
        <span>
          Match <strong>{SUIT_NAMES[state.suit]}</strong>
          <small>{also}</small>
        </span>
      </p>
      <p class="prompt">{words}</p>
      {(open === 'draw' || open === 'pass') && (
        <button type="button" class="button gold call" onClick={() => onAct({ type: open })}>
          {open === 'draw' ? 'Draw a card' : 'Pass'}
        </button>
      )}
    </>
  );
}

function Settings() {
  const [bots, setBots] = useChoice(...BOTS);
  return (
    <>
      <Choice
        legend="Who you play against"
        options={[
          { value: 1, label: 'One bot', note: 'Seven cards each' },
          { value: 2, label: 'Two bots', note: 'Five cards each' },
          { value: 3, label: 'Three bots', note: 'Five cards each, and a longer wait for your turn' },
        ]}
        value={bots}
        onChange={setBots}
      />
      <p>This starts with your next game.</p>
      <CardBackChoice />
    </>
  );
}
