import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search } from '../data/cards';
import { conceptQueries } from '../engine/concept';

/**
 * Bracket 1 concept: search Scryfall for the idea's words (names, types, text, flavor text,
 * artist) in your colors, with your own rules applied (no rares, one set...), most-played first.
 */
export async function gather(ctx: SourceContext): Promise<Candidate[]> {
  const out = new Map<string, Candidate>();
  for (const q of conceptQueries(ctx.deck.concept)) {
    const cards = await search(`${q} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:basic${companionQuery(ctx.deck.companion)}`, tuning.concept.searchPages).catch(() => []);
    for (const c of cards) if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
  }
  return [...out.values()];
}

export const conceptSource: CardSource = { id: 'concept', label: 'Your concept', gather, refresh: gather };
