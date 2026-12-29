import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWERS } from '../../src/games/treasure-word/answers';
import {
  dateOfDay,
  dayNumber,
  isTreasureWordState,
  markGuess,
  marks,
  MAX_GUESSES,
  shareText,
  treasureWord,
  wordForDay,
  type Move,
  type TreasureWordState,
} from '../../src/games/treasure-word/engine';
import { WORDS } from '../../src/games/treasure-word/words';
import { createRandom } from '../../src/lib/random';

/** Words that must never be accepted, written in ROT13 so the source does not spell them out. */
const DENIED = `
  penpxn cbbirf cbaprf cbaprq cbaprl abaprf abbxvr fgvssl fchaxl fynttl
  onyyfl obavat pbpxrq fpebgn ihyinf ihyiny ihyine cravyr tbanqf ulzraf
  pbaqbz sbaqyr tebcre rerpgf obbatn ovatuv obuhax ynfpne zrfgrr zhfgrr
  zrgvsf wrjvrf cnlavz anaprf zbatbf uhaxrl uhaxvr cflpub fpuvmb whaxvr
  enaqvr qlxbaf qlxvre ohsgvr enatnf pubpxb pubpbf sybbfl uvzobf gbggvr
  zhagre jrravr jvravr gjvaxf jbbqvr gbbyvr oybjvr obaxrq cunyyv cravyy
  cravny obyyvk onjqel obeqry qbkvrf chffyl ghfuvr yrpurq yrpurf fzbhpu
  fzbhfr betvnf betvnp
  wrjvat xnsvef grfgvf nefvat enhapu cevncv erpgny onqnff nefvre nefvab
  onaghf obfpur ohpxen ohfujn pubpub pubybf pbbmrf pbbgpu phaqhz qvxvre
  qbbqbb qbhpur pybnpn preivk nerbyn sntvaf synghf sbhgen sbhger sbbgen
  shaqvr tnqwrf tnhwrf tbetvb tbetvn tnvwva tvzcrq tvccrq tvccre tvccbf
  tvgnab tvgnan tbvrfg sevtrf svtwnz shgmrq shgmrf thafry urvavr ubggvr
  vaprfg wnkvrf wnmmob wrzvzn wbpxbf yvovqb yvatnz yvatnf yhrgvp urecrf
  ynovhz wvyyrg znzzvr znzvrf znzmre zbzmre zbzfre znzznr zrnghf zbssvr
  zbatbr zbatrq zbbyrl zhgunf anabbx aryyvr ahovyr ahgwbo ahggre alzcun
  cnvavz cnxrun cnyntv cncvfz cncvfu cncvfg cnguvp crrvat craavf cujbnu
  cujbne cvqqyr cvaxbf zmhath cvfurq cvfure cvfurf cbrcby cbatbf cbbvat
  cbburq cbbgrq cbbapr cbcrel cbcvfu chanav cltnyf dhrnaf erqyrt ebbsvr
  ehzcbf evgneq funegf fuzbpx fuzhpx fubhfr fxbyyl fjvirq fjvirf fghqyl
  gnhvjv gbyyvr ghfurf gjrexf gvgzna gvgzra genzcl ghccrq hgrehf irarel
  jnmbbf jrrjrr jrrvat jvyyrl jvabrf mnzobf mvtnaf
  wnpxfl pubynf tbbyrl zreqrf jvqqyr fpuvml tvnbhe wrffvr rssvat ontavb
  pnyyrg dhrlaf dhrral srgvpu pbbgre tnlqne qvcfbf abbare
`
  .trim()
  .split(/\s+/)
  .map((w) => w.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)));

const engine = treasureWord(WORDS);
const guess = (word: string): Move => ({ type: 'guess', word });
const deal = (day = 1) => engine.create(0, { day });
const play = (s: TreasureWordState, ...words: string[]) =>
  words.reduce((state, w) => engine.apply(state, guess(w)), s);
const answer = wordForDay(1);
const wrong = WORDS.filter((w) => w !== answer).slice(0, MAX_GUESSES);
const illegal = (s: TreasureWordState, m: Move) => expect(engine.apply(s, m)).toBe(s);
const code = (g: string, a: string) =>
  markGuess(g, a)
    .map((m) => ({ coin: 'C', compass: 'O', none: '.' })[m])
    .join('');

describe('lists', () => {
  it('has at least 400 different six-letter answers, all allowed', () => {
    const allowed = new Set(WORDS);
    expect(ANSWERS.length).toBeGreaterThanOrEqual(400);
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length);
    expect(ANSWERS.filter((w) => !allowed.has(w))).toEqual([]);
  });

  it('allows only six small letters, none twice', () => {
    expect(WORDS.filter((w) => !/^[a-z]{6}$/.test(w))).toEqual([]);
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(WORDS.length).toBeGreaterThan(20_000);
  });

  it('allows no slurs or sexual slang', () => {
    const allowed = new Set(WORDS);
    expect(DENIED.filter((w) => allowed.has(w))).toEqual([]);
  });

  it('is not in alphabetical order', () => {
    expect([...ANSWERS].sort()).not.toEqual([...ANSWERS]);
  });
});

describe('dayNumber', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('counts local calendar days from 1 January 2027', () => {
    expect(dayNumber(new Date(2027, 0, 1))).toBe(1);
    expect(dayNumber(new Date(2027, 0, 1, 23, 59, 59))).toBe(1);
    expect(dayNumber(new Date(2027, 0, 2))).toBe(2);
    expect(dayNumber(new Date(2026, 11, 31, 23, 59))).toBe(0);
    expect(dayNumber(new Date(2028, 0, 1))).toBe(366);
    expect(dayNumber(new Date(2028, 2, 1))).toBe(366 + 60);
  });

  it.each(['Europe/London', 'America/Havana', 'America/Santiago', 'Australia/Lord_Howe', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
    'never skips or repeats a day in %s',
    (zone) => {
      vi.stubEnv('TZ', zone);
      for (let i = 0; i < 1100; i++) {
        for (const hour of [0, 12, 23]) {
          expect(dayNumber(new Date(2027, 0, 1 + i, hour, 30))).toBe(i + 1);
        }
      }
    },
  );
});

describe('wordForDay', () => {
  it('goes through every answer before repeating', () => {
    const cycle = ANSWERS.map((_, i) => wordForDay(i + 1));
    expect(cycle).toEqual([...ANSWERS]);
    expect(wordForDay(ANSWERS.length + 1)).toBe(ANSWERS[0]);
  });

  it('works for days before the first', () => {
    expect(wordForDay(0)).toBe(ANSWERS.at(-1));
    expect(wordForDay(-ANSWERS.length)).toBe(ANSWERS.at(-1));
    expect(ANSWERS).toContain(wordForDay(-100_000));
  });
});

describe('marks', () => {
  it.each([
    ['planet', 'planet', 'CCCCCC'],
    ['bbbbbb', 'planet', '......'],
    ['tenalp', 'planet', 'OOOOOO'],
    ['eexxxx', 'planet', 'O.....'],
    ['eeeeee', 'planet', '....C.'],
    ['lxlxxx', 'pillow', 'O.C...'],
    ['lxllxx', 'pillow', '..CC..'],
    ['ppxxxx', 'copper', 'OO....'],
    ['pppxxx', 'copper', 'O.C...'],
  ])('marks %s against %s as %s', (g, a, expected) => {
    expect(code(g, a)).toBe(expected);
  });

  it('marks each guess in a game', () => {
    const s = play(deal(), wrong[0]!, answer);
    expect(marks(s)).toEqual([markGuess(wrong[0]!, answer), markGuess(answer, answer)]);
  });
});

describe('play', () => {
  it('saves only the day and the guesses', () => {
    expect(deal(12)).toEqual({ day: 12, guesses: [] });
    expect(JSON.stringify(play(deal(), wrong[0]!))).not.toContain(answer);
  });

  it.each([undefined, null, {}, { day: '2' }, { day: 1.5 }, { day: NaN }, { day: Infinity }])(
    'will not guess the day when the options are %j',
    (options) => {
      expect(() => engine.create(1, options)).toThrow(/whole number/);
    },
  );

  it.each(['zzzzzz', 'cat', 'PLANET', 'planets', ''])('refuses %j', (word) => {
    illegal(deal(), guess(word));
  });

  it('refuses the same word twice', () => {
    illegal(play(deal(), wrong[0]!), guess(wrong[0]!));
  });

  it('is won on the right word, then stops', () => {
    const s = play(deal(), answer);
    expect(engine.result(s)).toBe('won');
    expect(engine.legalMoves(s)).toEqual([]);
    illegal(s, guess(wrong[0]!));
  });

  it('is lost after seven wrong words', () => {
    expect(MAX_GUESSES).toBe(7);
    const six = play(deal(), ...wrong.slice(0, 6));
    expect(engine.result(six)).toBe('playing');
    expect(engine.result(play(six, answer))).toBe('won');
    const seven = play(six, wrong[6]!);
    expect(engine.result(seven)).toBe('lost');
    illegal(seven, guess(answer));
  });

  it('lists every allowed word not yet tried', () => {
    const s = play(deal(), wrong[0]!);
    const moves = engine.legalMoves(s);
    expect(moves).toHaveLength(WORDS.length - 1);
    expect(moves.some((m) => m.word === wrong[0])).toBe(false);
  });

  it('keeps legalMoves and apply in agreement and every state valid', () => {
    const small = [...ANSWERS.slice(0, 12)];
    const little = treasureWord(small);
    for (let seed = 1; seed <= 200; seed++) {
      const random = createRandom(seed);
      let s = little.create(seed, { day: 1 + (seed % 12) });
      for (;;) {
        const moves = little.legalMoves(s);
        expect(moves).toEqual(small.map(guess).filter((m) => little.apply(s, m) !== s));
        expect(isTreasureWordState(JSON.parse(JSON.stringify(s)))).toBe(true);
        if (!moves.length) break;
        const before = JSON.stringify(s);
        const next = little.apply(s, moves[Math.floor(random() * moves.length)]!);
        expect(JSON.stringify(s)).toBe(before);
        s = next;
      }
      expect(little.result(s)).not.toBe('playing');
    }
  });
});

describe('shareText', () => {
  const s = play(deal(), wrong[0]!, answer);

  it('shows the date, the outcome and one row of marks per guess', () => {
    const lines = shareText(s, 1).split('\n');
    expect(lines.slice(0, 2)).toEqual(['Treasure Word, 1 January 2027', 'Found on dig 2 of 7']);
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe('\u25CF \u25CF \u25CF \u25CF \u25CF \u25CF');
    expect(lines[2]!.split(' ')).toHaveLength(6);
  });

  it('says when the word was not found', () => {
    expect(shareText(play(deal(), ...wrong), 1).split('\n')[1]).toBe('Still buried after 7 digs');
  });

  it('never reveals letters', () => {
    const rows = shareText(play(deal(), ...wrong), 1).split('\n').slice(2).join('');
    expect(rows).not.toMatch(/[a-z0-9]/i);
  });

  it('uses no emoji, which some devices cannot draw', () => {
    expect(shareText(play(deal(), ...wrong), 1)).not.toMatch(/\p{Emoji_Presentation}/u);
    expect(shareText(s, 1)).not.toMatch(/\p{Emoji_Presentation}/u);
  });
});

describe('dateOfDay', () => {
  it('names the date that has the number, before and after the first', () => {
    for (const date of [new Date(2026, 11, 28), new Date(2027, 0, 1), new Date(2028, 1, 29)]) {
      expect(dateOfDay(dayNumber(date))).toBe(
        date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
      );
    }
  });
});

describe('isTreasureWordState', () => {
  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (v) => {
    expect(isTreasureWordState(v)).toBe(false);
  });

  it.each<[string, unknown]>([
    ['a day as text', { day: '1', guesses: [] }],
    ['a fractional day', { day: 1.5, guesses: [] }],
    ['no guesses', { day: 1 }],
    ['a hole', { day: 1, guesses: new Array(2) }],
    ['a short guess', { day: 1, guesses: ['cat'] }],
    ['a capital', { day: 1, guesses: ['Planet'] }],
    ['a repeat', { day: 1, guesses: [wrong[0], wrong[0]] }],
    ['eight guesses', { day: 1, guesses: WORDS.filter((w) => w !== answer).slice(0, 8) }],
    ['a guess after the answer', { day: 1, guesses: [answer, wrong[0]] }],
  ])('rejects %s', (_, value) => {
    expect(isTreasureWordState(value)).toBe(false);
  });

  it('keeps a game whose guesses have since left the word list', () => {
    expect(isTreasureWordState({ day: 1, guesses: ['qqqqqq'] })).toBe(true);
  });
});
