/** The words played lately, newest last, so that a new game can bring another. */
import { getSetting, setSetting } from '../../lib/storage';
import { CATEGORIES } from './words';

const KEY = 'hangman:recent';
const MOST = CATEGORIES.reduce((sum, c) => sum + c.words.length, 0);

export function recentWords(): string[] {
  const stored = getSetting<unknown>(KEY, []);
  return Array.isArray(stored) ? stored.filter((word) => typeof word === 'string') : [];
}

export function noteWord(word: string): void {
  setSetting(KEY, [...recentWords().filter((w) => w !== word), word].slice(-MOST));
}
