import type { TargetedMouseEvent } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { readChoice } from '../../table/Choice';
import End from '../../table/End';
import Frame from '../../table/Frame';
import { LevelButton, LevelChoice } from '../../table/Level';
import { useGame, type Change, type Game } from '../../table/useGame';
import { CLUES, conflicts, isSudokuState, sudoku, type Move, type SudokuLevel, type SudokuState } from './engine';
import './table.css';

const LEVEL: readonly [string, readonly SudokuLevel[], SudokuLevel] = [
  'sudoku:level',
  ['easy', 'medium', 'hard'],
  'easy',
];
const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const rowOf = (cell: number) => Math.floor(cell / 9);
const colOf = (cell: number) => cell % 9;
const boxOf = (cell: number) => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);
const together = (a: number, b: number) =>
  rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b);
const placeName = (cell: number) => `row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}`;

/** Where a new puzzle starts: the empty cell nearest the middle. */
function firstCell(s: SudokuState): number {
  const far = (cell: number) => Math.hypot(rowOf(cell) - 4, colOf(cell) - 4);
  return s.values.reduce((best, value, cell) => (!value && (best < 0 || far(cell) < far(best)) ? cell : best), -1);
}
/** The cell a move changed. A number that also cleared notes elsewhere comes first. */
function changedCell(before: SudokuState, after: SudokuState): number {
  const value = after.values.findIndex((v, cell) => v !== before.values[cell]);
  return value >= 0 ? value : after.notes.findIndex((n, cell) => n.join() !== before.notes[cell]!.join());
}

function describe(_: SudokuState, move: Move, after: SudokuState): string {
  const { cell } = move;
  if (move.type === 'clear') return `Erased ${placeName(cell)}.`;
  if (move.type === 'note') {
    return `Note ${move.value} ${after.notes[cell]!.includes(move.value) ? 'added' : 'removed'}.`;
  }
  const clash = conflicts(after).includes(cell) ? ` It clashes with another ${move.value}.` : '';
  const full = clash === '' && !after.values.includes(0) ? ' The grid is full, but some numbers clash.' : '';
  return `${move.value} in ${placeName(cell)}.${clash}${full}`;
}

export default function Table() {
  const [picked, setPicked] = useState(-1);
  const [noting, setNoting] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  /** Set when the picked cell should take the focus once it is drawn. */
  const focusNext = useRef(false);

  const game = useGame<SudokuState, Move>({
    slug: 'sudoku',
    engine: sudoku,
    isState: isSudokuState,
    options: () => ({ level: readChoice(...LEVEL) }),
    started: (s) => s.moves > 0,
    describe,
    undoStop: () => true,
    onChange,
  });
  const { state, result } = game;

  function onChange({ kind, before, after }: Change<SudokuState>) {
    if (kind === 'move') return;
    if (kind === 'undo') {
      const cell = changedCell(before!, after);
      if (cell >= 0) setPicked(cell);
      return;
    }
    setNoting(false);
    setPicked(firstCell(after));
  }

  useLayoutEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [picked, state]);

  const clashes = useMemo(() => new Set(state ? conflicts(state) : []), [state]);
  const mayChange = !!state && picked >= 0 && !state.givens[picked];
  const mayErase = mayChange && (!!state.values[picked] || state.notes[picked]!.length > 0);

  function enter(value: number, asNote = noting) {
    const now = game.live();
    if (!now || picked < 0) return;
    if (now.givens[picked]) game.say('That number belongs to the puzzle and stays.');
    else if (asNote && now.values[picked]) game.say('Erase the number first to make notes here.');
    else game.play({ type: asNote ? 'note' : 'set', cell: picked, value });
  }
  const erase = () => game.live() && picked >= 0 && game.play({ type: 'clear', cell: picked });

  function changeNoting() {
    setNoting(!noting);
    game.say(noting ? 'Notes off.' : 'Notes on.');
  }

  /** Keys are heard on the whole page, so none of them needs a click on the grid first. */
  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.getModifierState('AltGraph')) return;
    const at = event.target as Element;
    if (at.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    const now = game.live();
    if (!now || sudoku.result(now) !== 'playing') return;

    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        game.undo();
        return;
      }
    } else {
      // With Shift held the key names another sign, so the place on the keyboard counts.
      const digit = /^[1-9]$/.test(key) ? key : event.shiftKey ? /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1] : '';
      if (digit) {
        event.preventDefault();
        if (!event.repeat) enter(Number(digit), event.shiftKey || noting);
        return;
      }
      if (key === 'backspace' || key === 'delete' || key === '0') {
        event.preventDefault();
        erase();
        return;
      }
      if (key === 'n') {
        event.preventDefault();
        if (!event.repeat) changeNoting();
        return;
      }
    }
    move(event, at);
  }

  /** The arrows, and on the grid Home and End, choose another cell. */
  function move(event: KeyboardEvent, at: Element) {
    if (picked < 0 || event.metaKey || readingOn(at)) return;
    const onGrid = grid.current!.contains(at);
    let [row, col] = [rowOf(picked), colOf(picked)];
    if (onGrid && event.key === 'Home') [row, col] = [event.ctrlKey ? 0 : row, 0];
    else if (onGrid && event.key === 'End') [row, col] = [event.ctrlKey ? 8 : row, 8];
    else if (event.ctrlKey) return;
    else if (event.key === 'ArrowUp') row = Math.max(row - 1, 0);
    else if (event.key === 'ArrowDown') row = Math.min(row + 1, 8);
    else if (event.key === 'ArrowLeft') col = Math.max(col - 1, 0);
    else if (event.key === 'ArrowRight') col = Math.min(col + 1, 8);
    else return;
    event.preventDefault();
    const next = row * 9 + col;
    if (next === picked) grid.current!.querySelector<HTMLElement>('[tabindex="0"]')!.focus();
    else {
      focusNext.current = true;
      setPicked(next);
    }
  }

  /** True when the reader is below the table or has scrolled it away: the arrows then scroll. */
  function readingOn(at: Element): boolean {
    const table = grid.current!.closest('.table')!;
    if (!table.contains(at) && table.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING) return true;
    const { top, bottom, height } = grid.current!.getBoundingClientRect();
    return Math.min(bottom, innerHeight) - Math.max(top, 0) < Math.min(height, innerHeight) / 2;
  }

  const hear = useRef(onKey);
  hear.current = onKey;
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => hear.current(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function onGridClick(event: TargetedMouseEvent<HTMLElement>) {
    const cell = (event.target as Element).closest<HTMLElement>('[data-cell]');
    if (!cell || !game.live()) return;
    // Safari does not always do this for a tap.
    cell.focus({ preventScroll: true });
    setPicked(Number(cell.dataset.cell));
  }

  function playAgain() {
    focusNext.current = true;
    game.deal();
  }

  const same = state && picked >= 0 ? state.values[picked]! : 0;

  function square(cell: number) {
    const value = state?.values[cell] ?? 0;
    const given = !!state?.givens[cell];
    const notes = state?.notes[cell] ?? [];
    const clash = clashes.has(cell);
    const what = value
      ? `${value}${given ? ', given' : ''}${clash ? ', clashes' : ''}`
      : notes.length
        ? `empty, notes ${notes.join(', ')}`
        : 'empty';
    return (
      <div
        key={cell}
        class="cell"
        role="gridcell"
        tabIndex={cell === picked ? 0 : -1}
        aria-label={`Row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}, ${what}`}
        aria-selected={cell === picked}
        aria-readonly={given}
        data-cell={cell}
        data-given={given || undefined}
        data-clash={clash || undefined}
        data-tint={
          cell === picked ? 'picked' : same && value === same ? 'same' : picked >= 0 && together(cell, picked) ? 'near' : undefined
        }
      >
        {value ? (
          <b key={value}>{value}</b>
        ) : (
          notes.map((n) => (
            <i key={n} style={{ gridArea: `${Math.ceil(n / 3)} / ${((n - 1) % 3) + 1}` }}>
              {n}
            </i>
          ))
        )}
      </div>
    );
  }

  /** How many of a digit are still to be placed. */
  const left = (digit: number) => Math.max(0, 9 - (state?.values.filter((v) => v === digit).length ?? 9));
  const isDone = (digit: number) =>
    !!state && left(digit) === 0 && ![...clashes].some((cell) => state.values[cell] === digit);

  const level = state?.level ?? 'easy';
  const choice = <Level game={game} current={level} />;

  return (
    <Frame title="Sudoku" class="sudoku" game={game} settings={choice}>
      <div class="board" data-result={result}>
        {result === 'won' ? (
          <End result="won" heading="Every number found!" stats={game.stats} onAgain={playAgain}>
            You solved {level === 'easy' ? 'an' : 'a'} {level} puzzle.
          </End>
        ) : (
          <>
            <div class="sheet">
              <div ref={grid} class="cells" role="grid" aria-label="Sudoku grid" onClick={onGridClick}>
                {NINE.map((row) => (
                  <div class="row" role="row" key={row}>
                    {NINE.map((col) => square(row * 9 + col))}
                  </div>
                ))}
              </div>
            </div>

            {/* A press here leaves the focus where it was, so that Enter and Space cannot press the key again. */}
            <div class="pad" onMouseDown={(event) => (event.target as Element).closest('.key') && event.preventDefault()}>
              <LevelButton name="Level" value={LEVEL_NAMES[level]}>
                {choice}
              </LevelButton>
              <button type="button" class="key notes" aria-pressed={noting} onClick={changeNoting}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 20L5 15.5L16 4.5L19.5 8L8.5 19ZM13.5 7L17 10.5" />
                </svg>
                Notes <span aria-hidden="true">{noting ? 'on' : 'off'}</span>
              </button>
              {DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  class="key digit"
                  data-done={isDone(digit) || undefined}
                  aria-disabled={!mayChange}
                  onClick={() => enter(digit)}
                >
                  {noting && <span class="visually-hidden">Note </span>}
                  <b>{digit}</b>{' '}
                  {isDone(digit) ? (
                    <>
                      <span class="visually-hidden">all placed</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 12.5L10 17.5L19 7" />
                      </svg>
                    </>
                  ) : (
                    <small>{state ? `${left(digit)} left` : ''}</small>
                  )}
                </button>
              ))}
              <button type="button" class="key erase" aria-disabled={!mayErase} onClick={erase}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 19L3.5 13.5L13 4L20 11L12 19ZM8 9L15 16M7 19H20" />
                </svg>
                Erase
              </button>
            </div>
          </>
        )}
      </div>
    </Frame>
  );
}

const clues = (level: SudokuLevel) => `${CLUES[level][0]} to ${CLUES[level][1]} numbers to start with`;

const Level = ({ game, current }: { game: Game<SudokuState, Move>; current: SudokuLevel }) => (
  <LevelChoice
    game={game}
    setting={LEVEL}
    current={current}
    legend="How hard should it be?"
    options={[
      { value: 'easy', label: 'Easy', note: clues('easy') },
      { value: 'medium', label: 'Medium', note: clues('medium') },
      { value: 'hard', label: 'Hard', note: clues('hard') },
    ]}
  />
);
