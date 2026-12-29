import { colorQuery } from '../engine/rulebreaker';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { tuning } from '../config/tuning';
import type { CardSource, Candidate, SourceContext } from './types';
import { search, cached } from '../data/cards';
import type { Card } from '../data/types';
import { steeringFeatures } from '../engine/roles';
import { keyPhrases, phraseQuery } from '../engine/similar';
import { mechanicQuery } from './spice';
import { lookupOtags } from '../engine/otags';
import { addCardOtags, otagsOf } from '../engine/roles';

/**
 * 🎯 "More like this": for each card you marked as what you're looking for,
 * search Scryfall for cards sharing its distinctive mechanics and phrases.
 */
const EVERGREEN = new Set(['flying', 'haste', 'vigilance', 'trample', 'reach', 'defender', 'deathtouch', 'lifelink', 'menace', 'first strike', 'hexproof', 'indestructible', 'flash', 'transform']);
const GENERIC = new Set(['theme:attack', 'theme:graveyard', 'theme:tokens', 'theme:artifacts', 'theme:enchantments', 'theme:flying']); // broad themes: other searches first

export function lookingForQueries(card: Card): string[] {
  const f = steeringFeatures(card);
  const themes = f.filter((x) => x.startsWith('theme:') && !GENERIC.has(x));
  const kws = f.filter((x) => x.startsWith('kw:') && !EVERGREEN.has(x.slice(3)));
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

/** Role-ish tags say less about what makes a card special; search those last. */
const BROAD = new Set(['removal', 'draw', 'card-advantage', 'ramp', 'tutor', 'board-wipe', 'counterspell', 'protection', 'cantrip', 'lifegain', 'evasion', 'pump']);

async function gather(ctx: SourceContext): Promise<Candidate[]> {
  const targets = (ctx.deck.vision?.perfect || []).map((n) => cached(n)).filter(Boolean) as Card[];
  const out: Candidate[] = [];
  const idq = `${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`;
  for (const t of targets) {
    // 1. Scryfall otags (main source)
    await lookupOtags(t);
    const tags = [...otagsOf(t)].sort((a, b) => Number(BROAD.has(a)) - Number(BROAD.has(b))).slice(0, tuning.lookingFor.maxOtagSearches);
    for (const tag of tags) {
      // Scryfall's tutor tag also covers land searches (tutor-land), which are ramp: leave them out.
      const cards = await search(`otag:${tag}${tag === 'tutor' ? ' -otag:tutor-land' : ''} ${idq}`, 1);
      for (const c of cards) {
        addCardOtags(c.name, [tag]);
        if (!otagsOf(c).includes(tag)) continue; // the tag doesn't mean what it says on this card
        if (c.name !== t.name) out.push({ name: c.name, signals: { 'lookingFor.otag': 1 }, reasons: [`Tagged “${tag.replace(/-/g, ' ')}” on Scryfall, like your 🎯 ${t.name.split(' // ')[0]}`] });
      }
    }
    // 2. Text phrases and mechanics (fallback / supplement)
    for (const q of lookingForQueries(t)) {
      const cards = await search(`${q} ${colorQuery(ctx.identity, ctx.deck)} ${formatQuery(ctx.deck)} -t:land${companionQuery(ctx.deck.companion)}`, 1);
      for (const c of cards) if (c.name !== t.name) out.push({ name: c.name, signals: { 'lookingFor.found': 1 }, reasons: [] });
    }
  }
  return out;
}

export const lookingForSource: CardSource = { id: 'lookingFor', label: 'More like your 🎯 cards', gather, refresh: gather };
