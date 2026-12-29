import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import Mark from './Mark';
import './keyboard.css';

export interface KeyState {
  mark: 'coin' | 'compass' | 'none';
  /** What a screen reader adds to the letter, such as "not in the word". */
  says: string;
}

interface Props {
  /** Letters without a state have not been tried. */
  states: Partial<Record<string, KeyState>>;
  onLetter: (letter: string) => void;
  /** Left out: Backspace does nothing. */
  onDelete?: () => void;
  /** Left out: Enter does nothing. */
  onEnter?: () => void;
  /** True for letters that cannot be tried again. */
  spent?: (letter: string) => boolean;
  /** Keys of the game's own, in a row below the letters. */
  children?: ComponentChildren;
}

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

/** Letters to tap, which also follows a real keyboard for as long as it is on the page. */
export default function Keyboard(props: Props) {
  const { states, onLetter, spent, children } = props;
  const latest = useRef(props);
  latest.current = props;

  // In place as soon as the keys are on the page, so that quick typing is not lost.
  useLayoutEffect(() => {
    // True after a letter until the focus moves. Enter then ends the word, even with a button in
    // focus. Otherwise Enter belongs to that button.
    let typing = false;
    const stop = () => {
      typing = false;
    };

    const press = (event: KeyboardEvent) => {
      const { onLetter, onDelete, onEnter } = latest.current;
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.getModifierState('AltGraph') || document.querySelector('dialog[open]')) return;
      const at = event.target instanceof HTMLElement ? event.target : null;
      if (at?.closest('input, textarea, select, [contenteditable]')) return;

      if (/^[a-z]$/i.test(event.key)) {
        if (event.repeat) return;
        typing = true;
        onLetter(event.key.toLowerCase());
      } else if (event.key === 'Backspace' && onDelete) {
        event.preventDefault();
        typing = true;
        onDelete();
      } else if (event.key === 'Enter' && onEnter && !event.repeat) {
        if (!typing && at?.closest('a, button, summary')) return;
        event.preventDefault();
        onEnter();
      }
    };
    window.addEventListener('keydown', press);
    document.addEventListener('focusin', stop);
    return () => {
      window.removeEventListener('keydown', press);
      document.removeEventListener('focusin', stop);
    };
  }, []);

  return (
    // A tap leaves the focus where it was, so a later Enter or Space cannot press the letter again.
    <div class="keyboard" role="group" aria-label="Letters" onMouseDown={(e) => e.preventDefault()}>
      {ROWS.map((row) => (
        <div class="key-row" key={row}>
          {[...row].map((letter) => {
            const state = states[letter];
            return (
              <button
                key={letter}
                type="button"
                class="key"
                data-key={letter}
                data-mark={state?.mark}
                aria-label={state ? `${letter.toUpperCase()}, ${state.says}` : letter.toUpperCase()}
                aria-disabled={spent?.(letter) || undefined}
                onClick={() => onLetter(letter)}
              >
                <span>
                  {letter.toUpperCase()}
                  {state && state.mark !== 'none' && <Mark kind={state.mark} />}
                </span>
              </button>
            );
          })}
        </div>
      ))}
      {children && <div class="key-row key-more">{children}</div>}
    </div>
  );
}
