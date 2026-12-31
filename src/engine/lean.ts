import { tuning } from '../config/tuning';
import type { Deck, DeckAction } from '../data/types';

/** A no while branching off (engine/branch.ts) is about that one ask, not the deck: nothing the main feed learns from counts it. */
export const branchNo = (a: DeckAction): boolean => a.kind === 'swipe' && !!a.branch && a.dir === 'left';

/** After a branch you added from, the cards left in it sit higher in the main feed for a while: 1 at first, fading to 0. */
export function leanOn(deck: Deck, name: string): number {
  const l = deck.lean;
  if (!l || !l.names.includes(name)) return 0;
  return Math.max(0, 1 - ((deck.swipeCount ?? 0) - l.at) / tuning.branch.leanSwipes);
}
