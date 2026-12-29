import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { ruleBreakQuery } from '../engine/rulebreaker';
import { tuning } from '../config/tuning';
import type { CardSource, SourceContext } from './types';
import { search } from '../data/cards';

/** Rulebreaker commanders: the off-color cards only they can run, which the usual searches would mostly bury. */
async function gather(ctx: SourceContext) {
  const q = ruleBreakQuery(ctx.deck);
  if (!q) return [];
  const cards = await search(`${q} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`, tuning.rulebreaker.searchPages);
  return cards.map((c) => ({ name: c.name, signals: { 'scryfall.popularity': c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0 }, reasons: [] }));
}

export const rulebreakerSource: CardSource = { id: 'rulebreaker', label: 'Rulebreaker', gather };
