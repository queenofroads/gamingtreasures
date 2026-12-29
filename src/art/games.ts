import {
  CORAL, GOLD, INK, SAND, SEAGLASS, card, cardBack, coin, king, knight, suit,
} from './shapes';

/** One drawing per game, 320 by 240. Pure markup, drawn at build time. */

/** Background colours, light corner to dark corner. */
const GROUNDS = {
  sol: ['#2E8580', '#155157'],
  fre: ['#F9CB5C', '#DD9B1C'],
  spa: ['#F0745D', '#C44536'],
  hea: ['#FBEFD6', '#E8CFA0'],
  cra: ['#B4DFCF', '#6FB29F'],
  che: ['#1B5A63', '#0A2F37'],
  chi: ['#F0745D', '#B23A2D'],
  fou: ['#D3EDE2', '#93CBB9'],
  sud: ['#EE715B', '#BF4133'],
  han: ['#1D5E6B', '#7FBFAF'],
  tre: ['#17525C', '#092C34'],
} as const;

/**
 * Goes in an SVG that is never hidden. Continue playing reuses these drawings, and a
 * gradient kept inside a tile stops painting everywhere once that tile is filtered out.
 */
export const GROUND_DEFS = Object.entries(GROUNDS)
  .map(([id, [from, to]]) => `<linearGradient id="b-${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`)
  .join('') + `<linearGradient id="g-seaglass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#CDEBDD"/><stop offset=".5" stop-color="#6FB29F"/><stop offset="1" stop-color="#2E8580"/></linearGradient>`;

const ground = (id: keyof typeof GROUNDS) => `<rect width="320" height="240" fill="url(#b-${id})"/>`;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const solitaire = () =>
  ground('sol') +
  `<path d="M0 190C80 160 210 230 320 180V240H0Z" fill="#06222A" opacity=".16"/>` +
  card({ x: 66, y: 104, scale: 0.94 }, 'K', 'spade') +
  cardBack({ x: 164, y: 104, scale: 0.94 }) +
  card({ x: 164, y: 136, scale: 0.94 }, 'Q', 'heart') +
  cardBack({ x: 262, y: 104, scale: 0.94 }) +
  cardBack({ x: 262, y: 128, scale: 0.94 }) +
  card({ x: 262, y: 160, scale: 0.94 }, 'J', 'club');

const freecell = () => {
  const cell = (i: number) =>
    `<rect x="${17 + i * 74}" y="18" width="64" height="88" rx="8" fill="#8A5706" opacity=".28"/><rect x="${17 + i * 74}" y="18" width="64" height="88" rx="8" fill="none" stroke="#FFF1C4" stroke-width="2.5" stroke-dasharray="7 6"/>`;
  const column = (x: number, cards: [string, Parameters<typeof card>[2]][]) =>
    cards.map(([r, s], i) => card({ x, y: 172 + i * 23, scale: 0.63 }, r, s)).join('');
  return (
    ground('fre') +
    range(4).map(cell).join('') +
    column(49, [['10', 'spade'], ['9', 'heart'], ['8', 'club']]) +
    column(123, [['6', 'diamond'], ['5', 'spade'], ['4', 'heart']]) +
    column(197, [['Q', 'club'], ['J', 'diamond'], ['10', 'club']]) +
    column(271, [['7', 'heart'], ['6', 'club'], ['5', 'diamond']]) +
    card({ x: 49, y: 62, scale: 0.63 }, 'A', 'diamond') +
    card({ x: 202, y: 66, scale: 0.68, rot: 9 }, 'K', 'heart')
  );
};

const spades = () => {
  const hand = ['10', 'J', 'Q', 'K', 'A'];
  return (
    ground('spa') +
    `<path d="M0 206C90 168 230 168 320 206V240H0Z" fill="#8E2C22" opacity=".45"/>` +
    hand
      .map((rank, i) => {
        const angle = (i - 2) * 15;
        const rad = (angle * Math.PI) / 180;
        return card(
          { x: Math.round(150 + Math.sin(rad) * 196), y: Math.round(312 - Math.cos(rad) * 196), rot: angle, scale: 1.04 },
          rank,
          'spade',
        );
      })
      .join('')
  );
};

const hearts = () =>
  ground('hea') +
  suit('heart', 236, 78, 176, '#06222A', 12).replace('/>', ' opacity=".16"/>') +
  suit('heart', 230, 70, 176, 'url(#g-coral)', 12) +
  `<path d="M184 52C186 30 200 18 212 20" stroke="#FFD0C2" stroke-width="8" stroke-linecap="round" fill="none"/>` +
  suit('heart', 262, 192, 72, 'url(#g-coral)', -14) +
  suit('heart', 206, 206, 40, 'url(#g-coral)', 10) +
  suit('heart', 28, 40, 34, 'url(#g-coral)', -18) +
  card({ x: 108, y: 128, scale: 1.42, rot: -9 }, 'Q', 'spade');

const crazyEights = () =>
  ground('cra') +
  range(12)
    .map((i) => `<path d="M160 124L${Math.round(160 + 300 * Math.cos((i * Math.PI) / 6))} ${Math.round(124 + 300 * Math.sin((i * Math.PI) / 6))}L${Math.round(160 + 300 * Math.cos((i * Math.PI) / 6 + 0.26))} ${Math.round(124 + 300 * Math.sin((i * Math.PI) / 6 + 0.26))}Z" fill="#E3F4EA" opacity=".4"/>`)
    .join('') +
  card({ x: 66, y: 126, rot: -27, scale: 1.02 }, '8', 'club') +
  card({ x: 254, y: 126, rot: 27, scale: 1.02 }, '8', 'diamond') +
  card({ x: 122, y: 112, rot: -10, scale: 1.12 }, '8', 'heart') +
  card({ x: 194, y: 120, rot: 11, scale: 1.2 }, '8', 'spade');

const checkers = () => {
  const size = 64;
  const squares = range(5)
    .flatMap((r) => range(6).map((c) => [r, c] as const))
    .filter(([r, c]) => (r + c) % 2 === 1)
    .map(([r, c]) => `<rect x="${c * size - 32}" y="${r * size - 40}" width="${size}" height="${size}" fill="#1C5E66"/>`)
    .join('');
  const disc = (c: number, r: number, light: boolean, crowned = false) => {
    const x = c * size;
    const y = r * size - 8;
    const face = light ? 'url(#g-coral)' : 'url(#g-night)';
    const edge = light ? '#8E2C22' : '#041A1F';
    const ring = light ? '#FFB9A6' : '#7FB9AC';
    const one = (dy: number) =>
      `<circle cx="${x}" cy="${y + 5 + dy}" r="26" fill="${edge}"/><circle cx="${x}" cy="${y + dy}" r="26" fill="${face}"/><circle cx="${x}" cy="${y + dy}" r="19" fill="none" stroke="${ring}" stroke-width="2" opacity=".8"/>`;
    const crown = `<path d="M${x - 13} ${y - 1}L${x - 15} ${y - 19}L${x - 6} ${y - 11}L${x} ${y - 22}L${x + 6} ${y - 11}L${x + 15} ${y - 19}L${x + 13} ${y - 1}Z" fill="url(#g-gold)" stroke="#8A5706" stroke-width="1"/>`;
    return `<ellipse cx="${x + 6}" cy="${y + 11}" rx="27" ry="25" fill="#06222A" opacity=".35"/>${one(0)}${crowned ? one(-9) + crown : `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="${ring}" stroke-width="2" opacity=".6"/>`}`;
  };
  return (
    `<rect width="320" height="240" fill="#F3DFB6"/>${squares}` +
    disc(1, 0, false) + disc(3, 0, false) + disc(4, 1, false) + disc(1, 2, false) + disc(3, 2, false) +
    disc(5, 2, true) + disc(2, 3, true) + disc(0, 3, true) + disc(4, 3, true, true) +
    `<path d="M238 162L150 77" stroke="${GOLD}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 13"/><circle cx="128" cy="56" r="26" fill="none" stroke="${GOLD}" stroke-width="5" stroke-dasharray="9 8"/>` +
    `<rect width="320" height="240" fill="url(#g-shade)" opacity=".5"/>`
  );
};

const chineseCheckers = () => {
  // Holes as (q, r): r rows below the centre and q along the row. The star is two triangles.
  const spots = range(17).flatMap((i) =>
    range(17)
      .map((j) => [j - 8, i - 8] as const)
      .filter(([q, r]) => Math.max(q, r, -q - r) <= 4 || Math.min(q, r, -q - r) >= -4),
  );
  // The board is turned a little and leans away, so places are worked out rather than transformed.
  const turn = Math.PI / 10;
  const project = (x: number, y: number): [number, number] => [
    Math.round((160 + 17.6 * (x * Math.cos(turn) - y * Math.sin(turn))) * 10) / 10,
    Math.round((117 + 15.2 * (x * Math.sin(turn) + y * Math.cos(turn))) * 10) / 10,
  ];
  const at = (q: number, r: number) => project(q + r / 2, (r * Math.sqrt(3)) / 2);
  const outline = (radius: number, inner: number) =>
    `M${range(12)
      .map((i) => {
        const angle = (i * Math.PI) / 6 - Math.PI / 2;
        const far = i % 2 ? inner : radius;
        return project(far * Math.cos(angle), far * Math.sin(angle)).join(' ');
      })
      .join('L')}Z`;
  const slab = (dx: number, dy: number, colour: string, extra = '') =>
    `<path d="${outline(8.05, 4.75)}" transform="translate(${dx} ${dy})" fill="${colour}" stroke="${colour}" stroke-width="8" stroke-linejoin="round"${extra}/>`;
  const holes = spots
    .map(([q, r]) => {
      const [x, y] = at(q, r);
      return `<ellipse cx="${x}" cy="${y}" rx="5.4" ry="4.7" fill="#9A6420"/><ellipse cx="${x}" cy="${y + 1.2}" rx="4.4" ry="3.3" fill="#C58A3A"/>`;
    })
    .join('');
  const marble = (x: number, y: number, colour: 'coral' | 'gold' | 'seaglass') => {
    const edge = { coral: '#8E2C22', gold: '#8A5706', seaglass: '#155157' }[colour];
    return `<circle cx="${x}" cy="${y}" r="11.5" fill="${edge}"/><circle cx="${x}" cy="${y - 1}" r="10.2" fill="url(#g-${colour})"/><ellipse cx="${x - 3.2}" cy="${y - 4.8}" rx="3.4" ry="2.3" transform="rotate(-35 ${x - 3.2} ${y - 4.8})" fill="#fff" opacity=".8"/>`;
  };
  // Listed from the far side of the board to the near one, so nearer marbles overlap.
  const pieces = (
    [
      // Top point.
      [4, -8, 'seaglass'], [3, -7, 'seaglass'], [4, -7, 'seaglass'], [2, -6, 'seaglass'], [4, -6, 'seaglass'],
      // Bottom right point.
      [5, 0, 'gold'], [6, -1, 'gold'], [7, -3, 'gold'], [7, -4, 'gold'], [8, -4, 'gold'], [6, -3, 'gold'],
      // Bottom left point.
      [-4, 8, 'coral'], [-4, 7, 'coral'], [-3, 7, 'coral'], [-4, 6, 'coral'], [-3, 5, 'coral'], [-2, 5, 'coral'],
      // The marble being hopped over.
      [0, 0, 'seaglass'],
    ] as const
  )
    .map(([q, r, colour]) => ({ place: at(q, r), colour }))
    .sort((a, b) => a.place[1] - b.place[1])
    .map(({ place: [x, y], colour }) => `<ellipse cx="${x + 4}" cy="${y + 4}" rx="11.5" ry="9" fill="#06222A" opacity=".28"/>${marble(x, y - 3, colour)}`)
    .join('');
  // A coral marble hops over its neighbour. The trail is the first part of an arc to the far hole,
  // and the marble has just passed the top of it.
  const [fx, fy] = at(1, 0);
  const [tx, ty] = at(-1, 0);
  const t = 0.64;
  const [cx, cy] = [(fx + tx) / 2 + 2, (fy + ty) / 2 - 108];
  const [qx, qy] = [fx + (cx - fx) * t, fy + (cy - fy) * t];
  const [hx, hy] = [qx + (cx + (tx - cx) * t - qx) * t, qy + (cy + (ty - cy) * t - qy) * t];
  return (
    ground('chi') +
    slab(6, 17, '#06222A', ' opacity=".22"') +
    slab(0, 8, '#C98412') +
    slab(0, 0, 'url(#g-ivory)') +
    holes +
    `<ellipse cx="${tx}" cy="${ty}" rx="11" ry="9" fill="none" stroke="#B83D31" stroke-width="3.5" stroke-dasharray="6 5"/>` +
    pieces +
    `<path d="M${fx} ${fy}Q${qx} ${qy} ${hx} ${hy}" fill="none" stroke="#B83D31" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="5 11"/>` +
    `<g transform="translate(${hx} ${hy}) scale(1.4) translate(${-hx} ${-hy})">${marble(hx, hy, 'coral')}</g>`
  );
};

const chess = () => {
  const at = (u: number, v: number): [number, number] => [160 + (u - v) * 44, 214 - (u + v) * 23];
  const poly = (points: [number, number][], fill: string) =>
    `<path d="M${points.map((p) => p.join(' ')).join('L')}Z" fill="${fill}"/>`;
  const squares = range(6)
    .flatMap((u) => range(6).map((v) => [u, v] as const))
    .map(([u, v]) =>
      poly([at(u, v), at(u + 1, v), at(u + 1, v + 1), at(u, v + 1)], (u + v) % 2 ? '#F8E9CB' : '#D9553F'),
    )
    .join('');
  const [x, y] = at(0, 0);
  const [rx, ry] = at(6, 0);
  const [lx, ly] = at(0, 6);
  return (
    ground('che') +
    poly([[lx, ly], [x, y], [x, y + 16], [lx, ly + 16]], '#C98412') +
    poly([[rx, ry], [x, y], [x, y + 16], [rx, ry + 16]], '#8A5706') +
    squares +
    `<path d="M${lx} ${ly}L${x} ${y}L${rx} ${ry}" fill="none" stroke="#FFE08A" stroke-width="3"/>` +
    `<g transform="translate(226 142) scale(.98)">${knight('url(#g-night)', '#7FB9AC', GOLD)}</g>` +
    `<g transform="translate(116 172) scale(1.02)">${king('url(#g-ivory)', '#7A5A22')}</g>`
  );
};

const fourInARow = () => {
  // Three gold climb from the lower left, and the falling disc is about to make four.
  const board = ['......', '...gc.', '..gcg.', 'cgcgcc'];
  const holes = board
    .flatMap((row, r) =>
      [...row].map((cell, c) => {
        const cx = 35 + c * 50;
        const cy = 78 + r * 47;
        const colour = cell === 'c' ? 'url(#g-coral)' : cell === 'g' ? 'url(#g-gold)' : '#C98412';
        const disc = cell === '.' ? '' : `<circle cx="${cx}" cy="${cy}" r="12" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2.5"/>`;
        return `<circle cx="${cx}" cy="${cy + 2}" r="20" fill="#06222A" opacity=".55"/><circle cx="${cx}" cy="${cy}" r="18.5" fill="${cell === '.' ? '#BFE1D5' : colour}"/>${disc}`;
      }),
    )
    .join('');
  return (
    ground('fou') +
    `<rect x="9" y="53" width="310" height="220" rx="14" fill="#06222A" opacity=".25"/><rect x="4" y="48" width="312" height="220" rx="14" fill="#1F6E75"/><path d="M4 62Q4 48 18 48H302Q316 48 316 62" fill="none" stroke="#6FB2AC" stroke-width="3"/>` +
    holes +
    `<path d="M221 0V14M249 0V14" stroke="#FFF1C4" stroke-width="4" stroke-linecap="round"/><circle cx="237" cy="35" r="20" fill="#06222A" opacity=".3"/><circle cx="235" cy="31" r="20" fill="#B8740C"/><circle cx="235" cy="29" r="20" fill="url(#g-gold)"/><circle cx="235" cy="29" r="12" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5"/>`
  );
};

const minesweeper = () => {
  const s = 54;
  const rows = ['##210#', '#F2111', '##21*#', '###1##', '######'];
  const colour: Record<string, string> = { '1': '#1C6A73', '2': '#B83D31', '3': '#8A5706' };
  return (
    `<rect width="320" height="240" fill="#EBD5A6"/>` +
    rows
      .flatMap((row, r) =>
        [...row].map((cell, c) => {
          const x = c * s - 2;
          const y = r * s - 16;
          const mid = `translate(${x + s / 2} ${y + s / 2})`;
          if (cell in colour || cell === '0' || cell === '*') {
            const flat = `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${cell === '*' ? CORAL : '#F6E7C8'}" stroke="#D3B981" stroke-width="1.5"/>`;
            if (cell === '0') return flat;
            if (cell === '*') {
              const spikes = range(4).map((i) => `<path d="M0-21V21" transform="rotate(${i * 45})" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`).join('');
              return `${flat}<g transform="${mid}">${spikes}<circle r="15" fill="url(#g-night)"/><circle cx="-5" cy="-5" r="4" fill="${SAND}"/></g>`;
            }
            return `${flat}<text x="${x + s / 2}" y="${y + 39}" text-anchor="middle" font-size="35" fill="${colour[cell]}">${cell}</text>`;
          }
          const raised = `<rect x="${x + 1}" y="${y + 1}" width="${s - 2}" height="${s - 2}" rx="5" fill="#4F9786"/><path d="M${x + 1} ${y + s - 7}V${y + 6}Q${x + 1} ${y + 1} ${x + 6} ${y + 1}H${x + s - 7}L${x + s - 11} ${y + 6}H${x + 7}V${y + s - 11}Z" fill="#CDEBDD"/><rect x="${x + 6}" y="${y + 6}" width="${s - 13}" height="${s - 13}" rx="3" fill="${SEAGLASS}"/>`;
          if (cell !== 'F') return raised;
          return `${raised}<g transform="${mid}"><path d="M-12 17H12" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M-4 17V-19" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M-4-20L18-9L-4 2Z" fill="${CORAL}"/></g>`;
        }),
      )
      .join('')
  );
};

const sudoku = () => {
  const s = 34;
  const given = ['5.3.7.', '6..195', '.98...', '8...6.', '4..8.3', '7...2.'];
  const pencilled: Record<string, string> = { '0,1': '4', '2,0': '1' };
  const text = given
    .flatMap((row, r) =>
      [...row].map((n, c) => {
        const own = pencilled[`${r},${c}`];
        if (n === '.' && !own) return '';
        return `<text x="${c * s + s / 2}" y="${r * s + 26}" text-anchor="middle" font-size="25" fill="${own ? '#C9402E' : INK}">${own ?? n}</text>`;
      }),
    )
    .join('');
  const lines = (every: number, width: number, colour: string) =>
    range(7)
      .filter((i) => i % every === 0)
      .map((i) => `<path d="M${i * s} 0V${6 * s}M0 ${i * s}H${6 * s}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`)
      .join('');
  return (
    ground('sud') +
    `<g transform="translate(42 26) rotate(-6)"><rect x="-10" y="-8" width="232" height="232" rx="6" fill="#06222A" opacity=".28"/><rect x="-16" y="-16" width="236" height="236" rx="6" fill="url(#g-card)"/>` +
    `<rect x="${3 * s}" width="${3 * s}" height="${3 * s}" fill="${SEAGLASS}" opacity=".45"/><rect y="${3 * s}" width="${3 * s}" height="${3 * s}" fill="${SEAGLASS}" opacity=".45"/>` +
    `${lines(1, 1.2, '#9DB5AC')}${lines(3, 3.5, INK)}${text}</g>` +
    `<g transform="translate(207 152) rotate(38)"><path d="M6 20L150 20V8" stroke="#06222A" stroke-width="14" opacity=".22" fill="none"/><path d="M0 0L30-13V13Z" fill="#F4CFA0"/><path d="M0 0L11-5V5Z" fill="${INK}"/><rect x="30" y="-13" width="120" height="26" fill="url(#g-gold)"/><path d="M30-4H150M30 5H150" stroke="#B8740C" stroke-width="2"/></g>`
  );
};

const hangman = () => {
  const plank = (i: number) =>
    `<rect x="${78 + (i % 2) * 5}" y="${146 + i * 9}" width="${166 - (i % 2) * 9}" height="11" rx="5.5" fill="${i % 2 ? '#C58A3A' : '#E0A64C'}"/><path d="M${98 + i * 13} ${152 + i * 9}h34" stroke="#9A6420" stroke-width="1.6" stroke-linecap="round"/>`;
  const letter = (x: number, y: number, rot: number, text: string) =>
    `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-17" y="-17" width="34" height="38" rx="6" fill="#06222A" opacity=".3"/><rect x="-18" y="-20" width="36" height="38" rx="6" fill="url(#g-card)"/>${text ? `<text y="8" text-anchor="middle" font-size="26" fill="${INK}">${text}</text>` : `<path d="M-9 9H9" stroke="${CORAL}" stroke-width="4" stroke-linecap="round"/>`}</g>`;
  return (
    ground('han') +
    `<circle cx="258" cy="50" r="58" fill="${SAND}" opacity=".1"/><circle cx="258" cy="50" r="40" fill="${SAND}" opacity=".14"/><circle cx="258" cy="50" r="26" fill="#FBF0D8"/><circle cx="250" cy="44" r="5" fill="#E8D5AC"/><circle cx="266" cy="57" r="3.5" fill="#E8D5AC"/>` +
    `<path d="M0 150C40 140 70 158 110 148S200 142 240 152S300 146 320 150V240H0Z" fill="#2B7C80"/>` +
    `<g transform="rotate(-5 160 160)"><path d="M159 150V34" stroke="#7A4A1C" stroke-width="8" stroke-linecap="round"/><path d="M166 40C220 56 222 104 166 126Z" fill="#06222A" opacity=".18"/><path d="M165 38C212 54 214 100 165 122C176 96 176 62 165 38Z" fill="url(#g-ivory)"/><path d="M177 64C190 68 196 76 197 82L176 90C178 82 178 72 177 64Z" fill="${CORAL}"/><path d="M155 36L118 28L155 20Z" fill="${CORAL}"/>` +
    `<g transform="translate(118 146)"><path d="M-13 0C-13-24-9-34 0-34S13-24 13 0Z" fill="${GOLD}"/><path d="M-10-27L-27-48M10-27L24-14" stroke="#F4CFA0" stroke-width="7" stroke-linecap="round"/><circle cy="-46" r="13" fill="#F4CFA0"/><path d="M-13-48C-13-66 13-66 13-48C6-54-6-54-13-48Z" fill="#5B3417"/><circle cx="-4" cy="-45" r="1.8" fill="${INK}"/><circle cx="5" cy="-45" r="1.8" fill="${INK}"/><ellipse cx="1" cy="-38" rx="3" ry="3.6" fill="#8E2C22"/></g>` +
    `${range(4).map(plank).join('')}<path d="M100 144V186M222 144V182" stroke="${SAND}" stroke-width="5"/></g>` +
    `<path d="M0 182C30 172 54 190 88 181S150 172 186 183S254 176 280 184S310 180 320 182V240H0Z" fill="#175A63"/><path d="M0 182C30 172 54 190 88 181S150 172 186 183S254 176 280 184S310 180 320 182" fill="none" stroke="#A9DCCB" stroke-width="3"/>` +
    letter(56, 212, -7, 'R') + letter(108, 216, 4, 'A') + letter(160, 211, -3, '') + letter(212, 216, 6, 'T') + letter(264, 211, -5, '')
  );
};

const compass = (x: number, y: number, r: number, ticks: number) =>
  `<g transform="translate(${x} ${y}) rotate(16) scale(${r / 57})"><circle cx="4" cy="7" r="57" fill="#06222A" opacity=".35"/><circle r="57" fill="#B8740C"/><circle cy="-2" r="56" fill="url(#g-gold)"/><circle r="45" fill="#FFF6DF"/>${range(ticks).map((i) => `<path d="M0-43V${i % 4 ? -38 : -33}" transform="rotate(${(i * 360) / ticks})" stroke="${INK}" stroke-width="2"/>`).join('')}<path d="M0-31L9 0H-9Z" fill="${CORAL}" transform="rotate(28)"/><path d="M0 31L9 0H-9Z" fill="#1C5E66" transform="rotate(28)"/><circle r="5" fill="url(#g-gold)" stroke="${INK}"/></g>`;

/** The letters stay plain; the mark under each one says how it did. */
const treasureWord = () => {
  const marks = ['coin', '', 'compass', 'coin', '', 'compass'];
  const letters = [...'LAGOON']
    .map((letter, i) => {
      const x = 39 + i * 48.4;
      const mark =
        marks[i] === 'coin'
          ? coin(x, 211, 13)
          : marks[i] === 'compass'
            ? compass(x, 211, 14, 0)
            : `<circle cx="${x}" cy="211" r="3.5" fill="${SEAGLASS}" opacity=".6"/>`;
      return `<g transform="translate(${x} 163) rotate(${[-4, 3, -2, 4, -3, 3][i]})"><rect x="-19" y="-22" width="41" height="50" rx="6" fill="#041A1F" opacity=".5"/><rect x="-21" y="-26" width="42" height="50" rx="6" fill="url(#g-card)"/><text y="10" text-anchor="middle" font-size="32" fill="${INK}">${letter}</text></g>${mark}`;
    })
    .join('');
  return (
    ground('tre') +
    `<circle cx="160" cy="70" r="150" fill="url(#g-glow)" opacity=".35"/>` +
    coin(66, 98, 22) + coin(150, 102, 18) + coin(104, 62, 42) + compass(222, 66, 52, 16) + letters
  );
};

export const ART: Record<string, () => string> = {
  solitaire,
  freecell,
  spades,
  hearts,
  'crazy-eights': crazyEights,
  checkers,
  'chinese-checkers': chineseCheckers,
  chess,
  'four-in-a-row': fourInARow,
  minesweeper,
  sudoku,
  hangman,
  'treasure-word': treasureWord,
};
