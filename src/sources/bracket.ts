import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search } from '../data/cards';
import { bracketOf } from '../engine/power';

/**
 * Bracket: so the pool holds what decks at your bracket play. Game Changers from bracket 3;
 * fast mana, efficient tutors and free spells from 4; cheap interaction from 5 (most-played first).
 * Scoring decides how much they're favored (engine/power.ts); this only makes sure they're there.
 */
export function bracketQueries(bracket: number): string[] {
  return tuning.bracketPower.searches.filter((s) => bracket >= s.from).map((s) => s.query);
}

async function gather(ctx: SourceContext): Promise<Candidate[]> {
  const out = new Map<string, Candidate>();
  for (const s of tuning.bracketPower.searches) {
    if (bracketOf(ctx.deck) < s.from) continue;
    const cards = await search(`${s.query} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)}${companionQuery(ctx.deck.companion)}`, s.pages).catch(() => []);
    for (const c of cards) if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
  }
  return [...out.values()];
}

export const bracketSource: CardSource = { id: 'bracket', label: 'Bracket staples', gather, refresh: gather };
