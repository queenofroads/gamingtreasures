/** The marks the word games put on letters, for TableArt's `more`. Each is 40 by 40 about 0,0. */
import { CORAL, INK, coin } from '../art/shapes';

export const MARKS =
  `<g id="mark-coin">${coin(0, 0, 18)}</g>` +
  '<g id="mark-compass"><circle cx="1" cy="2.5" r="18" fill="#06222A" opacity=".3"/><circle r="18" fill="#B8740C"/>' +
  '<circle r="16.5" fill="url(#g-gold)"/><circle r="12.8" fill="#10444D"/>' +
  `<g transform="rotate(35)"><path d="M0-13.5L5.2 0H-5.2Z" fill="${CORAL}"/><path d="M0 13.5L5.2 0H-5.2Z" fill="#FFF6DF"/></g>` +
  `<circle r="2" fill="${INK}"/></g>` +
  '<g id="mark-none"><circle r="4.5" fill="currentColor"/></g>';
