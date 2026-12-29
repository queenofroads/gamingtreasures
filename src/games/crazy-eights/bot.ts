import { type DeckCard, type Suit } from '../cards';
import type { BotLevel } from '../types';
import { handValue, movesFor, type CrazyEightsView, type Move } from './engine';

/**
 * One sensible level; `level` is accepted so every bot has the same signature.
 * It keeps eights back, sheds costly cards and steers towards the suit it holds most of.
 */
export function chooseMove(view: CrazyEightsView, _level: BotLevel, random: () => number): Move {
  // With no card to play this is the single draw or pass.
  const moves = movesFor(view);

  const score = (m: Move): number => {
    if (m.type !== 'play') return 0;
    const card = view.hand.find((c) => c.id === m.card)!;
    const rest = view.hand.filter((c) => c !== card);
    if (!rest.length) return Infinity;
    // An eight is worth keeping until the hand is almost gone.
    const eight = card.rank === 8 && rest.length > 1 ? -1000 : 0;
    const suit: Suit = m.suit ?? card.suit;
    // Eights follow any suit, so they say nothing about which suit to steer towards.
    const held = rest.filter((c) => c.rank !== 8 && c.suit === suit).length;
    return eight + held * 20 + handValue([card]) + unseenPenalty(view, suit);
  };

  let best: Move[] = [];
  let bestScore = -Infinity;
  for (const m of moves) {
    const value = score(m);
    if (value > bestScore) [best, bestScore] = [[m], value];
    else if (value === bestScore) best.push(m);
  }
  return best[Math.floor(random() * best.length)] ?? { type: 'pass' };
}

/** Lower when many cards of the suit are still unseen, so opponents are likelier to hold it. */
function unseenPenalty(view: CrazyEightsView, suit: Suit): number {
  const seen = (c: DeckCard) => c.suit === suit;
  const unseen = 13 - view.hand.filter(seen).length - view.played.filter(seen).length;
  return -unseen / 2;
}
