import { describe, expect, it } from 'vitest';
import { GAMES, searchGames } from '../../src/games/catalog';

const slugs = (query: string, category: Parameters<typeof searchGames>[1]) =>
  searchGames(query, category).map((g) => g.slug);

describe('GAMES', () => {
  it('lists the 13 games in the order of the design, with their type and players', () => {
    expect(GAMES.map((g) => [g.slug, g.name, g.category, g.players])).toEqual([
      ['solitaire', 'Solitaire', 'cards', '1 player'],
      ['freecell', 'FreeCell', 'cards', '1 player'],
      ['spades', 'Spades', 'cards', 'You + 3 bots'],
      ['hearts', 'Hearts', 'cards', 'You + 3 bots'],
      ['crazy-eights', 'Crazy Eights', 'cards', 'You + 1 to 3 bots'],
      ['checkers', 'Checkers', 'board', 'Bot or same device'],
      ['chinese-checkers', 'Chinese Checkers', 'board', 'Bots or same device'],
      ['chess', 'Chess', 'board', 'Bot or same device'],
      ['four-in-a-row', 'Four in a Row', 'board', 'Bot or same device'],
      ['minesweeper', 'Minesweeper', 'puzzles', '1 player'],
      ['sudoku', 'Sudoku', 'puzzles', '1 player'],
      ['hangman', 'Hangman', 'puzzles', '1 player'],
      ['treasure-word', 'Treasure Word', 'puzzles', '1 player'],
    ]);
  });

  it('has 13 unique slugs', () => {
    expect(GAMES).toHaveLength(13);
    expect(new Set(GAMES.map((g) => g.slug)).size).toBe(13);
  });

  it('marks a game as ready exactly when it has a page', () => {
    const pages = Object.keys(import.meta.glob('../../src/pages/*.astro')).map((path) => path.split('/').at(-1)!.slice(0, -6));
    expect(GAMES.filter((g) => g.ready).map((g) => g.slug)).toEqual(GAMES.map((g) => g.slug).filter((s) => pages.includes(s)));
  });

  it('gives every game a blurb', () => {
    expect(GAMES.filter((g) => g.blurb.trim() === '')).toEqual([]);
  });
});

describe('searchGames', () => {
  it('returns every game for an empty query', () => {
    expect(searchGames('', 'all')).toEqual(GAMES);
  });

  it('finds a game by another name, ignoring case and outer spaces', () => {
    expect(slugs(' KLONDIKE ', 'all')).toEqual(['solitaire']);
    expect(slugs('draughts', 'all')).toEqual(['checkers']);
  });

  it('finds a game by part of its name', () => {
    expect(slugs('word', 'all')).toEqual(['treasure-word']);
  });

  it('filters by category', () => {
    expect(slugs('', 'board')).toEqual(['checkers', 'chinese-checkers', 'chess', 'four-in-a-row']);
  });

  it('applies the query and the category together', () => {
    expect(slugs('klondike', 'board')).toEqual([]);
  });

  it('returns nothing when nothing matches', () => {
    expect(searchGames('zzz', 'all')).toEqual([]);
  });
});
