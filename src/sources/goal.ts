import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search } from '../data/cards';
import type { FetchOpts } from '../data/http';
import { mechanicQuery } from './spice';
import { addCardOtags } from '../engine/roles';
import { bodyQuery, CHEAPER, textQuery } from '../engine/goalBodies';

/**
 * Deck goal: "What do you want this deck to do?" becomes mechanics (e.g.
 * theme:landfall). Search Scryfall for each one in your colors, most-played
 * first, so the feed has plenty of on-goal cards to rank, not only what
 * EDHREC happens to list for the commander.
 */
export function goalQueries(features: string[]): string[] {
  return features
    .filter((f) => !f.startsWith('role:'))
    .map((f) => (f.startsWith('otag:') ? `otag:${f.slice(5)}` : f.startsWith('body:') ? bodyQuery(f) : f.startsWith('text:') ? textQuery(f) : mechanicQuery(f)))
    .filter((q): q is string => !!q)
    .slice(0, tuning.goal.feed.maxMechanics);
}

/** `onStep(done, total)` reports each finished search (drives the goal step's progress bar). */
export async function gather(ctx: SourceContext, onStep?: (done: number, total: number) => void, opts: FetchOpts = {}): Promise<Candidate[]> {
  const qs = goalQueries(ctx.deck.vision?.goalFeatures || []);
  const out = new Map<string, Candidate>();
  let done = 0;
  // Asked all at once (saved answers come back together); read in the goal's order.
  const found = await Promise.all(qs.map(async (q) => {
    const cards = await search(`${q} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`, tuning.goal.feed.searchPages, 'edhrec', opts);
    onStep?.(++done, qs.length);
    return cards;
  }));
  qs.forEach((q, i) => {
    const tag = /^otag:([a-z0-9-]+)$/.exec(q)?.[1] ?? (q === bodyQuery('body:discount') ? CHEAPER : undefined);
    for (const c of found[i]) {
      if (tag) addCardOtags(c.name, [tag]); // found by an otag search, so it has that otag
      if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
    }
  });
  return [...out.values()];
}

export const goalSource: CardSource = { id: 'goal', label: 'Your goal', gather: (ctx) => gather(ctx), refresh: (ctx) => gather(ctx) };
