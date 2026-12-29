import { basicColors } from './rulebreaker';
import type { Card, Color, Deck } from '../data/types';
import { cached } from '../data/cards';

/**
 * Which cards rely on basics (Matt 2026-12-23), so the Lands tab can help pick how many to run.
 * - `any`: wants any basic land (Cultivate, Evolving Wilds, "unless you control two or more basic lands").
 * - `types`: names a basic land type (Plains, Island...). Typed duals like Hallowed Fountain work for those too,
 *   except the ones in `basicOnly`, where the card says "basic Plains".
 * Cards that hand a basic to someone else (Path to Exile) or only turn lands into a type don't count.
 */
export interface BasicNeed { any: boolean; types: Color[]; basicOnly: Color[] }

const TYPE_COLOR: Record<string, Color> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const ALL: Color[] = ['W', 'U', 'B', 'R', 'G'];
// Case matters: Oracle text capitalizes land types, so "forest" in a name or flavor word doesn't match.
const T = '(?:Plains|Islands?|Swamps?|Mountains?|Forests?)';
const ANY_BASIC = /\b[Bb]asic (?:snow )?lands?\b(?! types?)|\b[Bb]asic landcycling\b/;
const NOT_BASIC = /\b(?:other than|isn't|aren't|not|except(?: for)?) (?:an? )?basic\b/i;
const BASIC_TYPED = new RegExp(`\\b[Bb]asic (?:snow )?${T}(?:(?:,? (?:and/or|and|or) |, )(?:an? )?(?:basic )?${T})*`, 'g');
const BECOMES = new RegExp(`\\b(?:is|are|becomes?) (?:an? )?${T}(?:(?:,? (?:and|or) |, )(?:an? )?${T})*`, 'g');
const YOURS = /\b(?:you control|under your control|your library|your hand|reveal|sacrifice|discard|enchant|return|tap|untap)\b/i;
// What someone else controls ("as long as defending player controls an Island") says nothing about your lands.
const THEIRS = /\b(?:opponents?|players?|they) controls?\b[^,.]*/gi;

const colorsIn = (s: string): Color[] => (s.match(new RegExp(`\\b${T}\\b`, 'g')) || []).map((w) => TYPE_COLOR[w] || TYPE_COLOR[w.replace(/s$/, '')]);

const cache = new Map<string, BasicNeed>();

export function basicNeed(card: Card): BasicNeed {
  const key = card.name + '|' + card.oracle;
  let v = cache.get(key);
  if (!v) cache.set(key, (v = classify(card)));
  return v;
}

function classify(card: Card): BasicNeed {
  const types = new Set<Color>(), basicOnly = new Set<Color>();
  let any = false;
  if (/^Basic\b/.test(card.typeLine)) return { any, types: [], basicOnly: [] };
  let text = card.oracle;
  for (const n of card.name.split(' // ')) if (n) text = text.split(n).join('~');
  for (const m of text.matchAll(/\b(Plains|Island|Swamp|Mountain|Forest)cycling\b/g)) types.add(TYPE_COLOR[m[1]]);
  for (const line of text.split(/(?<=\.\)?)\s+|\n/)) {
    const s = line.replace(THEIRS, '');
    if (/\btheir library\b/i.test(s) && !/\beach player\b/i.test(s)) continue; // the basic goes to someone else
    if (NOT_BASIC.test(s)) continue;
    if (/\bbasic land types? among lands you control\b/i.test(s)) ALL.forEach((c) => types.add(c)); // domain
    if (ANY_BASIC.test(s)) any = true;
    for (const m of s.match(BASIC_TYPED) || []) for (const c of colorsIn(m)) { types.add(c); basicOnly.add(c); }
    const rest = s.replace(BASIC_TYPED, '').replace(BECOMES, '');
    if (YOURS.test(rest)) for (const c of colorsIn(rest)) { types.add(c); basicOnly.delete(c); }
  }
  return { any, types: ALL.filter((c) => types.has(c)), basicOnly: ALL.filter((c) => basicOnly.has(c)) };
}

/** `lands` = how many lands in the deck the group's cards can use; `short` = fewer of those than cards wanting them. */
export interface NeedGroup { cards: Card[]; lands: number; short: boolean }
export interface DeckBasicNeeds { total: number; any: NeedGroup; types: Partial<Record<Color, NeedGroup & { basicOnly: string[] }>> }

/** The deck's cards (commanders included) that rely on basics: any basic, and per land type in the deck's colors. */
export function deckBasicNeeds(deck: Deck, identity: readonly Color[]): DeckBasicNeeds {
  identity = basicColors(deck, identity);
  const main = deck.cards.filter((c) => c.board === 'main').map((c) => ({ name: c.name, qty: c.qty }));
  const listed = new Set(main.map((c) => c.name));
  const all = [...main, ...deck.commanders.filter((n) => !listed.has(n)).map((name) => ({ name, qty: 1 }))]
    .map((x) => ({ card: cached(x.name), qty: x.qty }))
    .filter((x): x is { card: Card; qty: number } => !!x.card);
  const lands = (test: (typeLine: string) => boolean) => all.reduce((n, x) => n + (x.card.isLand && test(x.card.typeLine) ? x.qty : 0), 0);
  const byName = (a: Card, b: Card) => a.name.localeCompare(b.name);
  const group = (cards: Card[], n: number): NeedGroup => ({ cards: cards.sort(byName), lands: n, short: n < cards.length });

  const needy = new Set<string>();
  const any: Card[] = [];
  const typed: Partial<Record<Color, Card[]>> = {};
  for (const { card } of all) {
    const need = basicNeed(card);
    if (need.any) { any.push(card); needy.add(card.name); }
    for (const c of need.types) if (identity.includes(c)) { (typed[c] ||= []).push(card); needy.add(card.name); }
  }
  const types: DeckBasicNeeds['types'] = {};
  for (const [name, c] of Object.entries(TYPE_COLOR)) {
    const cards = typed[c];
    if (!cards) continue;
    const typeRe = new RegExp(`\\b${name}\\b`);
    const g = group(cards, lands((t) => typeRe.test(t)));
    const basicOnly = cards.filter((x) => basicNeed(x).basicOnly.includes(c)).map((x) => x.name);
    // Duals don't help a card that says "basic Plains", so those need enough real basics too.
    types[c] = { ...g, short: g.short || lands((t) => /^Basic\b/.test(t) && typeRe.test(t)) < basicOnly.length, basicOnly };
  }
  return { total: needy.size, any: group(any, lands((t) => /^Basic\b/.test(t))), types };
}
