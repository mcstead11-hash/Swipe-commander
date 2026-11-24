import type { CardSource, Candidate, SourceContext } from './types';
import { getJson } from '../data/http';

/** Commander Spellbook: cards that complete a combo with what's already in the deck. */

const URL = 'https://backend.commanderspellbook.com/find-my-combos';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Combo { cards: string[]; produces: string[] }

let lastKey = '';
let lastResult: { included: Combo[]; almost: Combo[] } = { included: [], almost: [] };

export async function findCombos(commanders: string[], main: string[]) {
  const key = commanders.join('|') + '#' + [...main].sort().join('|');
  if (key === lastKey) return lastResult;
  const json = await getJson<any>(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commanders: commanders.map((card) => ({ card })), main: main.map((card) => ({ card })) }),
  });
  const toCombo = (v: any): Combo => ({
    cards: (v.uses || []).map((u: any) => u.card?.name).filter(Boolean),
    produces: (v.produces || []).map((p: any) => p.feature?.name || p.name).filter(Boolean),
  });
  lastKey = key;
  lastResult = {
    included: (json?.results?.included || []).map(toCombo),
    almost: (json?.results?.almostIncluded || []).map(toCombo),
  };
  return lastResult;
}

async function combosFor(ctx: SourceContext): Promise<Candidate[]> {
  const main = ctx.deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
  if (!main.length) return [];
  const { almost } = await findCombos(ctx.deck.commanders, main);
  const have = new Set([...main, ...ctx.deck.commanders]);
  const out = new Map<string, Candidate>();
  for (const combo of almost) {
    const missing = combo.cards.filter((n) => !have.has(n));
    if (missing.length !== 1) continue;
    const name = missing[0];
    const cand = out.get(name) || { name, signals: { 'spellbook.combo': 1 }, reasons: [] };
    const partners = combo.cards.filter((n) => n !== name).slice(0, 2).join(' + ');
    cand.reasons.push(`Combos with ${partners}${combo.produces[0] ? ` (${combo.produces[0]})` : ''}`);
    out.set(name, cand);
  }
  return [...out.values()];
}

export const spellbookSource: CardSource = {
  id: 'spellbook',
  label: 'Commander Spellbook',
  gather: combosFor,
  refresh: combosFor,
};
