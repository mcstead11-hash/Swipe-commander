import { tuning } from '../config/tuning';
import type { Card, Color, Deck, Settings } from '../data/types';
import { cached, isBasic } from '../data/cards';
import { deckThemes, deckTypeCounts, typePlural } from './analytics';
import { builtHere } from './autoPublish';
import { identityOf } from './commander';
import { formatQuery } from './pauper';
import { loadRoleIndex } from './roles';
import { deckStats, fmt, roleFits, suggestedLands, targets } from './stats';

/**
 * Your Style (Matt 2026-12-25): what a player's own finished decks have in common, like heavy on board wipes,
 * light on draw or fond of MDFCs. Locked until they've built tuning.style.decks decks. It only says what stands
 * out against typical counts, and only when most of their decks lean that way, so one odd deck can't define them.
 */

const S = () => tuning.style;

/** Decks that count: built here (not a pasted or copied list) and at 100 cards. Newest first. */
export function styleDecks(decks: Deck[]): Deck[] {
  return decks
    .filter((d) => d.commanders.length > 0 && builtHere(d) && d.commanders.length + d.cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0) === 100)
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
}

export interface StyleProgress { have: number; need: number; left: number; open: boolean; /** Unlocked, not looked at yet. */ fresh: boolean }

/** Once opened it stays open, even if a deck is later reopened or deleted (as long as one is left to read). */
export function styleProgress(decks: Deck[], settings: Pick<Settings, 'styleSeen'>): StyleProgress {
  const have = styleDecks(decks).length, need = S().decks;
  const reached = have >= need;
  return { have, need, left: Math.max(0, need - have), open: reached || (!!settings.styleSeen && have > 0), fresh: reached && !settings.styleSeen };
}

export interface Trait {
  key: string;
  label: string; // "Heavy on Card Draw"
  phrase: string; // the same, mid-sentence
  mine: number; // average across the decks it applies to
  typical: number;
  per: { id: string; name: string; n: number }[];
}
export interface AverageRow { key: string; label: string; mine: number; typical: number; out: boolean }
export interface Style {
  decks: number;
  headline: string;
  traits: Trait[];
  themes: { key: string; label: string; decks: number }[];
  colors: { color: Color; decks: number }[];
  regulars: { card: Card; decks: number }[];
  average: AverageRow[];
}

type Words = [label: string, phrase: string];
interface Point { id: string; name: string; n: number; want: number }
interface Measure { key: string; label: string; more?: Words; fewer?: Words; by: (typical: number) => number; row?: boolean; points: Point[] }

const colorsOf = (d: Deck) => identityOf(d.commanders.flatMap((n) => cached(n) ?? []));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const count = (typical: number) => Math.max(S().minDiff, typical * S().share);

function measures(decks: Deck[]): Measure[] {
  const read = decks.map((deck) => {
    const stats = deckStats(deck);
    const identity = colorsOf(deck);
    // Against the app's typical counts, not your favorite decks: those are your taste already.
    const t = targets({ deckCount: 0, roles: {}, curve: [], lands: 0, cardFrequency: {} }, stats, identity);
    return { deck, stats, identity, t, types: new Map(deckTypeCounts(deck).map((x) => [x.label, x.count])) };
  });
  type Read = (typeof read)[number];
  const points = (n: (r: Read) => number | undefined, want: (r: Read) => number): Point[] =>
    read.flatMap((r) => { const v = n(r); return v === undefined ? [] : [{ id: r.deck.id, name: r.deck.name, n: v, want: want(r) }]; });

  const out: Measure[] = tuning.roles.map((role) => ({
    key: role.key, label: role.label, row: true, by: count,
    more: [`Heavy on ${role.label}`, `heavy on ${role.label.toLowerCase()}`],
    fewer: tuning.analytics.neverLight.includes(role.key) ? undefined : [`Light on ${role.label}`, `light on ${role.label.toLowerCase()}`],
    points: points((r) => (roleFits(role.key, r.identity) ? r.stats.roles[role.key] : undefined), (r) => S().typicalRoles[role.key] ?? r.t.roles[role.key]),
  }));
  out.push(
    { key: 'lands', label: 'Lands', row: true, by: () => S().lands, more: ['Runs Extra Lands', 'runs extra lands'], fewer: ['Runs Few Lands', 'runs few lands'],
      points: points((r) => r.stats.lands, (r) => suggestedLands(r.stats)) },
    { key: 'mdfc', label: 'MDFCs', row: true, by: count, more: ['Loves MDFCs', 'loves MDFCs'], points: points((r) => r.stats.mdfcs, () => S().mdfcs) },
    { key: 'mv', label: 'Avg Mana Value', row: true, by: () => S().mv, more: ['Goes Big', 'goes big'], fewer: ['Keeps It Cheap', 'keeps it cheap'],
      points: points((r) => r.stats.avgMv, () => S().typicalMv) },
  );
  for (const [type, typical] of Object.entries(S().types)) {
    const many = typePlural(type);
    out.push({ key: 'type:' + type, label: many, row: type === 'Creature', by: count, more: [`Loves ${many}`, `loves ${many.toLowerCase()}`],
      fewer: type === 'Creature' ? ['Light on Creatures', 'light on creatures'] : undefined, points: points((r) => r.types.get(type) || 0, () => typical) });
  }
  out.push(
    { key: 'bracket', label: 'Bracket', by: () => S().bracket, more: ['Plays High Power', 'plays high power'], fewer: ['Keeps It Casual', 'keeps it casual'],
      points: points((r) => (r.deck.format === 'pauper' ? undefined : r.deck.bracket), () => 3) },
    { key: 'spice', label: 'Spice', by: () => S().spice, more: ['Likes It Spicy', 'likes it spicy'], fewer: ['Sticks to the Classics', 'sticks to the classics'],
      points: points((r) => r.deck.spice, () => tuning.spice.default) },
  );
  return out;
}

/** What stands out, strongest first. */
function traitsOf(ms: Measure[]): Trait[] {
  const out: (Trait & { score: number })[] = [];
  for (const m of ms) {
    if (m.points.length < S().minDecks) continue; // one blue deck says nothing about counterspells
    const mine = mean(m.points.map((p) => p.n)), typical = mean(m.points.map((p) => p.want));
    const up = mine > typical, words = up ? m.more : m.fewer, by = m.by(typical);
    const score = Math.abs(mine - typical) / by;
    if (!words || score < 1) continue;
    const lean = m.points.filter((p) => (up ? p.n - p.want : p.want - p.n) >= by / 2).length;
    if (lean / m.points.length < S().agree) continue;
    out.push({ key: m.key, label: words[0], phrase: words[1], mine, typical, score, per: m.points.map(({ id, name, n }) => ({ id, name, n })) });
  }
  // Light can only go down to zero, heavy has no limit: capped, so a big heavy doesn't bury a real light.
  const rank = (t: { score: number }) => Math.min(t.score, 1 / S().share);
  return out.sort((a, b) => rank(b) - rank(a) || b.score - a.score).map(({ score: _s, ...t }) => t);
}

const top = <T>(xs: T[], rank: (x: T) => number, n: number) => [...xs].sort((a, b) => rank(b) - rank(a)).slice(0, n);

const list = (xs: string[]) => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function styleHeadline(phrases: string[]): string {
  if (!phrases.length) return 'Balanced: nothing in your decks strays far from typical.';
  // "Heavy on ramp and removal", not "heavy on ramp and heavy on removal".
  const groups = new Map<string, string[]>();
  for (const p of phrases.slice(0, S().headline)) {
    const [, how, what] = p.match(/^(heavy on|light on|loves) (.+)$/) ?? [p, p, ''];
    groups.set(how, [...(groups.get(how) || []), what]);
  }
  const xs = [...groups].map(([how, whats]) => `${how} ${list(whats)}`.trim());
  const s = groups.size < phrases.slice(0, S().headline).length ? xs.join(', ') : list(xs);
  return s[0].toUpperCase() + s.slice(1) + '.';
}

/** Card tags for each deck's colors: the same searches opening the deck made, so usually saved already and the counts match Stats. */
export async function loadStyleTags(decks: Deck[]): Promise<void> {
  const asks = new Map<string, () => Promise<unknown>>();
  for (const d of decks) {
    const identity = colorsOf(d), format = formatQuery(d);
    asks.set(identity.join('') + format, () => loadRoleIndex(identity, format));
  }
  await Promise.all([...asks.values()].map((ask) => ask().catch(() => undefined)));
}

/** Reads decks from styleDecks(); their cards must be loaded. */
export function buildStyle(decks: Deck[]): Style {
  const ms = measures(decks);
  const all = traitsOf(ms), traits = all.slice(0, S().traits);
  const outliers = new Set(all.map((t) => t.key));

  const themes = new Map<string, { key: string; label: string; decks: number }>();
  const colors = new Map<Color, number>();
  const cards = new Map<string, number>();
  for (const d of decks) {
    for (const t of deckThemes(d).slice(0, S().themesPerDeck)) {
      const at = themes.get(t.key) ?? { key: t.key, label: t.label, decks: 0 };
      at.decks++;
      themes.set(t.key, at);
    }
    for (const c of colorsOf(d)) colors.set(c, (colors.get(c) || 0) + 1);
    for (const n of new Set(d.cards.filter((c) => c.board === 'main' && !d.commanders.includes(c.name)).map((c) => c.name))) cards.set(n, (cards.get(n) || 0) + 1);
  }
  // Cards nearly every deck runs (Sol Ring) say nothing about you.
  const regulars = [...cards].flatMap(([name, n]) => {
    const card = cached(name);
    return n >= S().minDecks && card && !card.isLand && !isBasic(name) && (card.edhrecRank ?? Infinity) > S().stapleRank ? [{ card, decks: n }] : [];
  });
  return {
    decks: decks.length,
    headline: styleHeadline(traits.map((t) => t.phrase)),
    traits,
    themes: top([...themes.values()].filter((t) => t.decks >= S().minDecks), (t) => t.decks, S().themes),
    colors: ([...'WUBRG'] as Color[]).map((color) => ({ color, decks: colors.get(color) || 0 })).filter((c) => c.decks).sort((a, b) => b.decks - a.decks),
    // Ties go to the less played card: that one is more yours.
    regulars: top(regulars, (r) => r.decks * 1e6 + Math.min(r.card.edhrecRank ?? 1e5, 1e5), S().regulars),
    average: ms.filter((m) => m.row && m.points.length).map((m) => ({ key: m.key, label: m.label, mine: mean(m.points.map((p) => p.n)), typical: mean(m.points.map((p) => p.want)), out: outliers.has(m.key) })),
  };
}

export const styleNum = (n: number, key = '') => (key === 'mv' ? n.toFixed(2) : fmt(Math.round(n * 10) / 10));
