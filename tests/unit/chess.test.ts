import { describe, expect, it, vi } from 'vitest';
import { chooseMove } from '../../src/games/chess/bot';
import {
  chess,
  endReason,
  inCheck,
  isChessState,
  lastMove,
  moveName,
  movesFrom,
  squareName,
  stateFromFen,
  takeBack,
  viewFor,
  type ChessMove,
  type ChessState,
  type Promotion,
  type Seat,
} from '../../src/games/chess/engine';
import { Position } from '../../src/games/chess/position';
import type { BotLevel } from '../../src/games/types';
import { createRandom } from '../../src/lib/random';

const start = (white: Seat = 0) => chess.create(1, { first: white });
const at = (name: string) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);
/** 'e2e4', or 'e7e8q' to promote. */
const move = (text: string): ChessMove => ({
  from: at(text.slice(0, 2)),
  to: at(text.slice(2, 4)),
  ...(text[4] && { promotion: text[4] as Promotion }),
});
const play = (s: ChessState, moves: string) =>
  moves.split(' ').reduce((state, text) => {
    const next = chess.apply(state, move(text));
    if (next === state) throw new Error(`${text} refused`);
    return next;
  }, s);
const illegal = (s: ChessState, text: string) => expect(chess.apply(s, move(text))).toBe(s);
const targets = (s: ChessState, from: string) => movesFrom(s, at(from)).map((m) => squareName(m.to)).sort();
const pieceAt = (s: ChessState, name: string) => s.board[at(name)];

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const DRAW = { winners: [] };

describe('start', () => {
  it('has the pieces in place, White at the bottom', () => {
    expect(start().board).toBe('rnbqkbnr' + 'pppppppp' + '.'.repeat(32) + 'PPPPPPPP' + 'RNBQKBNR');
    expect(start()).toEqual(stateFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
  });

  it('gives White and the first move to the chosen seat', () => {
    expect(chess.turn(start(0))).toBe(0);
    expect(chess.turn(start(1))).toBe(1);
    expect(chess.turn(play(start(1), 'e2e4'))).toBe(0);
    for (const options of [undefined, null, {}, 1, { first: 2 }]) {
      expect(chess.create(1, options).white).toBe(0);
    }
  });
});

describe('move counts', () => {
  const count = (s: ChessState, depth: number): number => {
    const moves = chess.legalMoves(s);
    if (depth === 1) return moves.length;
    return moves.reduce((sum, m) => sum + count(chess.apply(s, m), depth - 1), 0);
  };

  it.each<[string, string, number[]]>([
    ['the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', [20, 400, 8902, 197281]],
    [
      'castling and pins',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -',
      [48, 2039, 97862],
    ],
    ['en passant along a rank', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', [14, 191, 2812, 43238]],
    [
      'promotions under check',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -',
      [6, 264, 9467],
    ],
    ['a promotion with a capture', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -', [44, 1486, 62379]],
  ])('are right for %s', (_, fen, counts) => {
    const s = stateFromFen(fen);
    expect(counts.map((_, i) => count(s, i + 1))).toEqual(counts);
  }, 60_000);
});

describe('check', () => {
  it('must be answered', () => {
    const s = stateFromFen('4k3/8/8/8/4r3/8/3P4/4K2R w K -');
    expect(inCheck(s)).toBe(true);
    expect(inCheck(start())).toBe(false);
    illegal(s, 'd2d3');
    expect(targets(s, 'e1')).toEqual(['d1', 'f1', 'f2']);
  });

  it('cannot be walked into, and a pinned piece stays', () => {
    const s = stateFromFen('4r2k/8/8/8/8/8/4N3/4K3 w - -');
    expect(targets(s, 'e2')).toEqual([]);
    illegal(stateFromFen('3r3k/8/8/8/8/8/8/4K3 w - -'), 'e1d1');
  });
});

describe('castling', () => {
  const OPEN = 'r3k2r/8/8/8/8/8/8/R3K2R';

  it('moves the king two squares and the rook beside it', () => {
    const s = stateFromFen(`${OPEN} w KQkq -`);
    const short = play(s, 'e1g1');
    expect(short.board.slice(56)).toBe('R....RK.');
    expect(short.castling).toBe('kq');
    expect(play(s, 'e1c1').board.slice(56)).toBe('..KR...R');
    expect(play(stateFromFen(`${OPEN} b KQkq -`), 'e8g8').board.slice(0, 8)).toBe('r....rk.');
    expect(play(stateFromFen(`${OPEN} b KQkq -`), 'e8c8').board.slice(0, 8)).toBe('..kr...r');
  });

  it.each([
    ['out of check', '4k3/8/8/8/4r3/8/8/R3K2R w KQ -', 'e1g1'],
    ['through check', '4k3/8/8/8/5r2/8/8/R3K2R w KQ -', 'e1g1'],
    ['into check', '4k3/8/8/8/6r1/8/8/R3K2R w KQ -', 'e1g1'],
    ['through check on the long side', '4k3/8/8/8/3r4/8/8/R3K2R w KQ -', 'e1c1'],
    ['into check on the long side', '4k3/8/8/8/2r5/8/8/R3K2R w KQ -', 'e1c1'],
    ['past a pawn that covers a square', '4k3/8/8/8/8/8/6p1/R3K2R w KQ -', 'e1g1'],
    ['over a piece', '4k3/8/8/8/8/8/8/RN2K1NR w KQ -', 'e1c1'],
    ['without the right to', '4k3/8/8/8/8/8/8/R3K2R w Q -', 'e1g1'],
  ])('is refused %s', (_, fen, text) => {
    illegal(stateFromFen(fen), text);
  });

  it('is allowed while only the rook passes an attacked square', () => {
    expect(targets(stateFromFen('4k3/8/8/8/1r6/8/8/R3K3 w Q -'), 'e1')).toContain('c1');
    expect(targets(stateFromFen('4k3/8/8/8/r7/8/8/R3K3 w Q -'), 'e1')).toContain('c1');
  });

  it('is lost once the king or that rook has moved, even if it comes back', () => {
    const s = stateFromFen(`${OPEN} w KQkq -`);
    expect(play(s, 'e1e2 e8e7 e2e1 e7e8').castling).toBe('');
    const back = play(s, 'h1h2 a8a7 h2h1 a7a8');
    expect(back.castling).toBe('Qk');
    illegal(back, 'e1g1');
    expect(play(back, 'e1c1').board.slice(56)).toBe('..KR...R');
  });

  it('is lost when the rook is taken', () => {
    expect(play(stateFromFen(`${OPEN} w KQkq -`), 'h1h8').castling).toBe('Qq');
    const s = play(stateFromFen('4k2r/8/8/8/8/6n1/8/R3K2R b KQk -'), 'g3h1');
    expect(s.castling).toBe('Qk');
    // Another rook on h1 does not bring the right back.
    const other = play(stateFromFen('4k3/8/8/8/8/6n1/8/4K1RR b K -'), 'g3h1 g1h1 e8d8');
    illegal(other, 'e1g1');
  });
});

describe('en passant', () => {
  it('takes the pawn that has just passed', () => {
    const s = play(start(), 'e2e4 a7a6 e4e5 d7d5');
    expect(s.enPassant).toBe(at('d6'));
    const taken = play(s, 'e5d6');
    expect(pieceAt(taken, 'd5')).toBe('.');
    expect(pieceAt(taken, 'd6')).toBe('P');
    expect(moveName(s, move('e5d6'))).toBe('exd6');
  });

  it('is only possible at once', () => {
    illegal(play(start(), 'e2e4 a7a6 e4e5 d7d5 a2a3 a6a5'), 'e5d6');
    illegal(play(start(), 'e2e4 d7d6 e4e5 a7a6 a2a3 d6d5'), 'e5d6');
  });

  it('is refused when it would expose the king along the rank', () => {
    const s = play(stateFromFen('7k/2p5/8/KP5r/8/8/8/8 b - -'), 'c7c5');
    expect(s.enPassant).toBeNull();
    illegal(s, 'b5c6');
    expect(targets(play(stateFromFen('7k/2p5/8/KP6/8/8/8/8 b - -'), 'c7c5'), 'b5')).toEqual(['b6', 'c6']);
  });

  it('is refused to a pinned pawn, and answers a check by the pawn', () => {
    illegal(play(stateFromFen('3k4/8/8/8/3p4/8/4P3/3RK3 w - -'), 'e2e4'), 'd4e3');
    const s = play(stateFromFen('7k/3p4/8/4P3/2K5/8/8/8 b - -'), 'd7d5');
    expect(inCheck(s)).toBe(true);
    expect(targets(s, 'e5')).toEqual(['d6']);
  });
});

describe('promotion', () => {
  const s = stateFromFen('3n3k/4P3/8/8/8/8/8/K7 w - -');

  it('offers four pieces on each square', () => {
    const moves = movesFrom(s, at('e7'));
    expect(moves).toHaveLength(8);
    expect(moves.filter((m) => m.to === at('e8')).map((m) => m.promotion)).toEqual(['q', 'r', 'b', 'n']);
    expect(pieceAt(play(s, 'e7e8n'), 'e8')).toBe('N');
    expect(pieceAt(play(s, 'e7d8r'), 'd8')).toBe('R');
    expect(pieceAt(play(stateFromFen('7k/8/8/8/8/8/4p3/K7 b - -'), 'e2e1q'), 'e1')).toBe('q');
  });

  it('must name a piece, and no other move may', () => {
    illegal(s, 'e7e8');
    illegal(s, 'e7e8k');
    illegal(start(), 'e2e4q');
  });
});

describe('the end', () => {
  it('is checkmate', () => {
    const s = play(start(), 'f2f3 e7e5 g2g4 d8h4');
    expect(chess.outcome(s)).toEqual({ winners: [1] });
    expect(chess.result(s)).toBe('lost');
    expect(endReason(s)).toBe('checkmate');
    expect(chess.legalMoves(s)).toEqual([]);
    illegal(s, 'a2a3');
    expect(s.names).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(chess.result(play(start(1), 'f2f3 e7e5 g2g4 d8h4'))).toBe('won');
  });

  it('is stalemate', () => {
    const s = play(stateFromFen('7k/8/6K1/8/8/8/8/5Q2 w - -'), 'f1f7');
    expect(chess.outcome(s)).toEqual(DRAW);
    expect(chess.result(s)).toBe('draw');
    expect(endReason(s)).toBe('stalemate');
  });

  it('is a draw when a position comes up the third time', () => {
    const once = play(start(), 'g1f3 g8f6 f3g1 f6g8');
    expect(chess.outcome(once)).toBeNull();
    const twice = play(once, 'g1f3 g8f6 f3g1');
    expect(chess.outcome(twice)).toBeNull();
    const s = play(twice, 'f6g8');
    expect(chess.outcome(s)).toEqual(DRAW);
    expect(endReason(s)).toBe('repetition');
    illegal(s, 'e2e4');
  });

  it('counts positions with other castling rights as different', () => {
    const round = 'a1b1 a8b8 b1a1 b8a8';
    const s = play(stateFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -'), `${round} ${round}`);
    expect(chess.outcome(s)).toBeNull();
    expect(endReason(play(s, 'a1b1 a8b8'))).toBe('repetition');
  });

  it('counts a position where en passant was possible as different', () => {
    const round = 'e8d8 e1d1 d8e8 d1e1';
    const s = play(stateFromFen('4k3/8/8/8/3p4/8/4P3/4K3 w - -'), `e2e4 ${round} ${round}`);
    expect(chess.outcome(s)).toBeNull();
    expect(endReason(play(s, 'e8d8'))).toBe('repetition');
  });

  it('is a draw after 50 moves each without a capture or a pawn move', () => {
    const s = stateFromFen('7k/8/8/8/8/8/P7/K6R w - - 99 90');
    expect(chess.outcome(s)).toBeNull();
    const drawn = play(s, 'h1h2');
    expect(chess.outcome(drawn)).toEqual(DRAW);
    expect(endReason(drawn)).toBe('fifty-moves');
    expect(chess.outcome(play(s, 'a2a3'))).toBeNull();
    expect(play(s, 'a2a3').clock).toBe(0);
  });

  it('is a win when the hundredth quiet turn is checkmate', () => {
    const s = play(stateFromFen('k7/8/1K6/8/8/8/8/7R w - - 99 90'), 'h1h8');
    expect(endReason(s)).toBe('checkmate');
    expect(chess.result(s)).toBe('won');
  });

  it.each([
    ['two kings', '7k/8/8/8/8/8/8/K7', true],
    ['a bishop', '7k/8/8/8/8/8/8/KB6', true],
    ['a knight', '7k/8/8/8/8/8/8/Kn6', true],
    ['bishops on one colour', '2b4k/8/8/8/8/8/8/KB6', true],
    ['bishops on both colours', '1b5k/8/8/8/8/8/8/KB6', false],
    ['two knights', '7k/8/8/8/8/8/8/KNN5', false],
    ['a knight each', 'n6k/8/8/8/8/8/8/KN6', false],
    ['a pawn', '7k/8/8/8/8/8/P7/K7', false],
    ['a rook', '7k/8/8/8/8/8/8/KR6', false],
  ])('comes when %s cannot win: %s, %s', (_, board, over) => {
    expect(endReason(stateFromFen(`${board} w - -`))).toBe(over ? 'material' : null);
  });

  it('comes at once when a capture leaves too little', () => {
    const s = play(stateFromFen('7k/8/8/8/8/8/1p6/K7 w - -'), 'a1b2');
    expect(chess.outcome(s)).toEqual(DRAW);
    expect(chess.legalMoves(s)).toEqual([]);
  });
});

describe('moveName', () => {
  it.each([
    ['7k/p7/8/8/8/8/8/KN6 w - -', 'b1c3', 'Nc3'],
    ['7k/p7/8/8/8/2p5/8/KN6 w - -', 'b1c3', 'Nxc3'],
    ['7k/p7/8/8/8/8/8/KN3N2 w - -', 'b1d2', 'Nbd2'],
    ['7k/p7/8/N7/8/8/8/KN6 w - -', 'b1c3', 'Nc3'],
    ['7k/p7/8/N7/8/8/8/N6K w - -', 'a5b3', 'N5b3'],
    ['6k1/p7/8/8/4Q2Q/8/8/K6Q w - -', 'h4e1', 'Qh4e1'],
    // The knight on e2 is pinned, so there is no doubt which one moves.
    ['4r2k/p7/8/8/8/8/4N3/N3K3 w - -', 'a1c2', 'Nc2'],
    ['4r2k/p7/8/8/8/2N5/4N3/4K3 w - -', 'c3d5', 'Nd5'],
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq -', 'e1g1', 'O-O'],
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq -', 'e1c1', 'O-O-O'],
    ['3n3k/4P3/8/8/8/8/8/K7 w - -', 'e7d8q', 'exd8=Q+'],
    ['3n3k/4P3/8/8/8/8/8/K7 w - -', 'e7e8n', 'e8=N'],
    ['k7/8/1K6/8/8/8/8/7R w - -', 'h1h8', 'Rh8#'],
  ])('in %s names %s as %s', (fen, text, name) => {
    expect(moveName(stateFromFen(fen), move(text))).toBe(name);
  });

  it('is empty for an illegal move', () => expect(moveName(start(), move('e2e5'))).toBe(''));

  it('keeps the list as the game goes on', () => {
    const s = play(start(), 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6 e1g1');
    expect(s.names).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O']);
    expect(lastMove(s)).toEqual(move('e1g1'));
    expect(lastMove(start())).toBeNull();
    expect(lastMove(play(stateFromFen('7k/4P3/8/8/8/8/8/K7 w - -'), 'e7e8r'))).toEqual(move('e7e8r'));
  });
});

describe('helpers', () => {
  it('name squares', () => expect([0, 7, 36, 63].map(squareName)).toEqual(['a8', 'h8', 'e4', 'h1']));

  it('take back turns', () => {
    const one = play(start(1), 'e2e4');
    const three = play(one, 'e7e5 g1f3');
    expect(takeBack(three, 2)).toEqual(one);
    expect(takeBack(three)).toEqual(play(one, 'e7e5'));
    expect(takeBack(three, 9)).toEqual(start(1));
  });
});

describe('illegal moves return the identical state', () => {
  it.each<[string, ChessMove]>([
    ['a square off the board', { from: 64, to: 0 }],
    ['a fraction', { from: 52.5, to: 36 }],
    ['text', { from: '52', to: '36' } as unknown as ChessMove],
    ['nothing', {} as ChessMove],
    ['an empty square', move('e4e5')],
    ['the other side', move('e7e5')],
    ['its own piece', move('a1a2')],
    ['a pawn taking nothing', move('e2d3')],
  ])('for %s', (_, m) => {
    const s = start();
    expect(chess.apply(s, m)).toBe(s);
  });
});

describe('random play', () => {
  it('keeps every rule over 60 games', () => {
    const endings = new Set<string>();
    let longest = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const random = createRandom(seed);
      let s = deepFreeze(start((seed % 2) as Seat));
      while (!chess.outcome(s)) {
        const moves = chess.legalMoves(s);
        const next = chess.apply(s, moves[Math.floor(random() * moves.length)]!);
        if (next === s || next.toMove === s.toMove) throw new Error(`seed ${seed}: bad turn`);
        if (!/^[^K]*K[^K]*$/.test(next.board) || !/^[^k]*k[^k]*$/.test(next.board)) {
          throw new Error(`seed ${seed}: kings`);
        }
        if (next.moves.length % 50 === 1 && !isChessState(JSON.parse(JSON.stringify(next)))) {
          throw new Error(`seed ${seed}: rejected`);
        }
        s = deepFreeze(next);
      }
      endings.add(endReason(s)!);
      longest = Math.max(longest, JSON.stringify(s).length);
      if (!isChessState(JSON.parse(JSON.stringify(s)))) throw new Error(`seed ${seed}: final state rejected`);
    }
    expect(endings.size).toBeGreaterThanOrEqual(3);
    expect(longest).toBeLessThan(30_000);
  }, 60_000);
});

describe('isChessState', () => {
  const saved = () => JSON.parse(JSON.stringify(play(start(), 'e2e4 a7a6 e4e5 d7d5')));
  it('accepts a saved game', () => expect(isChessState(saved())).toBe(true));

  it.each([undefined, null, 0, 'save', [], {}])('rejects %j', (value) => {
    expect(isChessState(value)).toBe(false);
  });

  it.each<[string, (s: any) => void]>([
    ['an unknown seat', (s) => (s.white = 2)],
    ['a missing king', (s) => (s.board = s.board.replace('K', '.'))],
    ['a second queen', (s) => (s.board = s.board.replace('.', 'Q'))],
    ['a short board', (s) => (s.board = s.board.slice(1))],
    ['a board that is a list', (s) => (s.board = [...s.board])],
    ['the wrong side to move', (s) => (s.toMove = 'b')],
    ['too few castling rights', (s) => (s.castling = 'KQ')],
    ['a wrong en passant square', (s) => (s.enPassant = 0)],
    ['a missing en passant square', (s) => (s.enPassant = null)],
    ['a wrong clock', (s) => (s.clock = 7)],
    ['a clock as text', (s) => (s.clock = '0')],
    ['a forgotten position', (s) => (s.seen = [])],
    ['seen that is not a list', (s) => (s.seen = 'x')],
    ['a missing move', (s) => s.moves.pop()],
    ['a missing name', (s) => s.names.pop()],
    ['a wrong name', (s) => (s.names[0] = '<b>e4</b>')],
    ['a move that is null', (s) => (s.moves[1] = null)],
    ['an illegal move', (s) => (s.moves[1] = 'a7a4')],
    ['a move with something added', (s) => (s.moves[1] = 'a7a6qq')],
    ['a hole among the moves', (s) => (s.moves = new Array(4))],
  ])('rejects %s', (_, change) => {
    const s = saved();
    change(s);
    expect(isChessState(s)).toBe(false);
  });
});

describe('bot', { timeout: 60_000 }, () => {
  const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
  const choose = (s: ChessState, level: BotLevel, seed = 1) =>
    chooseMove(viewFor(s, chess.turn(s)), level, createRandom(seed));
  const named = (s: ChessState, level: BotLevel, seed = 1) => moveName(s, choose(s, level, seed));

  const botGame = (levels: [BotLevel, BotLevel], seed: number, s: ChessState) => {
    const random = createRandom(seed);
    while (!chess.outcome(s)) {
      const seat = chess.turn(s);
      const next = chess.apply(s, chooseMove(viewFor(s, seat), levels[seat]!, random));
      if (next === s) throw new Error(`seed ${seed}: illegal bot move`);
      s = next;
    }
    return s;
  };

  it.each(LEVELS)('%s plays the only move', (level) => {
    const only = stateFromFen('k7/8/8/8/8/8/1q6/K7 w - - 0 1');
    expect(chess.legalMoves(only)).toHaveLength(1);
    expect(choose(only, level)).toEqual(move('a1b2'));
  });

  it.each(LEVELS)('%s still answers in a lost position', (level) => {
    const s = stateFromFen('7k/8/8/8/8/2r5/3r3P/1K6 w - - 0 1');
    expect(chess.legalMoves(s)).toHaveLength(3);
    expect(chess.apply(s, choose(s, level))).not.toBe(s);
  });

  it('hard finds mate in one and two', () => {
    const one = stateFromFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    for (let seed = 1; seed <= 3; seed++) expect(named(one, 'hard', seed)).toBe('Rd8#');
    const two = stateFromFen('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1');
    expect(endReason(botGame(['hard', 'hard'], 1, two))).toBe('checkmate');
    expect(botGame(['hard', 'hard'], 1, two).moves).toHaveLength(3);
  });

  it.each(['normal', 'hard'] as const)('%s takes a free queen and saves its own', (level) => {
    const free = stateFromFen('4k3/pppp1ppp/8/4q3/8/5N2/PPPP1PPP/4K3 w - - 0 1');
    const attacked = stateFromFen('4k3/ppp2ppp/3p4/4Q3/8/8/PPPP1PPP/4K3 w - - 0 1');
    for (let seed = 1; seed <= 3; seed++) {
      expect(named(free, level, seed)).toBe('Nxe5');
      expect(choose(attacked, level, seed).from).toBe(at('e5'));
    }
  });

  it('hard finishes simple won endings', () => {
    for (const fen of ['8/8/8/3k4/8/8/8/R3K3 w - - 0 1', '8/8/8/3k4/8/8/8/3QK3 w - - 0 1']) {
      expect(endReason(botGame(['hard', 'normal'], 5, stateFromFen(fen)))).toBe('checkmate');
    }
  });

  it('answers a board crowded with queens without looking at far more positions than allowed', () => {
    const s = stateFromFen('2k3q1/1q1q2Q1/1Q3Q2/Q2Q4/qq1qQ1q1/4q3/4Q2K/3q2QQ w - - 0 1');
    expect(chess.outcome(s)).toBeNull();
    for (const level of ['normal', 'hard'] as const) {
      const make = vi.spyOn(Position.prototype, 'make');
      const reply = choose(s, level);
      const tried = make.mock.calls.length;
      make.mockRestore();
      expect(chess.apply(s, reply)).not.toBe(s);
      expect(tried).toBeLessThan(100_000);
    }
  });

  it('remembers earlier positions: it goes back to one to hold a worse position', () => {
    const s = play(stateFromFen('8/2p2q2/8/1P1PR3/5k2/8/4K3/8 w - - 0 1'), 'e2d1 f7e7 d1e2 e7f7');
    for (let seed = 1; seed <= 3; seed++) expect(choose(s, 'normal', seed)).toEqual(move('e2d1'));
  });

  it.each(LEVELS)('%s repeats itself for the same view and seed, and leaves the view alone', (level) => {
    const view = deepFreeze(viewFor(play(start(), 'e2e4 e7e5 g1f3'), 1));
    expect(chooseMove(view, level, createRandom(7))).toEqual(chooseMove(view, level, createRandom(7)));
  });

  it.each(LEVELS)('%s does not always open the same way', (level) => {
    const openings = new Set<string>();
    for (let seed = 1; seed <= 5; seed++) openings.add(named(start(), level, seed));
    expect(openings.size).toBeGreaterThan(1);
  });

  it('finishes many full games legally', () => {
    for (let seed = 1; seed <= 40; seed++) {
      botGame([LEVELS[seed % 8 ? 0 : 1]!, 'easy'], seed, start((seed % 2) as Seat));
    }
  });

  it('hard beats easy in all of 6 games', () => {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const hard = (seed % 2) as Seat;
      const levels: [BotLevel, BotLevel] = hard === 0 ? ['hard', 'easy'] : ['easy', 'hard'];
      const s = botGame(levels, seed, start((seed % 4 < 2 ? 0 : 1) as Seat));
      if (chess.outcome(s)!.winners[0] === hard) wins++;
    }
    expect(wins).toBe(6);
  }, 120_000);
});
