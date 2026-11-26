import type { CardSource, Candidate, SourceContext } from './types';
import { getJson, withProxy } from '../data/http';
import { relevantCombos } from '../engine/combos';

/** Commander Spellbook: cards that complete a combo with what's already in the deck. */

const URL = 'https://backend.commanderspellbook.com/find-my-combos';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Combo { cards: string[]; produces: string[] }
export interface ComboResult { included: Combo[]; almost: Combo[]; /** false when Commander Spellbook couldn't be reached */ available?: boolean }

let lastKey = '';
let lastResult: ComboResult = { included: [], almost: [] };

/**
 * Commander Spellbook doesn't allow browser requests from other sites (no CORS
 * header), so this goes through the link proxy (proxy/worker.js), falling back
 * to a direct call in case that ever changes.
 */
export async function findCombos(commanders: string[], main: string[], proxy?: string): Promise<ComboResult> {
  const key = commanders.join('|') + '#' + [...main].sort().join('|');
  if (key === lastKey) return lastResult;
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commanders: commanders.map((card) => ({ card })), main: main.map((card) => ({ card })) }),
  };
  const via = withProxy(URL, proxy);
  let json = via !== URL ? await getJson<any>(via, init) : null;
  if (!json) json = await getJson<any>(URL, init);
  const toCombo = (v: any): Combo => ({
    cards: (v.uses || []).map((u: any) => u.card?.name).filter(Boolean),
    produces: (v.produces || []).map((p: any) => p.feature?.name || p.name).filter(Boolean),
  });
  const result: ComboResult = {
    included: (json?.results?.included || []).map(toCombo),
    almost: (json?.results?.almostIncluded || []).map(toCombo),
    available: !!json?.results,
  };
  if (result.available) { lastKey = key; lastResult = result; } // a failure is retried next time
  return result;
}

async function combosFor(ctx: SourceContext): Promise<Candidate[]> {
  const main = ctx.deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
  if (!main.length) return [];
  const { almost: all } = await findCombos(ctx.deck.commanders, main, ctx.settings.corsProxy);
  const almost = relevantCombos(all); // 2-3 card infinites only
  const have = new Set([...main, ...ctx.deck.commanders]);
  const out = new Map<string, Candidate>();
  for (const combo of almost) {
    const missing = combo.cards.filter((n) => !have.has(n));
    if (missing.length !== 1) continue;
    const name = missing[0];
    const cand = out.get(name) || { name, signals: { 'spellbook.combo': 1 }, reasons: [] };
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
