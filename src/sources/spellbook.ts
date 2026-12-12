import type { CardSource, Candidate, SourceContext } from './types';
import { getJson, withProxy } from '../data/http';
import { comboPieces, comboMode } from '../engine/combos';

/** Commander Spellbook: cards that complete a combo with what's already in the deck. */

const URL = 'https://backend.commanderspellbook.com/find-my-combos';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Combo {
  cards: string[];
  produces: string[];
  /** Unnamed pieces ("a permanent castable for {C}"): count toward size, but we can't tell if the deck has one. */
  templates?: number;
  /** How many Commander Spellbook decks run it (for picking which one to show). */
  popularity?: number;
  /** false when the combo isn't Commander-legal. */
  legal?: boolean;
  /** For the combo readout (tap the ∞ badge): Spellbook variant id, card images (same order as cards), setup and steps. */
  id?: string;
  images?: (string | undefined)[];
  prereqs?: string[];
  steps?: string[];
  mana?: string;
}

/** The combo's page on Commander Spellbook. */
export const comboUrl = (c: Combo) => c.id ? `https://commanderspellbook.com/combo/${encodeURIComponent(c.id)}/` : 'https://commanderspellbook.com/';

const lines = (t: unknown): string[] => typeof t === 'string' ? t.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [];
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
    images: (v.uses || []).filter((u: any) => u.card?.name).map((u: any) => u.card.imageUriFrontNormal || u.card.imageUriFrontSmall || undefined),
    id: v.id != null ? String(v.id) : undefined,
    prereqs: [...lines(v.easyPrerequisites), ...lines(v.notablePrerequisites)],
    steps: lines(v.description),
    mana: typeof v.manaNeeded === 'string' && v.manaNeeded.trim() ? v.manaNeeded.trim() : undefined,
    produces: (v.produces || []).map((p: any) => p.feature?.name || p.name).filter(Boolean),
    templates: (v.requires || []).reduce((n: number, r: any) => n + (r.quantity || 1), 0),
    popularity: typeof v.popularity === 'number' ? v.popularity : undefined,
    legal: v.legalities?.commander !== false,
  });
  const byPopularity = (a: Combo, b: Combo) => (b.popularity ?? 0) - (a.popularity ?? 0);
  const result: ComboResult = {
    included: (json?.results?.included || []).map(toCombo).sort(byPopularity),
    almost: (json?.results?.almostIncluded || []).map(toCombo).sort(byPopularity),
    available: !!json?.results,
  };
  if (result.available) { lastKey = key; lastResult = result; } // a failure is retried next time
  return result;
}

async function combosFor(ctx: SourceContext): Promise<Candidate[]> {
  // Only Seek adds combo pieces to the feed; Flag marks the ones that show up anyway.
  if (comboMode(ctx.deck) !== 'seek') return [];
  const main = ctx.deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
  if (!main.length) return [];
  const { almost } = await findCombos(ctx.deck.commanders, main, ctx.settings.corsProxy);
  // 2-3 card infinites the deck is one card away from
  return [...comboPieces(almost, ctx.deck).keys()].map((name) => ({ name, signals: { 'spellbook.combo': 1 }, reasons: [] }));
}

export const spellbookSource: CardSource = {
  id: 'spellbook',
  label: 'Commander Spellbook',
  gather: combosFor,
  refresh: combosFor,
};
