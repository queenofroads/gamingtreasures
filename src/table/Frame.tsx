import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import Dialog from '../components/Dialog';
import type { Game } from './useGame';
import './table.css';

interface Props {
  title: string;
  /** Put on the outer element beside `table`, for the game's own styles. */
  class: string;
  game: Game<any, any>;
  /** Left out: no Settings. It is put in a dialog with a Done button, and made afresh each time that opens. */
  settings?: ComponentChildren;
  /** False for a game that cannot be started again, as with one word a day. */
  newGame?: boolean;
  /** True while New game and Undo must wait, as when a game finishes itself. */
  busy?: boolean;
  /** Asked at each press. While it is true New game, Undo and Settings do nothing. */
  dragging?: () => boolean;
  /** The board: one element with the class `board`. */
  children: ComponentChildren;
}

/** All that stands round a board. The page must have an element with the id `rules`. */
export default function Frame(props: Props) {
  const { title, game, settings, newGame = true, busy = false, dragging = () => false, children } = props;
  const [dialog, setDialog] = useState<{
    kind: 'new' | 'settings';
    opener: HTMLElement;
    round: number;
  } | null>(null);
  const open = (kind: 'new' | 'settings', opener: HTMLElement) =>
    setDialog({ kind, opener, round: game.round });
  const close = () => setDialog(null);

  function askForNewGame(opener: HTMLElement) {
    if (!game.live() || busy || dragging()) return;
    if (game.unfinished()) open('new', opener);
    else game.deal();
  }

  return (
    <section class={`table ${props.class}`} aria-label={title}>
      <div class="bar">
        <a class="tool back" href="/#games" aria-label="Back to games">
          <Icon d="M15 5L8 12L15 19" />
          <span>
            <span class="wide">Back to </span>
            <span class="narrow-cap">games</span>
          </span>
        </a>
        <h1>{title}</h1>
        {newGame && (
          <button type="button" class="tool" onClick={(e) => askForNewGame(e.currentTarget)}>
            <Icon d="M4 8H14V20H4ZM8 8V4H18V16H14" />
            <span>New game</span>
          </button>
        )}
        {game.offersUndo && (
          <button
            type="button"
            class="tool"
            aria-disabled={busy || !game.canUndo}
            onClick={() => !busy && !dragging() && game.undo()}
          >
            <Icon d="M9 5L4 10L9 15M4 10H14A5 5 0 0 1 14 20H10" />
            <span>Undo</span>
          </button>
        )}
        <a class="tool" href="#rules">
          <Icon d="M12 6C9 4 6 4 3 5V19C6 18 9 18 12 20C15 18 18 18 21 19V5C18 4 15 4 12 6ZM12 6V20" />
          <span>Rules</span>
        </a>
        {settings && (
          <button
            type="button"
            class="tool"
            onClick={(e) => !dragging() && open('settings', e.currentTarget)}
          >
            <Icon d="M4 7H11M17 7H20M14 4V10M4 17H7M13 17H20M10 14V20" />
            <span>Settings</span>
          </button>
        )}
      </div>

      {children}

      {game.notice && (
        <p class="notice" role="alert">
          {game.notice}
        </p>
      )}
      <p class="visually-hidden" role="status">
        {game.spoken}
      </p>

      {/* The question is about one unfinished game, and goes when that game ends or is replaced. */}
      {dialog?.kind === 'new' && dialog.round === game.round && game.result === 'playing' && (
        <Dialog title={game.words.question} opener={dialog.opener} onClose={close}>
          <div class="dialog-actions">
            <button
              type="button"
              class="button gold"
              onClick={() => {
                close();
                game.deal();
              }}
            >
              {game.words.confirm}
            </button>
            <button type="button" class="button plain" autofocus onClick={close}>
              Keep playing
            </button>
          </div>
        </Dialog>
      )}
      {dialog?.kind === 'settings' && (
        <Dialog title="Settings" opener={dialog.opener} onClose={close}>
          {settings}
          <div class="dialog-actions">
            <button type="button" class="button gold" onClick={close}>
              Done
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
