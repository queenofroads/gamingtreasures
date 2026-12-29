import { ANSWERS } from './answers';

const ADDRESS = '/treasure-word/words.txt';
const PATIENCE = 20_000;

/** Throws when the list cannot be had, or when something else came back in its place. */
export async function loadWords(): Promise<string[]> {
  const response = await fetch(ADDRESS, { signal: AbortSignal.timeout(PATIENCE) });
  if (!response.ok) throw new Error(`The word list answered ${response.status}`);
  const words = (await response.text()).trim().split('\n');
  const known = new Set(words);
  if (!ANSWERS.every((answer) => known.has(answer))) throw new Error('That is not the word list');
  return words;
}
