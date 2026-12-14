import { tuning } from '../config/tuning';
import type { Candidate } from '../sources/types';

/**
 * Fast start (Matt 2026-12-14, "swiping good cards within 30 seconds"): the commander page's strongest cards,
 * picked to go in the pool first so the feed can show a card while the rest of the pool loads.
 * Synergy leads (cards that make the deck its own come first in the feed anyway), play rate breaks ties.
 * One Scryfall collection lookup's worth (75), so it costs a single request.
 */
export function earlyCards(found: Candidate[], n = tuning.feed.fastStartCards): Candidate[] {
  const score = (c: Candidate) => (c.signals['edhrec.synergy'] ?? 0) + 0.5 * (c.signals['edhrec.inclusion'] ?? 0);
  return [...found].sort((a, b) => score(b) - score(a)).slice(0, n);
}
