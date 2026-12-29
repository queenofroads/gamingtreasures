/**
 * The words Treasure Word accepts, one per line. A file fetched as text, because a script that
 * failed to load cannot be asked for again in every browser.
 */
import { WORDS } from '../../games/treasure-word/words';

export const GET = () => new Response(WORDS.join('\n'));
