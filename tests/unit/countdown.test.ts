import { expect, it } from 'vitest';
import { untilMidnight } from '../../src/games/treasure-word/countdown';

it.each([
  [18, 48, 0, '5 hours 12 minutes'],
  [23, 0, 0, '1 hour'],
  [23, 58, 0, '2 minutes'],
  [23, 59, 30, '1 minute'],
  [0, 0, 0, '24 hours'],
])('at %i:%i:%i the next word is %4$s away', (h, m, s, text) => {
  expect(untilMidnight(new Date(2027, 0, 5, h, m, s))).toBe(text);
});
