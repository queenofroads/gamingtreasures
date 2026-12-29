import End from '../../table/End';
import Frame from '../../table/Frame';
import Keyboard, { type KeyState } from '../../table/Keyboard';
import { useGame } from '../../table/useGame';
import {
  hangman,
  isHangmanState,
  maskedWord,
  MAX_WRONG,
  wrongGuesses,
  type HangmanState,
  type Move,
} from './engine';
import { noteWord, recentWords } from './recent';
import './table.css';

const left = (s: HangmanState) => MAX_WRONG - wrongGuesses(s).length;
const missesLeft = (n: number) => `${n} ${n === 1 ? 'miss' : 'misses'} left`;
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** The word as it is heard: "blank, A, blank, space, F, blank". */
const heard = (s: HangmanState) =>
  maskedWord(s)
    .map((c) => (c === ' ' ? 'space' : (c?.toUpperCase() ?? 'blank')))
    .join(', ');

function describe(_: HangmanState, { letter }: Move, after: HangmanState) {
  const name = letter.toUpperCase();
  const times = [...after.word].filter((c) => c === letter).length;
  if (!times) return `No ${name}. ${missesLeft(left(after))}.`;
  return `${name} is in ${times === 1 ? 'one place' : `${times} places`}. ${heard(after)}.`;
}

export default function Table() {
  const game = useGame<HangmanState, Move>({
    slug: 'hangman',
    engine: hangman,
    isState: isHangmanState,
    options: () => ({ recent: recentWords() }),
    started: (s) => s.guesses.length > 0,
    describe,
    onChange: ({ kind, before, after }) => {
      if (kind === 'move' && !before?.guesses.length) noteWord(after.word);
    },
  });
  const { state, result } = game;
  const over = result !== 'playing';
  const misses = state ? wrongGuesses(state).length : 0;

  const states: Record<string, KeyState> = {};
  for (const l of state?.guesses ?? []) {
    states[l] = state!.word.includes(l)
      ? { mark: 'coin', says: 'in the word' }
      : { mark: 'none', says: 'not in the word' };
  }

  function guess(letter: string) {
    if (game.play({ type: 'guess', letter })) return;
    if (game.live()?.guesses.includes(letter)) game.say(`You have tried ${letter.toUpperCase()}.`);
  }

  return (
    <Frame title="Hangman" class="hangman" game={game}>
      <div class="board" data-result={result}>
        <Raft misses={misses} lost={result === 'lost'} />
        <div class="side">
          <div class="clue">
            <p class="category">{state?.category ?? '\u00a0'}</p>
            <p class="left">
              <span class="rings" aria-hidden="true">
                {Array.from({ length: MAX_WRONG }, (_, i) => (
                  <svg key={i} viewBox="-18 -18 36 36" data-gone={i >= MAX_WRONG - misses || undefined}>
                    <use href="#life-ring" />
                  </svg>
                ))}
              </span>
              {missesLeft(MAX_WRONG - misses)}
            </p>
          </div>
          <Word key={game.round} state={state} over={over} />
          {over && state ? (
            <End
              result={result}
              heading={result === 'won' ? 'The raft is safe!' : 'The raft went under.'}
              stats={game.stats}
              onAgain={game.deal}
            >
              {result === 'won'
                ? `${capital(state.word)} it is, with ${missesLeft(left(state))}.`
                : `The sailor is swimming ashore. The answer was “${state.word}”.`}
            </End>
          ) : (
            <Keyboard
              states={states}
              onLetter={guess}
              spent={(letter) => !!state?.guesses.includes(letter)}
            />
          )}
        </div>
      </div>
    </Frame>
  );
}

/** Each letter on a card, as on the cover. Letters not yet found are not in the page at all. */
function Word({ state, over }: { state: HangmanState | null; over: boolean }) {
  if (!state) return <div class="word" />;
  const shown = maskedWord(state);
  let next = 0;
  return (
    <div class="word">
      <span class="visually-hidden">{over ? state.word : `The word: ${heard(state)}`}</span>
      {state.word.split(' ').map((part, i) => {
        const from = next;
        next += part.length + 1;
        return (
          <span class="part" key={i} aria-hidden="true">
            {[...part].map((letter, j) => {
              const known = shown[from + j];
              return (
                <span key={j} class="letter" data-up={known ? 'true' : over ? 'missed' : 'false'}>
                  {known || over ? letter.toUpperCase() : ''}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
}

/** Goes down a little with every miss. The words beside it say the same. */
function Raft({ misses, lost }: { misses: number; lost: boolean }) {
  return (
    <svg
      class="raft"
      data-misses={misses}
      viewBox="0 -36 320 292"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <use href="#raft-sky" />
      <use href="#raft-sea-far" />
      <g class="sinking">
        <use href="#raft-mast" />
        {!lost && <use href="#raft-sailor" x="118" y="146" />}
        <use href="#raft-logs" />
      </g>
      <use href="#raft-sea-near" />
      <use href="#raft-deep" />
      <use href="#raft-foam" />
      {lost && <use class="swimmer" href="#raft-ring" x="238" y="196" />}
    </svg>
  );
}
