import { manaColors } from './rulebreaker';
import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, Deck } from '../data/types';
import { cached, isBasic } from '../data/cards';
import { rolesOf, roleSource } from './roles';
import { deckStats, roleFits, targets, type DeckStats } from './stats';
import { themeFeaturesOf } from './direction';
import { chipKey, chipLabel } from './score';

/** Everything the Stats tab shows, computed from the deck alone (pure). */

export type Level = 'light' | 'ok' | 'heavy';
export interface RoleRow {
  key: string;
  label: string;
  count: number;
  target: number;
  level: Level;
  cards: Card[];
  fromOtags: number; // how many were tagged by Scryfall otags (the rest by rules text)
  conditional: string[]; // cards that fill the role only conditionally and count as half (engine/reliable.ts)
}
export interface ColorRow { color: Color; pips: number; sources: number; want: number; low: boolean; heaviest?: { name: string; pips: number } }
export interface ThemeRow { key: string; label: string; count: number; cards: Card[] }
export interface Analytics {
  stats: DeckStats;
  roles: RoleRow[];
  interaction: { count: number; cards: Card[]; roles: string[] };
  lands: { effective: number; real: number; basics: number; nonbasics: number; mdfcs: Card[]; target: number; level: Level };
  curve: { counts: number[]; target: number[]; cards: Card[][] };
  colors: ColorRow[];
  types: { label: string; count: number; cards: Card[] }[];
  themes: ThemeRow[];
}

export const TYPES = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment'];
export const typePlural = (label: string) => (label === 'Sorcery' ? 'Sorceries' : label + 's');
/** Roles where having few isn't a problem: tutors (bracket-limited). */
const neverLight = (key: string) => tuning.analytics.neverLight.includes(key);
const byMv = (a: Card, b: Card) => a.mv - b.mv || a.name.localeCompare(b.name);
/** Light is judged against the target pro-rated to how built the deck is; Heavy against the full target. */
const level = (have: number, want: number, progress = 1): Level => {
  if (!want) return 'ok';
  if (have / (want * progress) < tuning.analytics.roleLight) return 'light';
  return have / want > tuning.analytics.roleHeavy ? 'heavy' : 'ok';
};

/** Nonland, non-commander cards in the main deck (MDFCs included: their role comes from the spell face). */
function spells(deck: Deck): Card[] {
  const out: Card[] = [];
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || deck.commanders.includes(dc.name)) continue;
    const c = cached(dc.name);
    if (c && !c.isLand) for (let i = 0; i < dc.qty; i++) out.push(c);
  }
  return out;
}

/** True when a card's front face has this type (how Stats and the Deck tab chips count). */
export const hasType = (c: Card, label: string) => c.typeLine.split(' // ')[0].includes(label);

/** Card type counts (front face, nonland, commanders left out), shared by Stats and the Deck tab chips. */
export function cardTypes(nonland: Card[], unique: Card[] = [...new Map(nonland.map((c) => [c.name, c])).values()].sort(byMv)): { label: string; count: number; cards: Card[] }[] {
  return TYPES.map((label) => {
    const cards = unique.filter((c) => hasType(c, label));
    return { label, count: cards.reduce((s, c) => s + nonland.filter((x) => x === c).length, 0), cards };
  }).filter((x) => x.count);
}

/** The Deck tab's type chips: same numbers as Stats' Card types. */
export const deckTypeCounts = (deck: Deck) => cardTypes(spells(deck));

/** Bottom to top in a curve column. A card with two picked types counts once, as the first one here. */
const STACK = ['Battle', 'Creature', 'Planeswalker', 'Artifact', 'Enchantment', 'Instant', 'Sorcery'];

export interface TypeCurve {
  stacks: { label: string; counts: number[] }[]; // one per picked type, bottom to top; index = mana value, 6 = 6+
  counts: number[]; // all picked types together, each card once
  cards: Card[][];
  avgMv: number;
  shared: [string, string][]; // [counted as, also a]: picked types that some cards share
}

/** The mana curve of just these card types, split into one stack per type (Stats > Mana Curve toggles). */
export function curveByType(deck: Deck, picked: string[]): TypeCurve {
  const zero = () => Array<number>(7).fill(0);
  const stacks = STACK.filter((t) => picked.includes(t)).map((label) => ({ label, counts: zero() }));
  const counts = zero(), cards: Card[][] = zero().map(() => []), shared = new Map<string, [string, string]>();
  let mv = 0;
  for (const c of spells(deck).sort(byMv)) {
    const [own, ...rest] = stacks.filter((s) => hasType(c, s.label));
    if (!own) continue;
    const at = Math.min(6, Math.round(c.mv));
    own.counts[at]++;
    counts[at]++;
    mv += c.mv;
    if (!cards[at].includes(c)) cards[at].push(c);
    for (const r of rest) shared.set(own.label + r.label, [own.label, r.label]);
  }
  const n = counts.reduce((s, x) => s + x, 0);
  return { stacks, counts, cards, avgMv: n ? mv / n : 0, shared: [...shared.values()] };
}

export function analyze(deck: Deck, baseline: Baseline, identity: Color[], stats: DeckStats = deckStats(deck)): Analytics {
  const t = targets(baseline, stats, identity);
  const nonland = spells(deck);
  const unique = [...new Map(nonland.map((c) => [c.name, c])).values()].sort(byMv);
  const rolesBy = new Map(unique.map((c) => [c.name, rolesOf(c)]));
  // While the deck is unfinished, judge "light" against a pro-rated target so a 30-card deck isn't all red.
  const progress = Math.max(0.25, Math.min(1, stats.size / 100));

  // Roles the deck's colors can't really fill (counterspells outside blue) aren't shown at all.
  const roles: RoleRow[] = tuning.roles.filter((r) => roleFits(r.key, identity)).map((r) => {
    const cards = unique.filter((c) => rolesBy.get(c.name)!.includes(r.key));
    const count = stats.roles[r.key] ?? cards.length;
    return { key: r.key, label: r.label, count, target: t.roles[r.key], level: neverLight(r.key) && count < t.roles[r.key] ? 'ok' : level(count, t.roles[r.key], progress), cards, fromOtags: cards.filter((c) => roleSource(c) === 'otag').length, conditional: stats.conditional?.[r.key] || [] };
  });
  const interRoles = tuning.analytics.interaction.filter((r) => roleFits(r, identity));
  const inter = unique.filter((c) => rolesBy.get(c.name)!.some((r) => interRoles.includes(r)));

  // Lands
  const main = deck.cards.filter((d) => d.board === 'main');
  let basics = 0, nonbasics = 0;
  const mdfcs: Card[] = [];
  for (const dc of main) {
    const c = cached(dc.name);
    if (!c) continue;
    if (c.isLand) { if (isBasic(c.name)) basics += dc.qty; else nonbasics += dc.qty; }
    else if (c.isMdfcLand) mdfcs.push(c);
  }

  // Curve
  const curveCards: Card[][] = Array.from({ length: 7 }, () => []);
  for (const c of unique) curveCards[Math.min(6, Math.round(c.mv))].push(c);

  // Colors: pips vs sources, each color wants its share of pips times total sources.
  const mana = manaColors(deck, identity);
  const totalPips = mana.reduce((s, c) => s + (stats.pips[c] || 0), 0);
  const totalSources = Math.max(stats.lands, t.lands * Math.min(1, stats.size / 100));
  const colors: ColorRow[] = mana.map((c) => {
    const pips = stats.pips[c] || 0;
    const share = totalPips ? pips / totalPips : 0;
    const want = pips ? Math.max(tuning.analytics.minSources * Math.min(1, stats.size / 100), Math.round(totalSources * share)) : 0;
    let heaviest: ColorRow['heaviest'];
    for (const card of unique) {
      const n = (card.manaCost.split(' // ')[0].match(/\{[^}]+\}/g) || []).filter((s) => s.includes(c)).length;
      if (n >= 2 && (!heaviest || n > heaviest.pips)) heaviest = { name: card.name, pips: n };
    }
    const sources = stats.sources[c] || 0;
    return { color: c, pips, sources, want: Math.round(want), low: want > 0 && sources / want < tuning.analytics.sourcesLowBelow, heaviest };
  });

  const types = cardTypes(nonland, unique);

  return {
    stats,
    roles,
    interaction: { count: inter.length, cards: inter, roles: interRoles },
    lands: { effective: stats.lands, real: stats.realLands, basics, nonbasics, mdfcs, target: t.lands, level: level(stats.lands, t.lands) },
    curve: { counts: stats.curve, target: t.curve, cards: curveCards },
    colors,
    types,
    themes: deckThemes(deck),
  };
}

const nameList = (rows: RoleRow[], max = 3) => {
  const xs = rows.slice(0, max).map((r) => r.label.toLowerCase());
  return xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
};

/** Stats in one line: what the deck is light on and heavy on, furthest off first. */
export function statsLine(a: Pick<Analytics, 'roles'>): string {
  const off = (r: RoleRow) => r.count / (r.target || 1);
  const light = a.roles.filter((r) => r.level === 'light').sort((x, y) => off(x) - off(y));
  const heavy = a.roles.filter((r) => r.level === 'heavy').sort((x, y) => off(y) - off(x));
  const parts = [light.length ? `Light on ${nameList(light)}.` : '', heavy.length ? `Heavy on ${nameList(heavy)}.` : ''].filter(Boolean);
  return parts.length ? parts.join(' ') : 'Every role is close to a typical deck.';
}

/** The deck's top themes from the cards actually in it (commanders count extra), deduped like the vision chips. */
export function deckThemes(deck: Deck): ThemeRow[] {
  const groups = new Map<string, { label: string; cards: Map<string, Card>; weight: number }>();
  const add = (c: Card, w: number) => {
    const seen = new Set<string>();
    for (const f of themeFeaturesOf(c)) {
      const k = chipKey(f);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!groups.has(k)) groups.set(k, { label: chipLabel(f), cards: new Map(), weight: 0 });
      const g = groups.get(k)!;
      g.cards.set(c.name, c);
      g.weight += w;
    }
  };
  for (const n of deck.commanders) { const c = cached(n); if (c) add(c, 2); }
  for (const c of new Map(spells(deck).map((c) => [c.name, c])).values()) add(c, 1);
  return [...groups.entries()]
    .map(([key, g]) => ({ key, label: g.label, count: [...g.cards.values()].filter((c) => !deck.commanders.includes(c.name)).length, cards: [...g.cards.values()].sort(byMv), weight: g.weight }))
    .filter((g) => g.count >= tuning.analytics.themeMinCards)
    .sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))
    .slice(0, tuning.analytics.themes)
    .map(({ weight: _w, ...g }) => g);
}
