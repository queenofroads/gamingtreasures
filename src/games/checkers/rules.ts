/** How checkers pieces move, on a plain array that the engine and the bot both use. */

/** Squares are numbered 0 to 63 from the top left. Dark starts at the bottom and moves up. */
export type Cells = Int8Array;

/** On the cells: 1 and 2 are a dark man and king, -1 and -2 a light man and king, 0 is empty. */
export type SideSign = 1 | -1;
export const MAN = 1;
export const KING = 2;

export interface CheckersMove {
  from: number;
  /** Every square landed on, in order. More than one in a multi-jump. */
  path: number[];
}

/** Squares one and two steps away: up left, up right, down left, down right. -1 is off the board. */
const near = (distance: number) =>
  Array.from({ length: 64 }, (_, square) =>
    [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ].map(([down, right]) => {
      const row = Math.floor(square / 8) + down! * distance;
      const column = (square % 8) + right! * distance;
      return row >= 0 && row < 8 && column >= 0 && column < 8 ? row * 8 + column : -1;
    }),
  );
const STEP = near(1);
const JUMP = near(2);

const FARTHEST = { 1: 0, [-1]: 7 } as const;
const isFarRow = (square: number, side: SideSign) => square >> 3 === FARTHEST[side];

/** Which of the four directions a piece may take, as first and last index. */
const firstWay = (piece: number) => (piece === -MAN ? 2 : 0);
const lastWay = (piece: number) => (piece === MAN ? 1 : 3);

/** The squares jumped over by a move, one for each piece it takes. */
export function captured({ from, path }: CheckersMove): number[] {
  return path.flatMap((to, i) => {
    const start = i ? path[i - 1]! : from;
    return Math.abs((to >> 3) - (start >> 3)) === 2 ? [(start + to) / 2] : [];
  });
}

export function capturesOn(cells: Cells, side: SideSign): CheckersMove[] {
  const moves: CheckersMove[] = [];
  for (let from = 0; from < 64; from++) {
    const piece = cells[from]!;
    if (piece * side <= 0) continue;
    const path: number[] = [];
    const jump = (square: number) => {
      let ended = true;
      if (Math.abs(piece) === KING || !isFarRow(square, side)) {
        for (let way = firstWay(piece); way <= lastWay(piece); way++) {
          const to = JUMP[square]![way]!;
          const over = STEP[square]![way]!;
          if (to < 0 || cells[to] !== 0 || cells[over]! * side >= 0) continue;
          ended = false;
          const taken = cells[over]!;
          cells[over] = 0;
          path.push(to);
          jump(to);
          path.pop();
          cells[over] = taken;
        }
      }
      if (ended && path.length) moves.push({ from, path: [...path] });
    };
    // The piece is off the board while it jumps, so a king may land where it began.
    cells[from] = 0;
    jump(from);
    cells[from] = piece;
  }
  return moves;
}

export function movesOn(cells: Cells, side: SideSign): CheckersMove[] {
  const moves = capturesOn(cells, side);
  if (moves.length) return moves;
  for (let from = 0; from < 64; from++) {
    const piece = cells[from]!;
    if (piece * side <= 0) continue;
    for (let way = firstWay(piece); way <= lastWay(piece); way++) {
      const to = STEP[from]![way]!;
      if (to >= 0 && cells[to] === 0) moves.push({ from, path: [to] });
    }
  }
  return moves;
}

/** Plays a legal move on the cells, crowning a man that reaches the far row. */
export function playOn(cells: Cells, move: CheckersMove): void {
  const piece = cells[move.from]!;
  const to = move.path.at(-1)!;
  cells[move.from] = 0;
  for (const square of captured(move)) cells[square] = 0;
  const crowned = Math.abs(piece) === MAN && isFarRow(to, piece as SideSign);
  cells[to] = crowned ? piece * KING : piece;
}
