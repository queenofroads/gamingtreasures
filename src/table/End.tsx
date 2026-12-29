import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Stats } from '../lib/storage';
import type { Result } from './useGame';

interface Props {
  /** Opens the chest for 'won'. With people sharing one device, any winner is a win. */
  result: Exclude<Result, 'playing'>;
  heading: string;
  /** The detail, as words within a paragraph. */
  children?: ComponentChildren;
  stats: Stats | null;
  /** Pass `game.reopened` with `keepFinished`: a page that opens on a finished game leaves the focus alone. */
  quiet?: boolean;
  /** Left out: no Play again, as with one word a day. */
  onAgain?: () => void;
  /** A button of the game's own, such as Share, shown before the others. */
  action?: ComponentChildren;
}

const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** How a game ended. The page must include TableArt.astro, which holds the chest. */
export default function End({ result, heading, children, stats, quiet, onAgain, action }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Not the button, so a tap or key meant for the last card cannot start a new game.
  useEffect(() => {
    if (!quiet) title.current!.focus({ preventScroll: true });
  }, []);
  return (
    <div class="end" onClick={(event) => event.stopPropagation()}>
      <svg class="chest" viewBox="-60 -110 460 400" aria-hidden="true">
        {result === 'won' ? (
          <>
            <use class="chest-glow" href="#chest-glow" />
            <use class="chest-lid" href="#chest-lid" />
            <use href="#chest-inside" />
            <use class="chest-treasure" href="#chest-treasure" />
            <use href="#chest-body" />
          </>
        ) : (
          <>
            <use href="#chest-shut" />
            <use href="#chest-body" />
          </>
        )}
      </svg>
      <div>
        <h2 ref={title} tabIndex={-1}>
          {heading}
        </h2>
        <p>
          {children}
          {stats &&
            ` ${plural(stats.won, 'win', 'wins')} from ${plural(stats.played, 'game', 'games')} on this device.`}
        </p>
        <div class="end-actions">
          {action}
          {onAgain && (
            <button type="button" class="button gold" onClick={onAgain}>
              Play again
            </button>
          )}
          <a class="button plain" href="/#games">
            Try another
          </a>
        </div>
      </div>
    </div>
  );
}
