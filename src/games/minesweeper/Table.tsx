import { Component } from 'preact';
import type { TargetedKeyboardEvent, TargetedMouseEvent, TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { readChoice } from '../../table/Choice';
import End from '../../table/End';
import Frame from '../../table/Frame';
import { LevelButton, LevelChoice } from '../../table/Level';
import { useGame, type Change, type Game } from '../../table/useGame';
import {
  adjacentMines,
  isMinesweeperState,
  minesLeft,
  minesweeper,
  type MinesweeperSize,
  type MinesweeperState,
  type Move,
} from './engine';
import './table.css';

const SIZE: readonly [string, readonly MinesweeperSize[], MinesweeperSize] = [
  'minesweeper:size',
  ['small', 'medium', 'large'],
  'small',
];
const SIZE_NAMES = { small: 'Small', medium: 'Medium', large: 'Large' };

/** A finger held this long plants a flag. */
const HOLD = 420;
/** A finger that strays further than this is panning, not tapping. */
const STRAY = 9;
/** A touch this soon after the board moved is there to stop it. */
const GLIDE = 120;

type Mode = 'dig' | 'flag';
type Look = 'shut' | 'flag' | 'open' | 'mine' | 'boom' | 'wrong';

/**
 * The large field is 16 wide and 30 tall in the rules and lies on its side here, so that every
 * field is at most 16 rows high. A small screen then only pans sideways.
 */
const turned = (s: MinesweeperState) => s.height > s.width;
const rowsOf = (s: MinesweeperState) => Math.min(s.width, s.height);
const colsOf = (s: MinesweeperState) => Math.max(s.width, s.height);
const cellAt = (s: MinesweeperState, row: number, col: number) =>
  turned(s) ? col * s.width + row : row * s.width + col;
const placeOf = (s: MinesweeperState, cell: number): [row: number, col: number] => {
  const down = Math.floor(cell / s.width);
  const across = cell % s.width;
  return turned(s) ? [across, down] : [down, across];
};
const middle = (s: MinesweeperState) => cellAt(s, Math.floor(rowsOf(s) / 2), Math.floor(colsOf(s) / 2));

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const placeName = (s: MinesweeperState, cell: number) => {
  const [row, col] = placeOf(s, cell);
  return `row ${row + 1}, column ${col + 1}`;
};

function describe(before: MinesweeperState, { type, cell }: Move, after: MinesweeperState): string {
  if (type === 'flag') {
    const left = minesLeft(after);
    const tally = left < 0 ? `${count(-left, 'flag')} too many` : `${count(left, 'mine')} left`;
    return `${after.flags[cell] ? 'Flag on' : 'Flag taken off'} ${placeName(after, cell)}. ${tally}.`;
  }
  if (after.exploded !== null) return `A mine at ${placeName(after, after.exploded)}.`;
  const opened = after.open.filter(Boolean).length - before.open.filter(Boolean).length;
  const near = adjacentMines(after, cell);
  if (opened === 1 && type === 'reveal') return `${near ? count(near, 'mine') : 'No mines'} near.`;
  return `${count(opened, 'cell')} opened.${type === 'reveal' && near ? ` ${count(near, 'mine')} near.` : ''}`;
}

function lookOf(s: MinesweeperState, cell: number, lost: boolean): Look {
  if (cell === s.exploded) return 'boom';
  if (s.open[cell]) return 'open';
  if (s.flags[cell]) return lost && !s.mines[cell] ? 'wrong' : 'flag';
  return lost && s.mines[cell] ? 'mine' : 'shut';
}

interface CellProps {
  cell: number;
  row: number;
  col: number;
  look: Look;
  /** Mines near, for an open cell; otherwise 0. */
  near: number;
  /** True for the one cell that Tab reaches. */
  tab: boolean;
}

const LABELS: Record<Exclude<Look, 'open'>, string> = {
  shut: 'hidden',
  flag: 'flag',
  mine: 'a mine',
  boom: 'the mine you hit',
  wrong: 'wrong flag, no mine here',
};
const PICTURES: Partial<Record<Look, string>> = {
  flag: '#field-flag',
  mine: '#field-mine',
  boom: '#field-mine',
  wrong: '#field-wrong',
};

/** Drawn again only when it changes: the large field has 480 of them, and most moves alter a few. */
class Cell extends Component<CellProps> {
  override shouldComponentUpdate(next: CellProps) {
    const now = this.props;
    return (
      next.look !== now.look ||
      next.near !== now.near ||
      next.tab !== now.tab ||
      next.cell !== now.cell ||
      next.row !== now.row ||
      next.col !== now.col
    );
  }
  render({ cell, row, col, look, near, tab }: CellProps) {
    const what = look !== 'open' ? LABELS[look] : near ? `${count(near, 'mine')} near` : 'clear';
    const picture = PICTURES[look];
    return (
      <div
        class="cell"
        role="gridcell"
        tabIndex={tab ? 0 : -1}
        aria-label={`Row ${row + 1}, column ${col + 1}, ${what}`}
        data-cell={cell}
        data-look={look}
        data-near={near || undefined}
      >
        {picture ? (
          <svg viewBox="-27 -27 54 54" aria-hidden="true">
            <use href={picture} />
          </svg>
        ) : (
          near || null
        )}
      </div>
    );
  }
}

/** One finger or button on the field, from the press to the click that may follow. */
interface Press {
  touch: boolean;
  x: number;
  y: number;
  cell: number | null;
  /** It panned, stopped a pan, or planted a flag, so its click means nothing. */
  spent: boolean;
}

const cellUnder = (target: EventTarget | null): number | null => {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-cell]') : null;
  return el ? Number(el.dataset.cell) : null;
};

export default function Table() {
  const [mode, setMode] = useState<Mode>('dig');
  const [cursor, setCursor] = useState(0);
  const pan = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const hold = useRef(0);
  const scrolled = useRef(-Infinity);
  /** Set when the cursor moved by key, or the field should take the focus once drawn. */
  const focusNext = useRef(false);

  const game = useGame<MinesweeperState, Move>({
    slug: 'minesweeper',
    engine: minesweeper,
    isState: isMinesweeperState,
    options: () => ({ size: readChoice(...SIZE) }),
    started: (s) => s.moves > 0,
    describe,
    onChange,
  });
  const { state, result } = game;
  const lost = result === 'lost';

  function onChange({ kind, after }: Change<MinesweeperState>) {
    clearTimeout(hold.current);
    if (press.current) press.current.spent = true;
    if (kind === 'move') return;
    setMode('dig');
    setCursor(middle(after));
  }

  // The mines are laid once in a game, so the numbers are counted once.
  const mines = state?.mines;
  const near = useMemo(() => mines?.map((_, cell) => adjacentMines(state!, cell)), [mines]);

  const cellElement = (cell: number) =>
    pan.current?.querySelector<HTMLElement>(`[data-cell="${cell}"]`) ?? null;

  /** Shows which part of a panning field is on screen. */
  function markPan() {
    const box = pan.current;
    if (!box || !track.current) return;
    track.current.style.setProperty('--shown', String(box.clientWidth / box.scrollWidth));
    track.current.style.setProperty('--from', String(box.scrollLeft / box.scrollWidth));
  }
  function centreOn(cell: number) {
    const box = pan.current;
    const el = cellElement(cell);
    if (!box || !el) return;
    const at = el.getBoundingClientRect();
    const frame = box.getBoundingClientRect();
    box.scrollLeft += at.left + at.width / 2 - (frame.left + frame.width / 2);
  }

  // A new field starts at its middle, and a lost one shows the mine that went off.
  useLayoutEffect(() => {
    if (!state) return;
    centreOn(state.exploded ?? middle(state));
    markPan();
  }, [game.round, lost]);

  useLayoutEffect(() => {
    const resized = new ResizeObserver(markPan);
    if (pan.current) resized.observe(pan.current);
    return () => resized.disconnect();
  }, [game.round, result === 'won']);
  useLayoutEffect(() => () => clearTimeout(hold.current), []);

  useLayoutEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    const el = cellElement(cursor);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [cursor, state]);

  const dig = (cell: number) => {
    const now = game.live()!;
    if (now.flags[cell]) game.say('There is a flag here. Take it off to dig.');
    else game.play({ type: now.open[cell] ? 'chord' : 'reveal', cell });
  };
  const flag = (cell: number) => game.play({ type: 'flag', cell });

  function onPointerDown(event: TargetedPointerEvent<HTMLElement>) {
    clearTimeout(hold.current);
    const touch = event.pointerType !== 'mouse';
    const cell = cellUnder(event.target);
    const spent = touch && (!event.isPrimary || performance.now() - scrolled.current < GLIDE);
    press.current = { touch, x: event.clientX, y: event.clientY, cell, spent };
    if (touch && !spent && cell !== null) hold.current = window.setTimeout(held, HOLD);
  }
  /** A finger was held still, or the browser says so first by asking for a menu. */
  function held() {
    clearTimeout(hold.current);
    const now = press.current;
    if (!now || now.spent || now.cell === null) return;
    now.spent = true;
    // Before a first tap the browser refuses to buzz, and complains.
    if (flag(now.cell) && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(15);
  }
  function onPointerMove({ clientX, clientY }: TargetedPointerEvent<HTMLElement>) {
    const now = press.current;
    if (!now?.touch || now.spent || Math.hypot(clientX - now.x, clientY - now.y) <= STRAY) return;
    now.spent = true;
    clearTimeout(hold.current);
  }
  /** The browser has taken the finger over, to pan. */
  function onPointerCancel() {
    clearTimeout(hold.current);
    if (press.current) press.current.spent = true;
  }
  function onScroll() {
    scrolled.current = performance.now();
    clearTimeout(hold.current);
    markPan();
  }

  function onClick(event: TargetedMouseEvent<HTMLElement>) {
    const now = press.current;
    press.current = null;
    const cell = cellUnder(event.target);
    // A screen reader's click has no press and a detail of 0.
    if (cell === null || !game.live() || event.ctrlKey || (event.detail && now?.spent)) return;
    setCursor(cell);
    if (mode === 'dig') dig(cell);
    else if (game.live()!.open[cell]) game.say('Switch to Dig to open the cells around a number.');
    else flag(cell);
  }
  function onContextMenu(event: TargetedMouseEvent<HTMLElement>) {
    const cell = cellUnder(event.target);
    if (cell === null) return;
    event.preventDefault();
    if (press.current?.touch) return held();
    setCursor(cell);
    flag(cell);
  }

  function onKeyDown(event: TargetedKeyboardEvent<HTMLElement>) {
    const now = game.live();
    const cell = cellUnder(event.target);
    if (!now || cell === null || event.altKey || event.metaKey) return;
    let [row, col] = placeOf(now, cell);
    const [lastRow, lastCol] = [rowsOf(now) - 1, colsOf(now) - 1];
    const key = event.key.toLowerCase();
    if (event.ctrlKey && key !== 'home' && key !== 'end') return;
    if (key === 'arrowup') row = Math.max(row - 1, 0);
    else if (key === 'arrowdown') row = Math.min(row + 1, lastRow);
    else if (key === 'arrowleft') col = Math.max(col - 1, 0);
    else if (key === 'arrowright') col = Math.min(col + 1, lastCol);
    else if (key === 'home') [row, col] = [event.ctrlKey ? 0 : row, 0];
    else if (key === 'end') [row, col] = [event.ctrlKey ? lastRow : row, lastCol];
    else if (key === 'enter' || key === ' ' || key === 'd' || key === 'f') {
      event.preventDefault();
      if (event.repeat) return;
      if (key === 'f') flag(cell);
      else dig(cell);
      return;
    } else return;
    event.preventDefault();
    const next = cellAt(now, row, col);
    if (next === cell) return;
    focusNext.current = true;
    setCursor(next);
  }

  function playAgain() {
    focusNext.current = true;
    game.deal();
  }

  const size = state?.size ?? 'small';
  const wrong = state && lost ? state.flags.filter((f, c) => f && !state.mines[c]).length : 0;
  const choice = <Size game={game} current={size} />;

  return (
    <Frame
      title="Minesweeper"
      class={`minesweeper ${state ? `on ${size}` : ''}`}
      game={game}
      settings={choice}
    >
      <div class="board" data-result={result}>
        {result === 'won' ? (
          <End result="won" heading="The field is clear!" stats={game.stats} onAgain={playAgain}>
            You found all {state!.mines.filter(Boolean).length} mines in {count(state!.moves, 'move')}.
          </End>
        ) : (
          <>
            <div class="field">
              <div class="sheet" data-mode={mode}>
                <div class="pan" ref={pan} onScroll={onScroll}>
                  {state ? (
                    <div
                      class="cells"
                      role="grid"
                      aria-label={`${SIZE_NAMES[size]} field, ${rowsOf(state)} rows and ${colsOf(state)} columns`}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerCancel={onPointerCancel}
                      onPointerUp={() => clearTimeout(hold.current)}
                      onClick={onClick}
                      onContextMenu={onContextMenu}
                      onKeyDown={onKeyDown}
                    >
                      {Array.from({ length: rowsOf(state) }, (_, row) => (
                        <div class="row" role="row" key={row}>
                          {Array.from({ length: colsOf(state) }, (_, col) => {
                            const cell = cellAt(state, row, col);
                            const look = lookOf(state, cell, lost);
                            return (
                              <Cell
                                key={cell}
                                cell={cell}
                                row={row}
                                col={col}
                                look={look}
                                near={look === 'open' ? near![cell]! : 0}
                                tab={cell === cursor}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div class="cells blank" />
                  )}
                </div>
              </div>
              <div class="track" ref={track} aria-hidden="true">
                <i />
              </div>
            </div>

            {lost ? (
              <End result="lost" heading="Boom! That was a mine." stats={game.stats} onAgain={playAgain}>
                {wrong > 0
                  ? `${count(wrong, 'flag was', 'flags were')} wrong, marked with a cross.`
                  : 'Every mine is now uncovered.'}
              </End>
            ) : (
              <div class="controls">
                <LevelButton name="Size" value={SIZE_NAMES[size]}>
                  {choice}
                </LevelButton>
                <p class="left">
                  <small>Mines left</small> <strong>{state ? minesLeft(state) : ''}</strong>
                </p>
                <div class="switch" role="radiogroup" aria-label="What a tap does">
                  {(['dig', 'flag'] as const).map((value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="mode"
                        checked={mode === value}
                        onChange={() => setMode(value)}
                      />
                      <svg viewBox="-27 -27 54 54" aria-hidden="true">
                        <use href={value === 'dig' ? '#field-spade' : '#field-flag'} />
                      </svg>
                      {value === 'dig' ? 'Dig' : 'Flag'}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Frame>
  );
}

const Size = ({ game, current }: { game: Game<MinesweeperState, Move>; current: MinesweeperSize }) => (
  <LevelChoice
    game={game}
    setting={SIZE}
    current={current}
    legend="How big is the field?"
    options={[
      { value: 'small', label: 'Small', note: '9 by 9 with 10 mines' },
      { value: 'medium', label: 'Medium', note: '16 by 16 with 40 mines' },
      { value: 'large', label: 'Large', note: '30 by 16 with 99 mines' },
    ]}
  />
);
