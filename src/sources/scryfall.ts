import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import type { CardSource, Candidate, SourceContext } from './types';
import { search, identityQuery } from '../data/cards';
import { loadRoleIndex } from '../engine/roles';
import type { Card } from '../data/types';

/**
 * Scryfall: the role index (otag searches) seeds candidates for every role,
 * and paged searches by popularity make the feed endless.
 */

const PAGE = 175; // cards in one Scryfall search page

function toCandidate(c: Card): Candidate {
  const pop = c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0;
  return { name: c.name, signals: { 'scryfall.popularity': pop }, reasons: [] };
}

export const scryfallSource: CardSource = {
  id: 'scryfall',
  label: 'Scryfall',
  async gather(ctx: SourceContext) {
    const cards = await loadRoleIndex(ctx.identity, formatQuery(ctx.deck));
    return cards.filter((c) => !c.isLand).map(toCandidate);
  },
  async more(ctx: SourceContext, page: number) {
    // Each "page" pulls the next most-played nonland cards in your colors.
    const q = `id<=${identityQuery(ctx.identity)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    return cards.slice(page * PAGE).map(toCandidate);
  },
  async moreOfType(ctx: SourceContext, type: string, page: number) {
    const q = `t:${type.toLowerCase()} id<=${identityQuery(ctx.identity)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    return cards.slice(page * PAGE).map(toCandidate);
  },
};
