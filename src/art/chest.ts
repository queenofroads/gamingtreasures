import { card, coin, king } from './shapes';

/** The open treasure chest, about 330 by 290, in the parts that move when it opens. */

export const CHEST_DEFS = `
<linearGradient id="m-front" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#F27A63"/><stop offset="1" stop-color="#BF4133"/></linearGradient>
<linearGradient id="m-inside" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4A1613"/><stop offset="1" stop-color="#C46A1C"/></linearGradient>`;

/** Seen from inside. It hinges along the back edge, from 86,78 to 300,92. */
export const CHEST_LID = `
<path d="M300 92C356 74 352-6 288-28L278-20Z" fill="#8E2C22"/>
<path d="M300 92C356 74 352-6 288-28" fill="none" stroke="#C98412" stroke-width="9"/>
<path d="M86 78C62 50 56 4 72-34C130-52 230-46 288-28C300 10 304 50 300 92Z" fill="url(#m-inside)"/>
<path d="M148 82C128 44 126 0 136-42M232 88C226 48 224 4 220-42" fill="none" stroke="#C98412" stroke-width="9" opacity=".75"/>
<path d="M86 78C62 50 56 4 72-34C130-52 230-46 288-28C300 10 304 50 300 92" fill="none" stroke="url(#g-gold)" stroke-width="11" stroke-linejoin="round"/>`;

/** The lid when it is down, seen from the front. Drawn before the body, whose rim covers its edge. */
export const CHEST_SHUT = `
<path d="M220 134C212 84 232 40 262 38C292 38 308 60 300 92Z" fill="#8E2C22"/>
<path d="M0 112C-6 62 10 20 44 14L262 38C232 40 212 84 220 134Z" fill="url(#m-front)"/>
<path d="M1 84L215 104M12 46L225 70" stroke="#8E2C22" stroke-width="3" fill="none"/>
<path d="M36 116C30 68 44 26 76 18L98 20C66 28 52 70 58 118ZM160 128C154 82 170 40 200 31L222 34C192 42 177 84 183 130Z" fill="url(#g-gold)"/>
<path d="M220 134C212 84 232 40 262 38C292 38 308 60 300 92" fill="none" stroke="url(#g-gold)" stroke-width="10" stroke-linejoin="round"/>
<path d="M0 112C-6 62 10 20 44 14L262 38" fill="none" stroke="#C98412" stroke-width="6" stroke-linejoin="round"/>
<g fill="#8A5706"><circle cx="46" cy="92" r="4"/><circle cx="62" cy="42" r="4"/><circle cx="170" cy="105" r="4"/><circle cx="186" cy="56" r="4"/></g>`;

export const CHEST_INSIDE = `
<path d="M0 112L86 76L300 92L220 134Z" fill="#6B2A12"/>
<ellipse cx="156" cy="92" rx="190" ry="120" fill="url(#g-glow)" opacity=".8"/>`;

export const CHEST_TREASURE = [
  card({ x: 98, y: 28, rot: -21, scale: 0.82 }, 'A', 'spade'),
  card({ x: 146, y: 16, rot: -3, scale: 0.86 }, 'Q', 'heart'),
  `<g transform="translate(214 92) rotate(9) scale(.92)">${king('url(#g-ivory)', '#7A5A22')}</g>`,
  coin(74, 98, 22), coin(268, 92, 20), coin(112, 92, 25), coin(154, 94, 26), coin(238, 104, 24),
  coin(92, 116, 24), coin(196, 108, 26), coin(134, 118, 26), coin(172, 128, 24), coin(222, 122, 20),
].join('');

export const CHEST_BODY = `
<path d="M0 112L220 134L215 246L9 218Z" fill="url(#m-front)"/>
<path d="M220 134L300 92L293 202L215 246Z" fill="#8E2C22"/>
<path d="M4 148L218 172M7 184L217 210" stroke="#8E2C22" stroke-width="3"/>
<path d="M219 172L298 128M217 210L295 165" stroke="#651D16" stroke-width="3"/>
<path d="M36 116L58 118L62 225L41 222ZM160 128L183 130L181 241L159 238Z" fill="url(#g-gold)"/>
<path d="M254 116L268 109L263 219L250 226Z" fill="#C98412"/>
<path d="M0 112L220 134L300 92" fill="none" stroke="#FFE08A" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M9 218L215 246L293 202" fill="none" stroke="#C98412" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M220 134L215 246" stroke="#F2B632" stroke-width="9"/>
<g fill="#8A5706"><circle cx="49" cy="140" r="4"/><circle cx="51" cy="205" r="4"/><circle cx="171" cy="152" r="4"/><circle cx="170" cy="221" r="4"/></g>
<path d="M92 116L132 120V156Q111 176 92 152Z" fill="url(#g-gold)" stroke="#8A5706" stroke-width="2.5"/>
<path d="M112 132a6 6 0 0 1 3 11l3 13h-12l3-13a6 6 0 0 1 3-11Z" fill="#4A1613"/>
${coin(8, 250, 17)}${coin(42, 262, 21)}${coin(250, 262, 20)}${coin(306, 226, 17)}`;
