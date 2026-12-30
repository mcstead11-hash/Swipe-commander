import { cached, fold } from '../data/cards';
import { tuning } from '../config/tuning';
import type { Card, Color, Deck, DeckCard } from '../data/types';
import { hasType, TYPES as CARD_TYPES, typePlural } from './analytics';
import { isBasicLand, money, priceIn } from './budget';
import { rolesOf } from './roles';

/**
 * How the Deck tab groups, sorts, filters and labels a deck's cards (pure; the UI is ui/DeckView and ui/DeckTools).
 * Anything a card has that the page can show or sort by is read here, so list, table, grid and filters always agree.
 */

export type GroupBy = 'type' | 'mv' | 'role' | 'color' | 'price' | 'rarity' | 'tag' | 'none';
export type SortBy = 'mv' | 'name' | 'price' | 'color' | 'rarity' | 'type' | 'rank' | 'added';
export type DeckLayout = 'list' | 'table' | 'grid' | 'stacks';
/** What shows beside each card (the table always has its own columns). */
export type ShowKey = 'cost' | 'mv' | 'price' | 'role' | 'rarity';

/* ---------- one fact about one card ---------- */

const frontType = (c: Card) => c.typeLine.split(' // ')[0];
export const isLandCard = (c: Card) => /\bLand\b/.test(frontType(c));
/** 0 to 7, where 7 means 7 or more. */
export const mvBucket = (c: Card) => Math.min(7, Math.floor(c.mv || 0));
export const mvLabel = (n: number) => (n === 7 ? '7+' : String(n));

/** The card's first job, in the order Stats lists them. */
export const mainRole = (c: Card): string | undefined => { const r = rolesOf(c); return tuning.roles.find((x) => r.includes(x.key))?.label; };

/** What one copy costs in this deck. Basics are free, so they have no price. */
export const cardPrice = (deck: Deck, name: string): number | null => { const c = cached(name); return !c || isBasicLand(c) ? null : priceIn(deck, c); };

const WUBRG: [Color, string][] = [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']];
const colorSpot = (c: Card) => (!c.colors.length ? 6 : c.colors.length > 1 ? 5 : WUBRG.findIndex(([k]) => k === c.colors[0]));
const COLOR_GROUPS = [...WUBRG.map(([, l]) => l), 'Multicolor', 'Colorless'];

const RARITIES = ['mythic', 'rare', 'uncommon', 'common'];
const raritySpot = (c: Card) => { const i = RARITIES.indexOf(c.rarity || ''); return i < 0 ? null : i; };
export const rarityLabel = (r?: string) => (r ? r[0].toUpperCase() + r.slice(1) : '');

/** Price bands from tuning.deckPage.priceBands: 0 = under the first, then up. */
const bands = () => tuning.deckPage.priceBands;
export const priceBand = (v: number) => { const i = bands().findIndex((b) => v < b); return i < 0 ? bands().length : i; };
export function bandLabel(i: number): string {
  const b = bands(), m = (n: number) => money(n, undefined, 0);
  return i === 0 ? `Under ${m(b[0])}` : i === b.length ? `${m(b[i - 1])} and Up` : `${m(b[i - 1])} to ${m(b[i])}`;
}

/* ---------- groups ---------- */

const TYPES: [string, string][] = [...CARD_TYPES.map((t): [string, string] => [t, typePlural(t)]), ['Land', 'Lands']];
const typeSpot = (c: Card) => (isLandCard(c) ? TYPES.length - 1 : TYPES.findIndex(([t]) => frontType(c).includes(t)));

/** The group a card sits in, and that group's sort position. */
export function groupOf(c: Card | undefined, by: GroupBy, dc?: Pick<DeckCard, 'tags'>, price?: number | null): { key: string; order: number } {
  if (by === 'none') return { key: 'All Cards', order: 0 };
  // By tag: a card's first tag is its category; untagged cards fall back to their type group, after the tags.
  if (by === 'tag') {
    const t = dc?.tags?.[0];
    if (t) return { key: t, order: 0 };
    const g = groupOf(c, 'type');
    return { key: g.key, order: 100 + g.order };
  }
  if (!c) return { key: 'Other', order: 99 };
  if (by === 'type') {
    // Any card whose front face is a land (artifact lands, Dryad Arbor, enchantment lands) sits under Lands.
    const i = typeSpot(c);
    return i < 0 ? { key: 'Other', order: 98 } : { key: TYPES[i][1], order: i };
  }
  if (by === 'price') {
    if (isBasicLand(c)) return { key: 'Basic Lands', order: 90 };
    return price == null ? { key: 'No Price', order: 91 } : { key: bandLabel(priceBand(price)), order: bands().length - priceBand(price) };
  }
  if (isLandCard(c)) return { key: 'Lands', order: 90 };
  if (by === 'mv') return { key: `Mana Value ${mvLabel(mvBucket(c))}`, order: mvBucket(c) };
  if (by === 'color') return { key: COLOR_GROUPS[colorSpot(c)], order: colorSpot(c) };
  if (by === 'rarity') { const i = raritySpot(c); return i == null ? { key: 'Other Rarities', order: 80 } : { key: rarityLabel(RARITIES[i]), order: i }; }
  const roles = rolesOf(c);
  const i = tuning.roles.findIndex((r) => roles.includes(r.key));
  return i < 0 ? { key: 'Other Spells', order: 80 } : { key: tuning.roles[i].label, order: i };
}

/* ---------- sorting ---------- */

/** Each sort's name, its two directions (the first is where it starts), and the facts it reads. */
export const SORTS: Record<SortBy, { label: string; ways: [string, string] }> = {
  mv: { label: 'Mana Value', ways: ['Low to High', 'High to Low'] },
  name: { label: 'Name', ways: ['A to Z', 'Z to A'] },
  price: { label: 'Price', ways: ['High to Low', 'Low to High'] },
  type: { label: 'Type', ways: ['Creatures First', 'Lands First'] },
  color: { label: 'Color', ways: ['White First', 'Colorless First'] },
  rarity: { label: 'Rarity', ways: ['Mythic First', 'Common First'] },
  rank: { label: 'Popularity', ways: ['Most Played First', 'Least Played First'] },
  added: { label: 'Date Added', ways: ['Newest First', 'Oldest First'] },
};

export type GroupOpts = { flip?: boolean; price?: (name: string) => number | null };

/** Compare two cards. A card missing the fact (no price, no rarity) goes last whichever way it's sorted. */
function comparer(cards: DeckCard[], sort: SortBy, { flip, price }: GroupOpts) {
  const at = new Map(cards.map((c, i) => [c, i]));
  const fact = (dc: DeckCard): number | null => {
    const c = cached(dc.name);
    if (sort === 'added') return -at.get(dc)!; // cards are kept in the order they went in
    if (!c) return null;
    switch (sort) {
      case 'mv': return c.mv || 0;
      case 'price': { const p = price?.(dc.name); return p == null ? null : -p; }
      case 'color': return isLandCard(c) ? null : colorSpot(c);
      case 'rarity': return raritySpot(c);
      case 'type': { const i = typeSpot(c); return i < 0 ? null : i; }
      case 'rank': return c.edhrecRank ?? null;
      default: return 0;
    }
  };
  const facts = new Map(cards.map((c) => [c, fact(c)]));
  const way = flip ? -1 : 1;
  const byName = (a: DeckCard, b: DeckCard) => a.name.localeCompare(b.name);
  if (sort === 'name') return (a: DeckCard, b: DeckCard) => way * byName(a, b);
  return (a: DeckCard, b: DeckCard) => {
    const x = facts.get(a)!, y = facts.get(b)!;
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return way * (x - y) || byName(a, b);
  };
}

export function groupCards(cards: DeckCard[], by: GroupBy, sort: SortBy, opts: GroupOpts = {}): { key: string; cards: DeckCard[]; count: number }[] {
  const groups = new Map<string, { key: string; order: number; cards: DeckCard[] }>();
  for (const dc of [...cards].sort(comparer(cards, sort, opts))) {
    const g = groupOf(cached(dc.name), by, dc, by === 'price' ? opts.price?.(dc.name) : undefined);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, cards: [] });
    groups.get(g.key)!.cards.push(dc);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key))
    .map((g) => ({ key: g.key, cards: g.cards, count: g.cards.reduce((s, c) => s + c.qty, 0) }));
}

/** Card groups for the Deck tab. Commanders never get a group: the art header shows them. */
export function deckGroups(main: DeckCard[], commanders: string[], by: GroupBy, sort: SortBy, opts?: GroupOpts) {
  return groupCards(main.filter((c) => c.board === 'main' && !commanders.includes(c.name)), by, sort, opts);
}

/* ---------- filters ---------- */

/** Picks inside one part widen it (Instant or Sorcery); the parts narrow each other (Removal under $5). */
export type DeckFilter = { types: string[]; roles: string[]; mvs: number[]; colors: string[]; prices: number[]; rarities: string[]; gc: boolean };
export const noFilter: DeckFilter = { types: [], roles: [], mvs: [], colors: [], prices: [], rarities: [], gc: false };
export const filterCount = (f: DeckFilter) => f.types.length + f.roles.length + f.mvs.length + f.colors.length + f.prices.length + f.rarities.length + (f.gc ? 1 : 0);

export function passes(c: Card | undefined, f: DeckFilter, price: number | null): boolean {
  if (!filterCount(f)) return true;
  if (!c) return false;
  const land = isLandCard(c);
  if (f.types.length && !f.types.some((t) => (t === 'Land' ? land : !land && hasType(c, t)))) return false;
  if (f.roles.length) { const r = rolesOf(c); if (!f.roles.some((x) => r.includes(x))) return false; }
  if (f.mvs.length && (land || !f.mvs.includes(mvBucket(c)))) return false; // lands have no mana value worth filtering on
  if (f.colors.length && (land || !f.colors.some((x) => (x === 'C' ? !c.colors.length : c.colors.includes(x as Color))))) return false;
  if (f.prices.length && (price == null || !f.prices.includes(priceBand(price)))) return false;
  if (f.rarities.length && !f.rarities.includes(c.rarity || '')) return false;
  return !f.gc || c.gameChanger;
}

export type Facet<T> = { value: T; label: string; count: number };
export type Facets = { types: Facet<string>[]; roles: Facet<string>[]; mvs: Facet<number>[]; colors: Facet<string>[]; prices: Facet<number>[]; rarities: Facet<string>[]; gc: number };

/** What there is to filter by, with how many cards each has. Only what the deck actually holds. */
export function facetsOf(cards: DeckCard[], price: (name: string) => number | null): Facets {
  const list = cards.map((dc) => ({ c: cached(dc.name), qty: dc.qty, p: price(dc.name) }));
  const n = (f: Partial<DeckFilter>) => list.reduce((s, x) => s + (passes(x.c, { ...noFilter, ...f }, x.p) ? x.qty : 0), 0);
  const some = <T,>(xs: Facet<T>[]) => xs.filter((x) => x.count > 0);
  return {
    types: some(TYPES.map(([value, label]) => ({ value, label, count: n({ types: [value] }) }))),
    roles: some(tuning.roles.map((r) => ({ value: r.key as string, label: r.label, count: n({ roles: [r.key] }) }))),
    mvs: some([0, 1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, label: mvLabel(value), count: n({ mvs: [value] }) }))),
    colors: some([...WUBRG, ['C', 'Colorless'] as [string, string]].map(([value, label]) => ({ value: value as string, label, count: n({ colors: [value] }) }))),
    prices: some([...bands().map((_, i) => i), bands().length].map((value) => ({ value, label: bandLabel(value), count: n({ prices: [value] }) }))),
    rarities: some(RARITIES.map((value) => ({ value, label: rarityLabel(value), count: n({ rarities: [value] }) }))),
    gc: n({ gc: true }),
  };
}

/** The filter box: "#ramp" finds your tags; anything else looks in the name, the type line and the start of words in the rules text. */
export function matchesText(dc: Pick<DeckCard, 'name' | 'tags'>, typed: string): boolean {
  const t = typed.trim();
  if (t.startsWith('#')) { const q = fold(t.slice(1)); return (dc.tags || []).some((x) => fold(x).startsWith(q)); }
  const q = fold(t);
  if (!q || fold(dc.name).includes(q)) return true;
  const c = cached(dc.name);
  if (!c || q.length < 3) return false; // short words would match nearly every card's text
  return ` ${fold(c.typeLine)}`.includes(' ' + q) || ` ${fold(c.oracle)}`.includes(' ' + q);
}

/** What these cards cost together, copies counted. */
export const totalPrice = (cards: DeckCard[], price: (name: string) => number | null) => cards.reduce((s, c) => s + (price(c.name) || 0) * c.qty, 0);
