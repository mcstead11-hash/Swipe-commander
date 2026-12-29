import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { previewQuery } from '../engine/rules';
import { inDecks } from '../engine/ruleDecks';
import { search } from '../data/cards';
import type { CardSource, Candidate, SourceContext } from './types';

/** Your Show More rules (Profile > My Rules): their most-played cards in your colors, so there's something to show more of. */
async function gather(ctx: SourceContext): Promise<Candidate[]> {
  const out = new Map<string, Candidate>();
  for (const r of ctx.settings.rules || []) {
    const q = r.mode === 'more' && !r.off && inDecks(ctx.deck, r.decks) ? previewQuery(r).q : '';
    if (!q) continue;
    for (const c of await search(`${q} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:basic${companionQuery(ctx.deck.companion)}`, 1).catch(() => []))
      if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
  }
  return [...out.values()];
}

export const rulesSource: CardSource = { id: 'rules', label: 'Your rules', gather };
