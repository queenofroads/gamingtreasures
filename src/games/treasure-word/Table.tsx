import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import End from '../../table/End';
import Frame from '../../table/Frame';
import Keyboard, { type KeyState } from '../../table/Keyboard';
import Mark from '../../table/Mark';
import { useGame } from '../../table/useGame';
import { untilMidnight } from './countdown';
import {
  dateOfDay,
  dayNumber,
  isTreasureWordState,
  marks,
  MAX_GUESSES,
  shareText,
  treasureWord,
  WORD_LENGTH,
  wordForDay,
  type Mark as MarkKind,
  type Move,
  type TreasureWordState,
} from './engine';
import { loadWords } from './wordList';
import './table.css';

const SAYS: Record<MarkKind, string> = {
  coin: 'right place',
  compass: 'elsewhere in the word',
  none: 'not in the word',
};
const today = () => dayNumber(new Date());
const saidMarks = (word: string, row: MarkKind[]) =>
  row.map((mark, i) => `${word[i]!.toUpperCase()} ${SAYS[mark]}`).join(', ');

/** The best that is known of each letter. */
function letterStates(s: TreasureWordState): Record<string, KeyState> {
  const best: Record<string, KeyState> = {};
  const worth = { none: 0, compass: 1, coin: 2 };
  marks(s).forEach((row, i) =>
    row.forEach((mark, j) => {
      const letter = s.guesses[i]![j]!;
      const old = best[letter];
      if (!old || worth[mark] > worth[old.mark]) best[letter] = { mark, says: SAYS[mark] };
    }),
  );
  return best;
}

export default function Table() {
  const [words, setWords] = useState<readonly string[]>([]);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [refusals, setRefusals] = useState(0);
  // The date and the minute, so that the countdown and midnight are drawn when they change.
  const [, setClock] = useState('');
  // The word being typed. Two keys can come between two drawings, so the ref is the truth.
  const typed = useRef('');
  const [draft, setDraft] = useState('');
  /** A word sent before the list arrived, to be checked as soon as it does. */
  const waiting = useRef(false);

  const write = (word: string) => {
    typed.current = word;
    waiting.current = false;
    setDraft(word);
    setMessage('');
  };

  const engine = useMemo(() => treasureWord(words), [words]);
  const game = useGame<TreasureWordState, Move>({
    slug: 'treasure-word',
    engine,
    isState: isTreasureWordState,
    options: () => ({ day: today() }),
    started: (s) => s.guesses.length > 0,
    keepFinished: true,
    outOfDate: (s) => s.day !== today(),
    describe: (_, { word }, after) => {
      const dug = `Dig ${after.guesses.length}, ${word}: ${saidMarks(word, marks(after).at(-1)!)}.`;
      return engine.result(after) === 'playing' ? `${dug} ${MAX_GUESSES - after.guesses.length} left.` : dug;
    },
    onChange: ({ kind, before, after }) => {
      // A half-typed word stays through another page's dig on the same day, and it is as good a
      // first guess at a new day's word. It goes when it was built on yesterday's marks.
      const fits = !before?.guesses.length || before.day === after.day;
      if (kind === 'move' || !fits || engine.result(after) !== 'playing') write('');
    },
  });
  const { state, result } = game;
  const over = result !== 'playing';

  /**
   * Brings today's word once the day has changed. A result on screen stays until the person
   * comes back to the page or asks. False when digs were lost, so what was typed is gone too.
   */
  function catchUp(returning = false): boolean {
    const s = game.live();
    if (!s || s.day === today()) return true;
    if (engine.result(s) !== 'playing' && !returning) return true;
    game.deal();
    if (!s.guesses.length) {
      game.say("It's a new day, with a new word.");
      return true;
    }
    setMessage("It's a new day, so there's a new word to find.");
    game.say("It's a new day, so there's a new word to find.");
    return false;
  }
  const latest = useRef(catchUp);
  latest.current = catchUp;

  useEffect(() => {
    // A page out of sight waits, so that it cannot give up a game another page has moved on.
    const look = (returning: boolean) => {
      if (document.visibilityState !== 'visible') return;
      latest.current(returning);
      const now = new Date();
      setClock(`${dayNumber(now)} ${now.getHours()}:${now.getMinutes()}`);
    };
    const back = () => look(true);
    const timer = setInterval(() => look(false), 1000);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
    };
  }, []);

  function load() {
    setFailed(false);
    loadWords().then(setWords, () => {
      setFailed(true);
      game.say("The word list didn't load, so digs can't be checked. Use Try again.");
    });
  }
  useEffect(load, []);
  // After the drawing that hands the list to the rules.
  useLayoutEffect(() => {
    if (words.length && waiting.current) dig();
  }, [words]);

  function refuse(text: string) {
    setMessage(text);
    setRefusals((n) => n + 1);
    game.say(text);
  }

  function dig() {
    if (!catchUp()) return;
    const word = typed.current;
    const s = game.live();
    if (!s || engine.result(s) !== 'playing') return;
    if (word.length < WORD_LENGTH) {
      refuse(`The word has ${WORD_LENGTH} letters. ${word ? `You have ${word.length}.` : 'Type one to dig.'}`);
    } else if (s.guesses.includes(word)) {
      refuse(`You have already dug with “${word}”. Try another.`);
    } else if (!words.length) {
      waiting.current = true;
      setMessage('Fetching the word list. Your word goes in as soon as it arrives.');
      if (!failed) game.say('Fetching the word list. Your word goes in as soon as it arrives.');
    } else if (!game.play({ type: 'guess', word })) {
      waiting.current = false;
      refuse(`We don't know “${word}”. It didn't cost you a dig.`);
    }
  }

  function type(letter: string) {
    if (!catchUp() || !game.live() || typed.current.length >= WORD_LENGTH) return;
    write(typed.current + letter);
    game.say(letter.toUpperCase());
  }
  function rubOut() {
    const gone = typed.current.at(-1);
    if (!gone) return;
    write(typed.current.slice(0, -1));
    game.say(`${gone.toUpperCase()} removed`);
  }

  const digs = state?.guesses.length ?? 0;
  const old = !!state && state.day !== today();
  const line = failed
    ? "The word list didn't load, so digs can't be checked."
    : message ||
      (!state ? '\u00a0' : digs ? `${MAX_GUESSES - digs} of ${MAX_GUESSES} digs left.` : 'Six letters lie buried here. Type a word and dig.');

  return (
    <Frame title="Treasure Word" class="treasure-word" game={game} newGame={false}>
      <div class="board" data-result={result}>
        <Pit state={state} draft={draft} over={over} refusals={refusals} />
        {over && state ? (
          <End
            quiet={game.reopened}
            result={result}
            heading={result === 'won' ? 'Treasure found!' : 'It stayed buried.'}
            stats={game.stats}
            action={
              <>
                <Share key={state.day} text={shareText(state, state.day)} say={game.say} />
                {old && (
                  <button type="button" class="button gold" onClick={game.deal}>
                    Dig for today's word
                  </button>
                )}
              </>
            }
          >
            The word was <strong>{wordForDay(state.day)}</strong>
            {result === 'won' && `, on dig ${digs} of\u00a0${MAX_GUESSES}`}.{' '}
            {old ? "Today's word is ready." : `The next one comes in ${untilMidnight(new Date())}.`}
          </End>
        ) : (
          <div class="side">
            <ul class="legend">
              <li>
                <Mark kind="coin" /> Right place
              </li>
              <li>
                <Mark kind="compass" /> Elsewhere
              </li>
              <li>
                <Mark kind="none" /> Not in it
              </li>
            </ul>
            <div class="message">
              <p>{line}</p>
              {failed && (
                <button type="button" onClick={load}>
                  Try again
                </button>
              )}
            </div>
            <Keyboard states={state ? letterStates(state) : {}} onLetter={type} onDelete={rubOut} onEnter={dig}>
              <button type="button" class="button plain" onClick={rubOut}>
                Rub out
              </button>
              <button type="button" class="button gold" onClick={dig}>
                Dig
              </button>
            </Keyboard>
          </div>
        )}
      </div>
    </Frame>
  );
}

interface PitProps {
  state: TreasureWordState | null;
  draft: string;
  over: boolean;
  /** Goes up with each word handed back. */
  refusals: number;
}

/** Seven layers of ground. Each guess digs one up, and the letters lie in it with their marks. */
function Pit({ state, draft, over, refusals }: PitProps) {
  const rows = state ? marks(state) : [];
  return (
    <div class="pit">
      <div class="surface">
        <svg viewBox="-24 -52 48 84" aria-hidden="true">
          <use href="#pit-cross" />
          <use href="#pit-shovel" />
        </svg>
        <p>{state ? dateOfDay(state.day, { weekday: 'long', year: undefined }) : '\u00a0'}</p>
      </div>
      <svg class="ground" viewBox="0 0 600 700" preserveAspectRatio="none" aria-hidden="true">
        <use href="#pit-ground" />
      </svg>
      <ol aria-label="Your digs">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const guess = state?.guesses[i];
          const current = !over && i === (state?.guesses.length ?? 0);
          const word = guess ?? (current ? draft : '');
          const refused = current && refusals > 0;
          return (
            <li key={i} data-row={guess ? 'dug' : current ? 'current' : 'deep'}>
              <span class="depth" aria-hidden="true">
                {i + 1}
              </span>
              <span class="visually-hidden">
                {guess
                  ? `${guess}: ${saidMarks(guess, rows[i]!)}`
                  : word
                    ? `Typing: ${[...word.toUpperCase()].join(' ')}`
                    : 'Not dug yet'}
              </span>
              {/* A new key starts the shake again. */}
              <span
                class="finds"
                key={refused ? refusals : 'calm'}
                data-refused={refused || undefined}
                aria-hidden="true"
              >
                {Array.from({ length: WORD_LENGTH }, (_, j) => {
                  const mark = guess && rows[i]![j];
                  return (
                    <span class="spot" key={j} data-mark={mark} style={{ '--i': j }}>
                      {word[j] && <b>{word[j]!.toUpperCase()}</b>}
                      {mark && <Mark kind={mark} />}
                    </span>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Copies the result, or shows it to be copied by hand when the browser refuses. */
function Share({ text, say }: { text: string; say: (text: string) => void }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'refused'>('no');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (copied === 'refused') box.current!.select();
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
      say('Your result is copied. It gives no letters away.');
    } catch {
      setCopied('refused');
    }
  }
  if (copied === 'refused') {
    return (
      <label class="by-hand">
        Your browser won't let us copy it, so please copy it from here:
        <textarea ref={box} readOnly rows={text.split('\n').length} value={text} />
      </label>
    );
  }
  return (
    <button type="button" class="button gold" onClick={copy}>
      {copied === 'yes' ? 'Copied' : 'Share result'}
    </button>
  );
}
