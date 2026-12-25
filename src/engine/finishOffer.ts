import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import type { DeckStats } from './stats';
import { halfwayDue } from './halfway';

/**
 * Past halfway, a long run of skips means the feed has little left you want. Offer Finish My Deck then, once per
 * deck (tuning.finishOffer). Saying no keeps swiping as it was.
 */
export function finishOfferDue(deck: Deck, stats: Pick<DeckStats, 'size' | 'nonland' | 'avgMv' | 'pickedLands'>): boolean {
  const F = tuning.finishOffer;
  if (!F.on || deck.finishOffer || deck.mode !== 'build' || stats.size < F.from || stats.size >= 100 || halfwayDue(deck, stats)) return false;
  const last = deck.history.filter((a) => a.kind === 'swipe').slice(-F.lastSwipes);
  return last.length === F.lastSwipes && last.filter((a) => a.kind === 'swipe' && a.dir === 'right').length <= F.maxAdds;
}
