/** What the pit is dug through: a sandy surface, then seven layers, each darker than the last. */
import { CORAL } from '../../art/shapes';

const LAYERS = ['#7c5a35', '#6d4c30', '#5d3f2d', '#4c3530', '#3b3036', '#2a2c38', '#1b2732'];

/** The top edge of a layer rolls a little, each one differently. */
const edge = (i: number) => {
  const y = i * 100;
  const d = i % 2 ? 7 : -7;
  return `M0 ${y}C70 ${y + d} 130 ${y + d} 200 ${y}S330 ${y - d} 400 ${y}S530 ${y + d} 600 ${y}`;
};
const layer = (fill: string, i: number) =>
  `<path d="${edge(i)}V710H0Z" fill="${fill}"/>` +
  (i ? `<path d="${edge(i)}" fill="none" stroke="#F6E7C8" stroke-opacity=".16" stroke-width="2.5"/>` : '');

/** The ground is drawn stretched over the seven rows, 600 by 700. */
export const GROUND =
  `<g id="pit-ground">${LAYERS.map(layer).join('')}</g>` +
  // On the surface: the cross on the map, with a shovel standing in it.
  `<path id="pit-cross" d="M-14 14C-5 19 5 22 14 28M14 13C5 19-5 23-14 29" fill="none" stroke="${CORAL}" stroke-width="6" stroke-linecap="round"/>` +
  '<g id="pit-shovel" transform="rotate(12)"><path d="M0-46V0" stroke="#7A4A1C" stroke-width="5" stroke-linecap="round"/><path d="M-9-47H9" stroke="#7A4A1C" stroke-width="6" stroke-linecap="round"/><path d="M-10-4H10V10C10 18 4 22 0 25C-4 22-10 18-10 10Z" fill="#4E6A70"/><path d="M0-4H10V10C10 18 4 22 0 25Z" fill="#36525A"/></g>';
