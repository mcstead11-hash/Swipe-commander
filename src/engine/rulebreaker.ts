import type { Card, Color, Deck } from '../data/types';
import { cached, fitsIdentity, identityQuery, isBasic } from '../data/cards';

/**
 * Rulebreaker commanders (Mystery Booster Commander Edition): "A deck with this commander can have Phyrexian cards of
 * any color identity and any basic land cards." Read off the commander's own text, never from a list of names, so new
 * ones work by themselves. The commander's color identity doesn't change: Command Tower still only makes its colors.
 *
 * - Whether a card is allowed in a deck's colors: `deckFits`. The matching Scryfall filter: `colorQuery`.
 *   Use these, not `fitsIdentity` / `id<=`, anywhere a deck is involved.
 * - Which colors the deck's lands should make: `manaColors` (what its cards cost) and `basicColors` (basics worth running).
 */

const WUBRG: Color[] = ['W', 'U', 'B', 'R', 'G'];

/** Cards let in: every word of one of `types` on the type line, and the mana value if there's a limit. */
interface Clause { types: string[][]; mvMin?: number; mvMax?: number; /** One extra color of your choice, not any color (Tolabow). */ oneColor?: boolean }
export interface RuleBreak { clauses: Clause[]; anyBasics: boolean; anyLands: boolean; noMaxSize: boolean }

type RuleDeck = Partial<Pick<Deck, 'commanders' | 'cards' | 'ruleColor'>>;

/** "artifact creature and Equipment cards" -> [[artifact, creature], [equipment]] */
const nouns = (s: string) => s.replace(/\bcards?\b|\bany\b/gi, ' ').split(/,|\band\b|\bor\b/i)
  .map((g) => g.trim().toLowerCase().split(/\s+/).filter(Boolean)).filter((g) => g.length);

export function readRulebreaker(oracle: string): RuleBreak | null {
  const text = oracle.split('\n').filter((l) => /^\s*Rulebreaker\b/i.test(l)).join(' ');
  if (!text) return null;
  const clauses: Clause[] = [];
  const any = /can have (.+?) of any color identity/i.exec(text)?.[1];
  if (any) {
    const mv = /\s*with mana value (\d+)(?: or (greater|more|less))?/i.exec(any);
    const n = mv ? Number(mv[1]) : undefined;
    clauses.push({
      types: nouns(mv ? any.replace(mv[0], '') : any),
      mvMin: mv && !/less/i.test(mv[2] || '') ? n : undefined,
      mvMax: mv && !/greater|more/i.test(mv[2] || '') ? n : undefined,
    });
  }
  const one = /color identity of (.+?) cards? in your deck can include one color of your choice/i.exec(text)?.[1];
  if (one) clauses.push({ types: nouns(one), oneColor: true });
  const anyLands = /\bany land cards?\b/i.test(text);
  return { clauses, anyLands, anyBasics: anyLands || /\bany basic land cards?\b/i.test(text), noMaxSize: /no maximum deck size/i.test(text) };
}

const memo = new Map<string, RuleBreak | null>(); // by commander text
/** What the deck's commanders let it break, or null (nearly every deck). */
export function ruleBreak(deck?: RuleDeck | null): RuleBreak | null {
  let out: RuleBreak | null = null;
  for (const n of deck?.commanders || []) {
    const text = cached(n)?.oracle;
    if (!text) continue;
    if (!memo.has(text)) memo.set(text, readRulebreaker(text));
    const r = memo.get(text);
    if (!r) continue;
    out = !out ? r : {
      clauses: [...out.clauses, ...r.clauses], anyBasics: out.anyBasics || r.anyBasics,
      anyLands: out.anyLands || r.anyLands, noMaxSize: out.noMaxSize || r.noMaxSize,
    };
  }
  return out;
}

/** Rulebreaker decks go by their commanders' real colors, even where the caller passes the wider colors its lands make. */
const leadColors = (deck: RuleDeck): Color[] => {
  const has = new Set((deck.commanders || []).flatMap((n) => cached(n)?.identity || []));
  return WUBRG.filter((c) => has.has(c));
};

// Everything else on these cards' type lines is a creature type, which Changelings have too.
const NOT_CREATURE_TYPES = new Set(['artifact', 'battle', 'creature', 'enchantment', 'instant', 'kindred', 'land', 'planeswalker', 'sorcery',
  'legendary', 'basic', 'snow', 'aura', 'equipment', 'vehicle', 'saga', 'curse', 'shrine', 'room', 'class', 'case', 'background', 'cartouche', 'rune',
  'lesson', 'adventure', 'arcane', 'trap', 'omen', 'fortification', 'food', 'treasure', 'clue', 'gate', 'cave', 'desert', 'spacecraft']);

function hasType(card: Card, word: string): boolean {
  // In a deck a double-faced card is only its front; a split card is both halves.
  const line = (card.layout === 'split' ? card.typeLine : card.typeLine.split(' // ')[0]).toLowerCase();
  if (line.split(/[^a-z'-]+/).includes(word)) return true;
  return !NOT_CREATURE_TYPES.has(word) && (card.keywords.includes('Changeling') || card.oracle.startsWith(`${card.name} is every creature type`));
}

const inClause = (card: Card, c: Clause) =>
  c.types.some((g) => g.every((w) => hasType(card, w))) && card.mv >= (c.mvMin ?? 0) && card.mv <= (c.mvMax ?? Infinity);

/** Does the deck's commander let you add one color of your choice? Then the deck has an Extra Color to pick. */
export const picksColor = (deck?: RuleDeck | null) => !!ruleBreak(deck)?.clauses.some((c) => c.oneColor);

const settled = new WeakMap<object, { key: string; color?: Color }>();
/** The extra color: the one you picked, else the one most of the deck's own off-color cards already use. */
export function extraColor(deck: RuleDeck): Color | undefined {
  if (deck.ruleColor) return deck.ruleColor;
  const cards = deck.cards;
  if (!cards?.length) return undefined;
  const key = `${(deck.commanders || []).join('|')}#${cards.length}`;
  const hit = settled.get(cards);
  if (hit?.key === key) return hit.color;
  const lead = leadColors(deck);
  const clauses = ruleBreak(deck)?.clauses.filter((c) => c.oneColor) || [];
  const n = new Map<Color, number>();
  let loaded = true;
  for (const dc of cards) {
    if (dc.board === 'maybe') continue;
    const c = cached(dc.name);
    if (!c) { loaded = false; continue; }
    const extra = c.identity.filter((x) => !lead.includes(x));
    if (extra.length === 1 && clauses.some((k) => inClause(c, k))) n.set(extra[0], (n.get(extra[0]) || 0) + 1);
  }
  const color = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (loaded) settled.set(cards, { key, color });
  return color;
}

/** Can this card go in the deck by color? The commander's identity, plus whatever its Rulebreaker line lets in. */
export function deckFits(card: Card, deck: RuleDeck | null | undefined, identity: readonly string[]): boolean {
  const rule = ruleBreak(deck);
  if (!rule || !deck) return fitsIdentity(card, identity as Color[]);
  const lead = leadColors(deck);
  if (fitsIdentity(card, lead)) return true;
  if (rule.anyBasics && (isBasic(card.name) || /^Basic\b.*\bLand\b/.test(card.typeLine))) return true;
  if (rule.anyLands && hasType(card, 'land')) return true;
  return rule.clauses.some((c) => {
    if (!inClause(card, c)) return false;
    if (!c.oneColor) return true;
    const extra = card.identity.filter((x) => !lead.includes(x));
    const pick = extraColor(deck);
    return extra.length === 1 && (!pick || extra[0] === pick);
  });
}

function clauseQuery(c: Clause, deck: RuleDeck): string {
  const word = (w: string) => (NOT_CREATURE_TYPES.has(w) ? `t:${w}` : `(t:${w} or keyword:changeling)`);
  const kinds = c.types.map((g) => (g.length > 1 ? `(${g.map(word).join(' ')})` : word(g[0])));
  const parts = [kinds.length > 1 ? `(${kinds.join(' or ')})` : kinds[0]];
  if (c.mvMin !== undefined) parts.push(`mv>=${c.mvMin}`);
  if (c.mvMax !== undefined) parts.push(`mv<=${c.mvMax}`);
  if (c.oneColor) {
    const lead = leadColors(deck), pick = extraColor(deck);
    const ids = (pick ? [pick] : WUBRG.filter((x) => !lead.includes(x))).map((x) => `id<=${identityQuery([...lead, x])}`);
    parts.push(ids.length > 1 ? `(${ids.join(' or ')})` : ids[0]);
  }
  return parts.length > 1 ? `(${parts.join(' ')})` : parts[0];
}

/** Scryfall filter for only what the Rulebreaker line lets in (no lands), or '' when it adds nothing to search for. */
export function ruleBreakQuery(deck: RuleDeck): string {
  const qs = (ruleBreak(deck)?.clauses || []).filter((c) => c.types.length).map((c) => clauseQuery(c, deck));
  return qs.length > 1 ? `(${qs.join(' or ')})` : qs[0] || '';
}

/** Scryfall filter for every card the deck may run by color. `id<=b` for most decks. */
export function colorQuery(identity: Color[], deck?: RuleDeck | null): string {
  const rule = ruleBreak(deck);
  if (!rule || !deck) return `id<=${identityQuery(identity)}`;
  const own = `id<=${identityQuery(leadColors(deck))}`;
  const more = [ruleBreakQuery(deck), rule.anyLands ? 't:land' : rule.anyBasics ? 't:basic' : ''].filter(Boolean);
  return more.length ? `(${[own, ...more].join(' or ')})` : own;
}

/** The colors the deck needs mana for: its identity, plus what its off-color cards cost and the basics already in it. */
export function manaColors(deck: RuleDeck, identity: readonly Color[]): Color[] {
  const rule = ruleBreak(deck);
  if (!rule?.anyBasics) return [...identity];
  const lead = leadColors(deck);
  const has = new Set<string>();
  for (const dc of deck.cards || []) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (!c) continue;
    if (c.isLand) { if (isBasic(c.name)) c.identity.forEach((x) => has.add(x)); continue; }
    for (const sym of c.manaCost.match(/\{[^}]+\}/g) || []) {
      const cols = WUBRG.filter((x) => sym.includes(x));
      if (!/\d|P/.test(sym) && !cols.some((x) => lead.includes(x))) cols.forEach((x) => has.add(x)); // {B/R} and {R/P} can be paid without red
    }
  }
  return [...lead, ...WUBRG.filter((c) => has.has(c) && !lead.includes(c))];
}

/** The colors of basics worth running. A deck that may run any land wants every type of it (Grizzlegom counts them). */
export const basicColors = (deck: RuleDeck, identity: readonly Color[]): Color[] => {
  if (!ruleBreak(deck)?.anyLands) return manaColors(deck, identity);
  const lead = leadColors(deck);
  return [...lead, ...WUBRG.filter((c) => !lead.includes(c))];
};

/** May the deck run any basic? Then the Lands tab offers all five. */
export const anyBasics = (deck?: RuleDeck | null) => !!ruleBreak(deck)?.anyBasics;

/** Command Tower and friends make the commander's colors only, whatever else a Rulebreaker deck runs. */
export function madeBy(card: Card, deck?: RuleDeck | null): string[] {
  if (!deck || !/commander's color identity/i.test(card.oracle) || !ruleBreak(deck)) return card.producedMana;
  const lead = leadColors(deck);
  return card.producedMana.filter((m) => !WUBRG.includes(m as Color) || lead.includes(m as Color));
}

/** Whtz: no maximum deck size, so nothing past 100 needs cutting. */
export const noMaxSize = (deck?: RuleDeck | null) => !!ruleBreak(deck)?.noMaxSize;
/** Cards past the limit of 100 (never any when there's no maximum). */
export const overSize = (deck: RuleDeck, size: number) => (noMaxSize(deck) ? 0 : Math.max(0, size - 100));
/** "64/100", or "130 cards" once a deck without a maximum is past 100. */
export const sizeLabel = (deck: RuleDeck, size: number) => (size > 100 && noMaxSize(deck) ? `${size} cards` : `${size}/100`);
