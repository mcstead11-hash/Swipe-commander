import { priceOf, symbol, currency } from './budget';
import { tuning } from '../config/tuning';
import type { Card, Deck, DeckConcept, ConceptRuleKey } from '../data/types';
import { fold } from '../data/cards';

/* Bracket 1 concept: the deck's idea (a flavor, a story, an art style) and self-imposed
 * rules ("no rares", "one set"). The idea steers scoring; rules are the one place the
 * pool is limited, because you set them yourself. All rule-based, no AI. */

export const CONCEPT_RULES: { key: ConceptRuleKey; label: string; ask?: string; placeholder?: string }[] = [
  { key: 'noRares', label: 'No Rares' },
  { key: 'commonsOnly', label: 'Commons Only' },
  { key: 'cheap', label: 'Under $1' },
  { key: 'oneSet', label: 'One Set', ask: 'Set code or name', placeholder: 'e.g. DMU or Innistrad' },
  { key: 'oneType', label: 'One Creature Type', ask: 'Creature type', placeholder: 'e.g. Pirate' },
];

const STOP = new Set(['the', 'and', 'with', 'deck', 'for', 'that', 'cards', 'card', 'all', 'only', 'lots', 'more', 'want', 'like', 'about', 'from',
  'this', 'are', 'its', 'have', 'has', 'our', 'their', 'them', 'they', 'theme', 'themed', 'flavor', 'story', 'art', 'style', 'things', 'stuff',
  'some', 'any', 'every', 'everything']);

const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);

/** Words of the idea worth matching ("Pirates on the high seas" -> pirate, high, sea). */
export function conceptWords(c?: DeckConcept): string[] {
  if (!c?.text) return [];
  return [...new Set(fold(c.text).split(' ').filter((w) => w.length > 2 && !STOP.has(w)).map(stem))];
}

/** How well a card fits the idea, 0-1: words found in its name, types, text, flavor text or artist. */
export function conceptFit(card: Card, c?: DeckConcept): { value: number; hits: string[] } {
  const words = conceptWords(c);
  if (!words.length) return { value: 0, hits: [] };
  const text = ' ' + fold([card.name, card.typeLine, card.oracle, card.flavorText || '', card.artist || ''].join(' ')) + ' ';
  const hits = words.filter((w) => wordRe(w).test(text));
  return { value: Math.min(1, hits.length / Math.min(tuning.concept.wordsForFull, words.length)), hits };
}

/** Whole word, with plurals: "pirate" matches "Pirates" but "sea" doesn't match "search". */
const wordRe = (w: string) => new RegExp(`\\b(?:${w}|${w}s|${w}es${w.endsWith('y') ? `|${w.slice(0, -1)}ies` : ''})\\b`);

const RARE = new Set(['rare', 'mythic', 'special', 'bonus']);
const rule = (c: DeckConcept | undefined, k: ConceptRuleKey) => c?.rules.find((r) => r.key === k);

/** The rule a card breaks, or null. Unknown printing details never count against a card; basics always pass. */
export function breaksConcept(card: Card, c?: DeckConcept): string | null {
  if (!c?.rules.length || /^Basic/.test(card.typeLine)) return null;
  if (rule(c, 'commonsOnly') && card.rarity && card.rarity !== 'common') return 'Commons only';
  if (rule(c, 'noRares') && card.rarity && RARE.has(card.rarity)) return 'No rares';
  if (rule(c, 'cheap') && (priceOf(card) ?? 0) > tuning.concept.cheapUsd) return `Over ${symbol()}${tuning.concept.cheapUsd}`;
  const set = rule(c, 'oneSet')?.value?.trim();
  if (set && card.set && fold(card.set) !== fold(set) && fold(card.setName || '') !== fold(set)) return `Not from ${set}`;
  const type = rule(c, 'oneType')?.value?.trim();
  if (type && /\bCreature\b/.test(card.typeLine) && !card.keywords.includes('Changeling')
    && !new RegExp(`\\b${fold(type).replace(/s$/, '')}`).test(fold(card.typeLine))) return `Not a ${type}`;
  return null;
}

/** Scryfall filters for the rules (added to the concept searches so the pool follows them). */
export function conceptFilters(c?: DeckConcept): string {
  const out: string[] = [];
  if (rule(c, 'commonsOnly')) out.push('r:c');
  else if (rule(c, 'noRares')) out.push('r<=u');
  if (rule(c, 'cheap')) out.push(`${currency()}<=${tuning.concept.cheapUsd}`);
  const set = rule(c, 'oneSet')?.value?.trim();
  if (set) out.push(/^[a-z0-9]{2,5}$/i.test(set) ? `e:${set}` : `set:"${set}"`);
  const type = rule(c, 'oneType')?.value?.trim();
  if (type) out.push(`(-t:creature OR t:${fold(type).replace(/\s+/g, '')})`);
  return out.join(' ');
}

/** Searches for the idea: each word in names, types, text, flavor text or artist. */
export function conceptQueries(c?: DeckConcept): string[] {
  const words = conceptWords(c).slice(0, tuning.concept.maxWords);
  const f = conceptFilters(c);
  const qs = words.map((w) => `(name:${w} OR t:${w} OR o:${w} OR ft:${w} OR a:${w})${f ? ' ' + f : ''}`);
  if (!qs.length && f) qs.push(f); // rules only: the most-played cards that follow them
  return qs;
}

export const hasConcept = (deck: Deck) => !!(deck.concept && (deck.concept.text.trim() || deck.concept.rules.length));

/** A tutor that finds a specific kind of card (an Elf tutor, a Pirate tutor), by that word. */
export function tutorTarget(card: Card): string | undefined {
  const m = /search your library for (?:a|an|up to \w+) ([a-z]+)(?: or [a-z]+)? (?:card|creature|permanent|spell)/i.exec(card.oracle);
  const w = m?.[1]?.toLowerCase();
  const generic = ['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker', 'legendary', 'basic', 'land', 'nonland', 'noncreature', 'permanent', 'card', 'historic'];
  return w && !generic.includes(w) ? w : undefined;
}
