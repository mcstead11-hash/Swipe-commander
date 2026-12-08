import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';

/**
 * Spacing for cards that come back (Matt 2026-12-08): a card you skipped, or a signpost card you passed, comes back
 * after a rest, but never in a clump. At most one of them in any run of tuning.feed.resurfaceEvery cards.
 */

/** A card you've already said no to once (a skip, or a signpost you didn't pick). */
export const isResurfaced = (deck: Deck, name: string) => deck.skipped.includes(name) || !!deck.vision?.passed?.includes(name);

/**
 * May a coming-back card go at this spot? `before`: the cards already lined up ahead of this spot (on screen, then
 * the buffer), oldest first. Past swipes in the deck's history count too.
 */
export function resurfaceAllowed(deck: Deck, before: string[] = []): boolean {
  const every = tuning.feed.resurfaceEvery;
  if (!(every > 1)) return true;
  let gap = 0; // fresh cards since the last coming-back one
  for (let i = before.length - 1; i >= 0; i--) {
    if (isResurfaced(deck, before[i])) return false;
    if (++gap >= every - 1) return true;
  }
  const h = deck.history;
  for (let i = h.length - 1; i >= 0; i--) {
    const a = h[i];
    if (a.kind !== 'swipe') continue;
    // prevSkip: it had been skipped before this swipe. A passed signpost stays on the passed list.
    if (a.prevSkip || deck.vision?.passed?.includes(a.name)) return false;
    if (++gap >= every - 1) return true;
  }
  return true;
}
