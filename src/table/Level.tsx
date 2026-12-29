/** The size or level of a game: a button on the table that names it, and the choice it opens. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import Dialog from '../components/Dialog';
import Choice, { useChoice } from './Choice';
import type { Game } from './useGame';
import './level.css';

interface ChoiceProps<T extends string> {
  game: Game<any, any>;
  /** As for `useChoice`: where the choice is kept, what is allowed and what is used at first. */
  setting: readonly [string, readonly T[], T];
  /** What the game on the table has. */
  current: T;
  legend: string;
  options: readonly { value: T; label: string; note: string }[];
}

/** Changes an untouched or finished game at once. A game in progress is left alone unless asked. */
export function LevelChoice<T extends string>({ game, setting, current, legend, options }: ChoiceProps<T>) {
  const [chosen, setChosen] = useChoice(...setting);
  const busy = game.unfinished();
  const label = options.find((o) => o.value === chosen)!.label.toLowerCase();
  return (
    <>
      <Choice
        legend={legend}
        options={options}
        value={chosen}
        onChange={(value) => {
          setChosen(value);
          if (!game.unfinished()) game.deal();
        }}
      />
      <p aria-live="polite">
        {!busy
          ? 'The table changes as soon as you choose.'
          : chosen === current
            ? 'This is the game you are playing.'
            : 'You can finish the game you are playing. This starts with the next one.'}
      </p>
      {busy && chosen !== current && (
        <button
          type="button"
          class="button plain level-now"
          onClick={(event) => {
            event.currentTarget.closest('dialog')!.close();
            game.deal();
          }}
        >
          Bury this game and start {label} now
        </button>
      )}
    </>
  );
}

interface ButtonProps {
  /** What is chosen, such as "Size". */
  name: string;
  /** The one on the table. */
  value: string;
  /** The choice, put in a dialog. */
  children: ComponentChildren;
}

export function LevelButton({ name, value, children }: ButtonProps) {
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const close = () => setOpener(null);
  return (
    <>
      <button type="button" class="level" aria-haspopup="dialog" onClick={(e) => setOpener(e.currentTarget)}>
        <small>{name}</small> <strong>{value}</strong>
        <svg viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1.5 1.5L6 6L10.5 1.5" />
        </svg>
      </button>
      {opener && (
        <Dialog title={name} opener={opener} onClose={close}>
          {children}
          <div class="dialog-actions">
            <button type="button" class="button gold" onClick={close}>
              Done
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
