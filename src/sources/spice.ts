import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search, cached } from '../data/cards';
import { themeOfFeature, themeDef } from '../engine/themes';
import { deckFeatureCounts, spiceOf } from '../engine/score';

/**
 * Deep cuts: random-order Scryfall searches for cards that share your
 * deck's most common mechanics (creature types, keywords, themes).
 * Only runs at spice levels with deepPages > 0.
 */
export function mechanicQuery(f: string): string | null {
  const [kind, v] = f.split(':');
  if (kind === 'sub') return `t:${v}`;
  if (kind === 'kw') return `keyword:"${v}"`;
  const t = themeOfFeature(f);
  return t ? themeDef(t)!.query : null;
}

async function deepCuts(ctx: SourceContext): Promise<Candidate[]> {
  const pages = spiceOf(ctx.deck).deepPages;
  if (!pages) return [];
  const counts = deckFeatureCounts(ctx.deck, cached);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, tuning.spice.topMechanics);
  const out: Candidate[] = [];
  for (const [f] of top) {
    const q = mechanicQuery(f);
    if (!q) continue;
    const cards = await search(`${q} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`, pages, 'random');
    for (const c of cards) out.push({ name: c.name, signals: {}, reasons: [] });
  }
  return out;
}

export const spiceSource: CardSource = { id: 'spice', label: 'Deep cuts', gather: deepCuts, refresh: deepCuts };
