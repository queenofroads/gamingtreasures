/**
 * The night chart. Islands and sea depths are contours of one height field,
 * so every line nests the way it would on a real chart.
 */

type Bump = [x: number, y: number, rx: number, ry: number, height: number];

export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 700;

const BUMPS: Bump[] = [
  // The treasure island
  [1370, 420, 215, 130, 1.0],
  [1190, 500, 100, 70, 0.55],
  [1500, 290, 90, 80, 0.4],
  // Along the trail
  [930, 205, 92, 62, 0.95],
  [1010, 170, 60, 44, 0.35],
  [985, 580, 105, 52, 0.95],
  [900, 600, 50, 34, 0.35],
  // Islets
  [1185, 95, 44, 28, 0.8],
  [668, 640, 60, 30, 0.72],
  [1560, 640, 50, 34, 0.75],
];

function height(x: number, y: number): number {
  const wobbleX = x + 16 * Math.sin(y / 37) + 9 * Math.sin(x / 23 + y / 41);
  const wobbleY = y + 13 * Math.sin(x / 43) + 7 * Math.sin(x / 19 - y / 29);
  let h = 0;
  for (const [cx, cy, rx, ry, peak] of BUMPS) {
    const d = ((wobbleX - cx) / rx) ** 2 + ((wobbleY - cy) / ry) ** 2;
    h += peak * Math.exp(-d * 0.62);
  }
  return h;
}

const STEP = 14;
const MARGIN = 3;
const COLS = Math.ceil(MAP_WIDTH / STEP) + MARGIN * 2;
const ROWS = Math.ceil(MAP_HEIGHT / STEP) + MARGIN * 2;

/** Closed, smoothed outlines of everything above a level, by marching squares. */
export function contour(level: number): string {
  const value = (c: number, r: number) =>
    c <= 0 || r <= 0 || c >= COLS || r >= ROWS ? 0 : height((c - MARGIN) * STEP, (r - MARGIN) * STEP);

  // Each crossing is named by the grid edge it lies on, so segments join exactly.
  const points = new Map<string, [number, number]>();
  const next = new Map<string, string>();
  const cross = (c1: number, r1: number, c2: number, r2: number): string => {
    const key = c1 + r1 < c2 + r2 ? `${c1},${r1},${c2},${r2}` : `${c2},${r2},${c1},${r1}`;
    if (!points.has(key)) {
      const a = value(c1, r1);
      const b = value(c2, r2);
      const t = (level - a) / (b - a);
      points.set(key, [(c1 + (c2 - c1) * t - MARGIN) * STEP, (r1 + (r2 - r1) * t - MARGIN) * STEP]);
    }
    return key;
  };

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const corners: [number, number][] = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
      const inside = corners.map(([x, y]) => value(x, y) > level);
      // Walk the cell clockwise; a line enters land at one edge and leaves at another.
      const starts: string[] = [];
      const ends: string[] = [];
      corners.forEach((corner, i) => {
        const j = (i + 1) % 4;
        if (inside[i] === inside[j]) return;
        (inside[i] ? starts : ends).push(cross(...corner, ...corners[j]!));
      });
      // In a saddle cell the pairing below keeps the two lands apart.
      if (starts.length === 2 && inside[0]) ends.reverse();
      starts.forEach((start, i) => next.set(start, ends[i]!));
    }
  }

  let path = '';
  const f = (n: number) => Math.round(n);
  while (next.size) {
    const first = next.keys().next().value!;
    const loop: [number, number][] = [];
    for (let key: string | undefined = first; key && next.has(key); ) {
      loop.push(points.get(key)!);
      const following: string = next.get(key)!;
      next.delete(key);
      key = following;
    }
    if (loop.length < 5) continue;
    const mid = (i: number) => {
      const a = loop[i % loop.length]!;
      const b = loop[(i + 1) % loop.length]!;
      return `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
    };
    path += `M${mid(0)}`;
    for (let i = 1; i <= loop.length; i++) {
      const p = loop[i % loop.length]!;
      path += `Q${f(p[0])} ${f(p[1])} ${mid(i)}`;
    }
    path += 'Z';
  }
  return path;
}
