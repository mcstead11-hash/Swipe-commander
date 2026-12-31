import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import type { DeckStats } from './stats';
import { halfwayDue } from './halfway';

/**
 * Past halfway, a long run of skips means the feed has little left you want. Offer Finish My Deck then, a few
 * times per deck at most and well apart (tuning.finishOffer). Saying no keeps swiping as it was.
 */
export function finishOfferDue(deck: Deck, stats: Pick<DeckStats, 'size' | 'nonland' | 'avgMv' | 'pickedLands'>): boolean {
  const F = tuning.finishOffer;
  if (!F.on || !mayOffer(deck) || deck.mode !== 'build' || stats.size < F.from || stats.size >= 100 || halfwayDue(deck, stats)) return false;
  const last = deck.history.filter((a) => a.kind === 'swipe' && !a.branch).slice(-F.lastSwipes);
  return last.length === F.lastSwipes && last.filter((a) => a.kind === 'swipe' && a.dir === 'right').length <= F.maxAdds;
}

const offers = (deck: Deck) => deck.finishOffers ?? (deck.finishOffer ? { n: 1, at: 0 } : undefined);
function mayOffer(deck: Deck): boolean {
  const o = offers(deck), F = tuning.finishOffer;
  return !o || (o.n < F.max && (deck.swipeCount ?? 0) - o.at >= F.again);
}
/** The deck change that records an offer. */
export const offered = (deck: Deck): Partial<Deck> => ({ finishOffer: true, finishOffers: { n: (offers(deck)?.n ?? 0) + 1, at: deck.swipeCount ?? 0 } });
