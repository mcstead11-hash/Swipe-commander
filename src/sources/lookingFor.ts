import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search, identityQuery, cached } from '../data/cards';
import type { Card } from '../data/types';
import { steeringFeatures } from '../engine/roles';
import { keyPhrases, phraseQuery } from '../engine/similar';
import { mechanicQuery } from './spice';

/**
 * 🎯 "More like this": for each card you marked as what you're looking for,
 * search Scryfall for cards sharing its distinctive mechanics and phrases.
 */
const GENERIC = new Set(['theme:etb', 'theme:draw', 'theme:attack', 'theme:graveyard', 'theme:tokens', 'theme:artifacts', 'theme:enchantments', 'theme:flying']);

export function lookingForQueries(card: Card): string[] {
  const f = steeringFeatures(card);
  const themes = f.filter((x) => x.startsWith('theme:') && !GENERIC.has(x));
  const kws = f.filter((x) => x.startsWith('kw:'));
  const subs = f.filter((x) => x.startsWith('sub:'));
  const phrases = keyPhrases(card, 4).map(phraseQuery).filter(Boolean) as string[];
  const mech = [...themes, ...kws, ...subs].map(mechanicQuery).filter(Boolean) as string[];
  // interleave phrases and mechanics so both kinds get a search
  const out: string[] = [];
  for (let i = 0; out.length < tuning.lookingFor.searchesPerCard && (i < phrases.length || i < mech.length); i++) {
    if (phrases[i]) out.push(phrases[i]);
    if (mech[i] && out.length < tuning.lookingFor.searchesPerCard) out.push(mech[i]);
  }
  return [...new Set(out)];
}

async function gather(ctx: SourceContext): Promise<Candidate[]> {
  const targets = (ctx.deck.vision?.perfect || []).map((n) => cached(n)).filter(Boolean) as Card[];
  const out: Candidate[] = [];
  for (const t of targets) {
    for (const q of lookingForQueries(t)) {
      const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land`, 1);
      for (const c of cards) if (c.name !== t.name) out.push({ name: c.name, signals: { 'lookingFor.found': 1 }, reasons: [] });
    }
  }
  return out;
}

export const lookingForSource: CardSource = { id: 'lookingFor', label: 'More like your 🎯 cards', gather, refresh: gather };
