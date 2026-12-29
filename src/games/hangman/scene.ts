/** The parts of the raft scene, drawn as on the game's cover. The table moves them as water comes in. */
import { CORAL, GOLD, INK, SAND } from '../../art/shapes';

const log = (i: number) =>
  `<rect x="${78 + (i % 2) * 5}" y="${146 + i * 9}" width="${166 - (i % 2) * 9}" height="11" rx="5.5" fill="${i % 2 ? '#C58A3A' : '#E0A64C'}"/><path d="M${98 + i * 13} ${152 + i * 9}h34" stroke="#9A6420" stroke-width="1.6" stroke-linecap="round"/>`;

const HEAD =
  `<circle cy="-46" r="13" fill="#F4CFA0"/><path d="M-13-48C-13-66 13-66 13-48C6-54-6-54-13-48Z" fill="#5B3417"/><circle cx="-4" cy="-45" r="1.8" fill="${INK}"/><circle cx="5" cy="-45" r="1.8" fill="${INK}"/>` +
  '<path d="M-4-40.5C-2-37 3-37 5-40.5" fill="none" stroke="#8E2C22" stroke-width="2" stroke-linecap="round"/>';

const SHORELINE =
  'M-200 184C-150 174-90 190-60 182S-20 188 0 182C30 172 54 190 88 181S150 172 186 183S254 176 280 184S330 178 360 184S430 176 480 183S560 178 600 184';

export const SCENE =
  `<g id="raft-sky"><circle cx="258" cy="50" r="58" fill="${SAND}" opacity=".08"/><circle cx="258" cy="50" r="40" fill="${SAND}" opacity=".12"/><circle cx="258" cy="50" r="26" fill="#FBF0D8"/><circle cx="250" cy="44" r="5" fill="#E8D5AC"/><circle cx="266" cy="57" r="3.5" fill="#E8D5AC"/>` +
  `<g fill="${SAND}" opacity=".7"><circle cx="30" cy="40" r="1.6"/><circle cx="84" cy="22" r="1.2"/><circle cx="66" cy="84" r="1.4"/><circle cx="-40" cy="66" r="1.5"/><circle cx="-90" cy="28" r="1.4"/><circle cx="330" cy="92" r="1.4"/><circle cx="372" cy="36" r="1.6"/><circle cx="410" cy="80" r="1.2"/></g>` +
  // The shore the sailor is making for.
  '<path d="M262 154C280 138 300 134 318 137C352 128 400 134 470 154Z" fill="#0A3039"/><path d="M300 138C302 122 299 112 293 103" fill="none" stroke="#0A3039" stroke-width="4"/><path d="M293 104C282 94 272 98 268 107C278 103 286 104 293 104C284 110 283 116 284 122C290 116 293 110 293 104C302 107 307 113 308 120C310 110 303 103 293 104C302 97 311 98 317 104C311 93 300 93 293 104Z" fill="#0A3039"/></g>' +
  '<path id="raft-sea-far" d="M-200 150C-120 140-60 156 0 150C40 140 70 158 110 148S200 142 240 152S330 146 360 150S440 142 520 150V460H-200Z" fill="#2B7C80"/>' +
  `<g id="raft-mast"><path d="M159 150V34" stroke="#7A4A1C" stroke-width="8" stroke-linecap="round"/><path d="M166 40C220 56 222 104 166 126Z" fill="#06222A" opacity=".18"/><path d="M165 38C212 54 214 100 165 122C176 96 176 62 165 38Z" fill="url(#g-ivory)"/><path d="M177 64C190 68 196 76 197 82L176 90C178 82 178 72 177 64Z" fill="${CORAL}"/><path d="M155 36L118 28L155 20Z" fill="${CORAL}"/></g>` +
  `<g id="raft-sailor"><path d="M-13 0C-13-24-9-34 0-34S13-24 13 0Z" fill="${GOLD}"/><path d="M-10-27L-27-48M10-27L24-14" stroke="#F4CFA0" stroke-width="7" stroke-linecap="round"/>${HEAD}</g>` +
  `<g id="raft-logs">${[0, 1, 2, 3].map(log).join('')}<path d="M100 144V186M222 144V182" stroke="${SAND}" stroke-width="5"/></g>` +
  `<path id="raft-sea-near" d="${SHORELINE}V460H-200Z" fill="#175A63"/>` +
  // Below the raft: two fish and some weed, for a tall drawing.
  '<g id="raft-deep"><path d="M66 262C62 246 70 240 65 226M74 262C80 250 72 244 78 234M262 262C257 248 266 242 260 230" fill="none" stroke="#2B7C80" stroke-width="5" stroke-linecap="round"/><path d="M96 228C104 219 118 219 126 228C118 237 104 237 96 228ZM98 228L87 220V236Z" fill="#E8604C"/><circle cx="118" cy="226" r="1.6" fill="#0B2A31"/><g transform="translate(-46 22)"><path d="M212 214C205 207 193 207 186 214C193 221 205 221 212 214ZM210 214L220 207V221Z" fill="#F2B632"/><circle cx="193" cy="212" r="1.4" fill="#0B2A31"/></g><g fill="none" stroke="#A9DCCB" stroke-width="1.6" opacity=".7"><circle cx="138" cy="214" r="3"/><circle cx="145" cy="203" r="2"/></g></g>' +
  `<path id="raft-foam" d="${SHORELINE}" fill="none" stroke="#A9DCCB" stroke-width="3"/>` +
  // Afloat in a life ring, on the way to the shore.
  `<g id="raft-ring"><ellipse rx="31" ry="9" fill="none" stroke="#E3D3B0" stroke-width="12"/><path d="M-12 4C-12-22-9-34 0-34S12-22 12 4Z" fill="${GOLD}"/><path d="M-10-26L-25-46M10-26L25-46" stroke="#F4CFA0" stroke-width="7" stroke-linecap="round"/>${HEAD}<path d="M-31 0A31 9 0 0 0 31 0" fill="none" stroke="#FFF6DF" stroke-width="12"/><path d="M-22 6.4L-13 8.2M13 8.2L22 6.4" stroke="${CORAL}" stroke-width="12"/><path d="M-52 19C-36 13-20 23-4 18S28 23 52 17" fill="none" stroke="#A9DCCB" stroke-width="3" stroke-linecap="round"/></g>` +
  `<g id="life-ring"><circle r="12" fill="none" stroke="#FFF6DF" stroke-width="9"/><circle r="12" fill="none" stroke="${CORAL}" stroke-width="9" stroke-dasharray="7 11.85" stroke-dashoffset="-6"/></g>`;
