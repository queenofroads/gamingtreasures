/** Building blocks for the drawings: SVG markup made at build time, never sent as script. */

export const INK = '#0B2A31';
export const SAND = '#F6E7C8';
export const CORAL = '#E8604C';
export const GOLD = '#F2B632';
export const SEAGLASS = '#8CC7B5';

export type Suit = 'spade' | 'heart' | 'diamond' | 'club';

const SUIT_PATHS: Record<Suit, string> = {
  heart:
    'M0 40C-48 8-46-38-20-38C-9-38-1-30 0-20C1-30 9-38 20-38C46-38 48 8 0 40Z',
  spade:
    'M0-42C8-22 42-6 42 17C42 35 18 39 7 23C8 34 12 40 19 44H-19C-12 40-8 34-7 23C-18 39-42 35-42 17C-42-6-8-22 0-42Z',
  diamond: 'M0-44C8-26 20-11 33 0C20 11 8 26 0 44C-8 26-20 11-33 0C-20-11-8-26 0-44Z',
  club:
    'M0-42A20 20 0 0 1 17-11A20 20 0 1 1 7 23C8 34 12 40 19 44H-19C-12 40-8 34-7 23A20 20 0 1 1-17-11A20 20 0 0 1 0-42Z',
};

const isRed = (suit: Suit) => suit === 'heart' || suit === 'diamond';
const suitColour = (suit: Suit) => (isRed(suit) ? '#C9402E' : INK);

/** Shared once per page: every drawing points at these by id. */
export const DEFS = `
${(Object.keys(SUIT_PATHS) as Suit[]).map((s) => `<path id="s-${s}" d="${SUIT_PATHS[s]}"/>`).join('')}
<linearGradient id="g-card" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFFCF3"/><stop offset="1" stop-color="#F3E5C8"/></linearGradient>
<linearGradient id="g-gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFE08A"/><stop offset=".5" stop-color="#F2B632"/><stop offset="1" stop-color="#C98412"/></linearGradient>
<linearGradient id="g-coral" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#F98A72"/><stop offset=".5" stop-color="#E8604C"/><stop offset="1" stop-color="#B83D31"/></linearGradient>
<linearGradient id="g-ivory" x1="0" x2="1"><stop stop-color="#FFF9E8"/><stop offset=".5" stop-color="#F6E7C8"/><stop offset="1" stop-color="#C7AE80"/></linearGradient>
<linearGradient id="g-night" x1="0" x2="1"><stop stop-color="#2B6A72"/><stop offset=".45" stop-color="#14444D"/><stop offset="1" stop-color="#08262C"/></linearGradient>
<radialGradient id="g-glow"><stop stop-color="#FFE9A8" stop-opacity=".95"/><stop offset=".35" stop-color="#F2B632" stop-opacity=".5"/><stop offset="1" stop-color="#F2B632" stop-opacity="0"/></radialGradient>
<linearGradient id="g-shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#06222A" stop-opacity="0"/><stop offset="1" stop-color="#06222A" stop-opacity=".38"/></linearGradient>
<pattern id="p-back" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 6H12M6 0V12" stroke="#8CC7B5" stroke-width="1.6"/><circle cx="6" cy="6" r="2.2" fill="#F2B632"/></pattern>
`;

export const suit = (name: Suit, x: number, y: number, size: number, fill = suitColour(name), rot = 0) =>
  `<use href="#s-${name}" transform="translate(${x} ${y}) rotate(${rot}) scale(${size / 88})" fill="${fill}"/>`;

/** Pip places on a card of 100 by 140, from the centre. */
const PIPS: Record<string, [number, number][]> = (() => {
  const L = -19;
  const R = 19;
  const four: [number, number][] = [[L, -40], [R, -40], [L, 40], [R, 40]];
  const six: [number, number][] = [...four, [L, 0], [R, 0]];
  const tall: [number, number][] = [...four, [L, -14], [R, -14], [L, 14], [R, 14]];
  return {
    '2': [[0, -40], [0, 40]],
    '3': [[0, -40], [0, 0], [0, 40]],
    '4': four,
    '5': [...four, [0, 0]],
    '6': six,
    '7': [...six, [0, -20]],
    '8': [...six, [0, -20], [0, 20]],
    '9': [...tall, [0, 0]],
    '10': [...tall, [0, -27], [0, 27]],
  };
})();

/** Head and shoulders of a jack, queen or king, rising from 0,0. */
function bust(rank: string, name: Suit): string {
  const robe = isRed(name) ? CORAL : '#1D6470';
  const crown = {
    K: `<path d="M-12-39L-14-54L-6-47L0-57L6-47L14-54L12-39Z" fill="url(#g-gold)"/><path d="M-9-30C-9-12 9-12 9-30C5-25-5-25-9-30Z" fill="#7A4A24"/>`,
    Q: `<path d="M-11-40C-17-20-16-14-10-12L-7-30ZM11-40C17-20 16-14 10-12L7-30Z" fill="#7A4A24"/><path d="M-11-39C-13-46-12-50-13-52C-8-49-7-49-5-46C-3-50-1-52 0-56C1-52 3-50 5-46C7-49 8-49 13-52C12-50 13-46 11-39Z" fill="url(#g-gold)"/>`,
    J: `<path d="M-13-39C-15-50 8-54 14-41L13-37Z" fill="${robe}"/><path d="M8-46C20-60 22-50 15-42Z" fill="url(#g-gold)"/>`,
  }[rank];
  return `
    <path d="M-28 0V-9C-20-22-9-20 0-20S20-22 28-9V0Z" fill="${robe}"/>
    <path d="M-7-20L0-6L7-20V0H-7Z" fill="url(#g-gold)"/><path d="M-22-13L-16 0M22-13L16 0" stroke="#F6E7C8" stroke-width="2.5"/>
    <ellipse cx="0" cy="-30" rx="9" ry="11.5" fill="#F4CFA0"/>
    <circle cx="-3.4" cy="-31" r="1.2" fill="${INK}"/><circle cx="3.4" cy="-31" r="1.2" fill="${INK}"/>
    ${crown}`;
}

function court(rank: string, name: Suit): string {
  const half = bust(rank, name);
  return `<rect x="-29" y="-59" width="58" height="118" rx="4" fill="#FFF6DF" stroke="${GOLD}" stroke-width="1.5"/>
    <g>${half}</g><g transform="rotate(180)">${half}</g><path d="M-28 0H28" stroke="${GOLD}" stroke-width="2"/>`;
}

type Place = { x: number; y: number; rot?: number; scale?: number };

const placed = ({ x, y, rot = 0, scale = 1 }: Place, inner: string) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})">
    <rect x="-46" y="-64" width="100" height="140" rx="9" fill="#06222A" opacity=".28"/>${inner}</g>`;

/** The middle of a card: pips, one large ace or a court figure. */
function face(rank: string, name: Suit): string {
  if (rank === 'A') return suit(name, 0, 2, 56);
  if (rank in PIPS) return PIPS[rank]!.map(([x, y]) => suit(name, x, y, 21, suitColour(name), y > 0 ? 180 : 0)).join('');
  return court(rank, name);
}

const cardFront = (inner: string) =>
  `<rect x="-50" y="-70" width="100" height="140" rx="9" fill="url(#g-card)" stroke="#CDB68C" stroke-width="1"/>${inner}`;

/** A playing card, 100 by 140, placed by its centre. */
export function card(place: Place, rank: string, name: Suit): string {
  const fill = suitColour(name);
  const corner = `<text x="-39" y="-47" text-anchor="middle" font-size="${rank === '10' ? 19 : 23}" ${rank === '10' ? 'letter-spacing="-2"' : ''} fill="${fill}">${rank}</text>${suit(name, -39, -34, 14)}`;
  return placed(place, cardFront(`${face(rank, name)}${corner}<g transform="rotate(180)">${corner}</g>`));
}

/**
 * The same card for play. Rank and suit sit side by side along the top edge,
 * so both still show when another card covers all but a strip.
 */
export function playCard(rank: string, name: Suit): string {
  const label = (size: number, y: number) =>
    `<text x="-43" y="${y}" font-size="${size}" ${rank === '10' ? 'letter-spacing="-2"' : ''} fill="${suitColour(name)}">${rank}</text>`;
  const x = rank === '10' ? 0 : -10;
  return cardFront(
    `<g transform="translate(0 8) scale(.84)">${face(rank, name)}</g>${label(25, -49)}${suit(name, x, -57.5, 19)}<g transform="rotate(180)">${label(20, -50)}</g>`,
  );
}

/** For cards about 45 pixels wide: a rank and suit twice the size, and one simple picture. */
export function smallCard(rank: string, name: Suit): string {
  const isCourt = 'JQK'.includes(rank);
  const wide = rank === '10';
  const picture = isCourt
    ? `<g transform="translate(0 69) scale(1.24)">${bust(rank, name)}</g>`
    : suit(name, 0, 26, 62);
  return cardFront(
    `${picture}<text x="-45" y="-29" font-size="48" ${wide ? 'letter-spacing="-4"' : ''} fill="${suitColour(name)}">${rank}</text>${suit(name, wide ? 33 : 29, -46, wide ? 25 : 31)}`,
  );
}

const CARD_EDGE = '<rect x="-50" y="-70" width="100" height="140" rx="9" fill="#FFFCF3" stroke="#CDB68C"/>';
const GROUND = 'x="-43" y="-63" width="86" height="126" rx="5"';

export const cardBack = (place: Place) =>
  placed(place, `${CARD_EDGE}<rect ${GROUND} fill="#0E3B43"/><rect ${GROUND} fill="url(#p-back)"/>`);

/** The thank-you gift: our chest in gold. Few, bold shapes, so that it reads at 45 pixels wide. */
export const goldenBack = (place: Place) =>
  placed(
    place,
    `${CARD_EDGE}<rect ${GROUND} fill="#B83D31"/>
    <rect x="-37.5" y="-57.5" width="75" height="115" rx="4" fill="none" stroke="url(#g-gold)" stroke-width="4.5"/>
    <ellipse rx="37" ry="42" fill="url(#g-glow)" opacity=".75"/>
    <g transform="scale(1.1)">
      <path d="M-29-3V-9C-29-23-19-28-9-28H9C19-28 29-23 29-9V-3Z" fill="url(#g-gold)" stroke="#651D16" stroke-width="3" stroke-linejoin="round"/>
      <path d="M-28-3H28V23Q28 26 25 26H-25Q-28 26-28 23Z" fill="url(#g-gold)" stroke="#651D16" stroke-width="3" stroke-linejoin="round"/>
      <path d="M-17-27V25M17-27V25" stroke="#8E2C22" stroke-width="5"/><path d="M-29-3H29" stroke="#651D16" stroke-width="4"/>
      <path d="M-8-8H8V5Q8 11 0 14Q-8 11-8 5Z" fill="#FFF9E8" stroke="#651D16" stroke-width="2.5"/>
      <path d="M0-4a3.4 3.4 0 0 1 1.8 6.3L3 8H-3L-1.8 2.3A3.4 3.4 0 0 1 0-4Z" fill="#651D16"/>
    </g>
    ${coin(-18, -40, 8)}${coin(0, -44, 10)}${coin(18, -40, 8)}${coin(-11, 41, 10)}${coin(11, 42, 10)}`,
  );

export const coin = (x: number, y: number, r: number, mark = '') =>
  `<g transform="translate(${x} ${y}) scale(${r / 30})"><circle cx="2" cy="4" r="30" fill="#06222A" opacity=".3"/><circle r="30" fill="#B8740C"/><circle cy="-2" r="29" fill="url(#g-gold)"/><circle cy="-2" r="21.5" fill="none" stroke="#B8740C" stroke-width="2.5"/>${mark || `<use href="#s-diamond" transform="translate(0 -2) scale(.3)" fill="#B8740C"/>`}<path d="M-20-15A25 25 0 0 1-4-26" stroke="#FFF6D6" stroke-width="3.5" stroke-linecap="round" fill="none"/></g>`;

/** Chess pieces stand on 0,0. */
export const king = (fill: string, trim: string) => `
  <ellipse cx="6" cy="2" rx="40" ry="12" fill="#06222A" opacity=".32"/>
  <path d="M-32-4C-32 9 32 9 32-4L28-18H-28Z" fill="${fill}"/><ellipse cy="-18" rx="28" ry="8" fill="${fill}" stroke="${trim}" stroke-opacity=".35" stroke-width="1.5"/>
  <path d="M-20-20C-10-34-11-56-14-80H14C11-56 10-34 20-20C12-14-12-14-20-20Z" fill="${fill}"/>
  <ellipse cy="-81" rx="21" ry="6" fill="${fill}" stroke="${trim}" stroke-opacity=".4" stroke-width="1.5"/>
  <path d="M-13-85C-16-98-23-108-23-116C-12-124 12-124 23-116C23-108 16-98 13-85C6-81-6-81-13-85Z" fill="${fill}"/>
  <path d="M-23-116C-16-131 16-131 23-116C12-111-12-111-23-116Z" fill="${fill}"/><path d="M-23-116C-12-111 12-111 23-116" fill="none" stroke="${trim}" stroke-opacity=".5" stroke-width="2"/>
  <path d="M-4-124V-134H-12V-142H-4V-151H4V-142H12V-134H4V-124Z" fill="url(#g-gold)" stroke="${trim}" stroke-opacity=".3"/>`;

export const knight = (fill: string, trim: string, eye: string) => `
  <ellipse cx="6" cy="2" rx="40" ry="12" fill="#06222A" opacity=".32"/>
  <path d="M-32-4C-32 9 32 9 32-4L28-18H-28Z" fill="${fill}"/><ellipse cy="-18" rx="28" ry="8" fill="${fill}" stroke="${trim}" stroke-opacity=".5" stroke-width="1.5"/>
  <path d="M-22-20C-24-42-6-50-5-66C-13-61-19-62-24-57C-29-51-40-55-41-63C-42-70-33-76-28-88C-25-97-16-105-5-108L-3-121L7-109C27-103 34-82 32-60C31-42 24-32 23-20C14-14-14-14-22-20Z" fill="${fill}"/>
  <path d="M7-109C27-103 34-82 32-60C31-42 24-32 23-20C18-17 14-16 10-16C20-42 24-80 1-107Z" fill="${trim}" opacity=".45"/>
  <circle cx="-13" cy="-86" r="3.6" fill="${eye}"/><path d="M-37-64L-31-66" stroke="${eye}" stroke-width="2.4" stroke-linecap="round"/>`;
