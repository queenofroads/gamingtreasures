import type { Page } from '@playwright/test';
import type { Suit } from '../../src/games/cards';
import type { PlayingCard, SolitaireState } from '../../src/games/solitaire/engine';

const SAVE = 'gt:game:solitaire';

export const card = (id: string, up = true): PlayingCard => ({
  id,
  suit: id[0] as Suit,
  rank: Number(id.slice(1)),
  up,
});
const run = (suit: string, length: number) =>
  Array.from({ length }, (_, i) => card(`${suit}${i + 1}`));

/** Only the four kings and the queen of spades are left to play. */
export const nearlyWon = (): SolitaireState => ({
  drawCount: 1,
  stock: [],
  waste: [],
  foundations: [run('S', 11), run('H', 12), run('D', 12), run('C', 12)],
  tableau: [[card('H13'), card('S12')], [card('S13')], [card('D13')], [card('C13')], [], [], []],
  moves: 120,
});

/** Thirteen face-up cards on six face-down ones: the tallest column there can be. */
export const tallColumn = (): SolitaireState => {
  const column = Array.from({ length: 13 }, (_, i) => card(`${i % 2 ? 'H' : 'S'}${13 - i}`));
  const used = new Set(column.map((c) => c.id));
  const rest = ['S', 'H', 'D', 'C'].flatMap((s) => run(s, 13)).filter((c) => !used.has(c.id));
  const hidden = rest.splice(0, 6).map((c) => ({ ...c, up: false }));
  return {
    drawCount: 1,
    stock: rest.map((c) => ({ ...c, up: false })),
    waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], [...hidden, ...column]],
    moves: 40,
  };
};

/** Stored before the first visit only, so a reload meets whatever the game left. */
export const seedSave = (page: Page, text: string) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, value!);
    },
    [SAVE, text],
  );
export const seedState = (page: Page, data: SolitaireState) =>
  seedSave(page, JSON.stringify({ version: 1, savedAt: Date.now(), data }));
