import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import type { CardSource, Candidate, Narrow, SourceContext } from './types';
import { search } from '../data/cards';
import { addRoleCards, loadRoleIndex, roleQuery } from '../engine/roles';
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
    const cards = await loadRoleIndex(ctx.identity, formatQuery(ctx.deck), colorQuery(ctx.identity, ctx.deck), { urgent: ctx.cutting });
    return cards.filter((c) => !c.isLand).map(toCandidate);
  },
  async more(ctx: SourceContext, page: number) {
    // Each "page" pulls the next most-played nonland cards in your colors.
    const q = `${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    return cards.slice(page * PAGE).map(toCandidate);
  },
  async moreOf(ctx: SourceContext, narrow: Narrow, page: number) {
    const what = narrow.kind === 'type' ? `t:${narrow.type.toLowerCase()}` : roleQuery(narrow.role);
    if (!what) return [];
    const q = `${what} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    if (narrow.kind === 'role') addRoleCards(cards, narrow.role); // so the feed knows they have the role
    return cards.slice(page * PAGE).map(toCandidate);
  },
};
