import { tuning } from '../config/tuning';
import type { Card, Color, Deck, Settings } from '../data/types';
import { cached, isBasic, knownJunk } from '../data/cards';
import { deckThemes, deckTypeCounts, hasType, TYPES, typePlural } from './analytics';
import { builtHere } from './autoPublish';
import { identityOf } from './commander';
import { formatQuery } from './pauper';
import { loadRoleIndex, rolesOf } from './roles';
import { deckStats, fmt, roleFits, suggestedLands, targets, type DeckStats } from './stats';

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

/**
 * The decks whose cards are here to read. A half-loaded deck would look light on everything, so it's left out,
 * but a stray missing card or two never hides a deck. Cards that can't be in a deck aren't waited for.
 */
export function loadedDecks(decks: Deck[]): Deck[] {
  return decks.filter((d) => {
    const names = [...new Set([...d.commanders, ...d.cards.filter((c) => c.board === 'main').map((c) => c.name)])];
    return d.commanders.every((n) => cached(n)) && names.filter((n) => !cached(n) && !knownJunk(n)).length <= S().missingOk;
  });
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
  phrase: string; // the same, after "You"
  say: string; // what the number is, in words: "Card draw pieces per deck"
  scale?: number; // a rating out of this many (bracket, spice)
  cards: { card: Card; decks: number }[]; // the cards behind it, ones in the most decks first
  mine: number; // average across the decks it applies to
  typical: number;
  per: { id: string; name: string; n: number }[];
}
/** The deck that breaks from the rest, and what gives it away. */
export interface OddDeck { id: string; name: string; commander: string; why: string }
export interface AverageRow { key: string; label: string; mine: number; typical: number; out: boolean }
export interface Style {
  decks: number;
  headline: string;
  traits: Trait[];
  themes: { key: string; label: string; decks: number }[];
  colors: { color: Color; decks: number }[];
  regulars: { card: Card; decks: number }[];
  average: AverageRow[];
  curve: { mine: number[]; typical: number[]; avg: number; typicalAvg: number };
  types: { label: string; n: number }[]; // spells of each type in an average deck
  most?: { id: string; name: string; commander: string }; // closest to your average
  odd?: OddDeck;
}

type Words = [label: string, phrase: string];
interface Point { id: string; name: string; n: number; want: number }
interface Measure { key: string; label: string; unit: (n: string) => string; scale?: number; has?: (c: Card, up: boolean) => boolean; more?: Words; fewer?: Words; by: (typical: number) => number; row?: boolean; points: Point[] }

const colorsOf = (d: Deck) => identityOf(d.commanders.flatMap((n) => cached(n) ?? []));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const count = (typical: number) => Math.max(S().minDiff, typical * S().share);

type Read = { deck: Deck; stats: DeckStats; identity: Color[]; t: ReturnType<typeof targets>; types: Map<string, number> };

const readDecks = (decks: Deck[]): Read[] => decks.map((deck) => {
  const stats = deckStats(deck);
  const identity = colorsOf(deck);
  // Against the app's typical counts, not your favorite decks: those are your taste already.
  const t = targets({ deckCount: 0, roles: {}, curve: [], lands: 0, cardFrequency: {} }, stats, identity);
  return { deck, stats, identity, t, types: new Map(deckTypeCounts(deck).map((x) => [x.label, x.count])) };
});

/** "7 recursion pieces", "3 tutors". */
const roleUnit = (label: string) => (n: string) => `${n} ${label.toLowerCase()}${label.endsWith('s') ? '' : n === '1' ? ' piece' : ' pieces'}`;

function measures(read: Read[]): Measure[] {
  const points = (n: (r: Read) => number | undefined, want: (r: Read) => number): Point[] =>
    read.flatMap((r) => { const v = n(r); return v === undefined ? [] : [{ id: r.deck.id, name: r.deck.name, n: v, want: want(r) }]; });

  const out: Measure[] = tuning.roles.map((role) => ({
    key: role.key, label: role.label, row: true, by: count, unit: roleUnit(role.label), has: (c) => rolesOf(c).includes(role.key),
    more: [`Heavy on ${role.label}`, `run heavy on ${role.label.toLowerCase()}`],
    // Finish My Deck only aims for one protection and graveyard hate card, so few of those is the app's doing, not a habit.
    fewer: tuning.analytics.neverLight.includes(role.key) || role.key in S().typicalRoles ? undefined : [`Light on ${role.label}`, `go light on ${role.label.toLowerCase()}`],
    points: points((r) => (roleFits(role.key, r.identity) ? r.stats.roles[role.key] : undefined), (r) => S().typicalRoles[role.key] ?? r.t.roles[role.key]),
  }));
  out.push(
    { key: 'lands', label: 'Lands', row: true, by: () => S().lands, unit: (n) => `${n} lands`, more: ['Extra Lands', 'run extra lands'], fewer: ['Few Lands', 'run few lands'],
      points: points((r) => r.stats.lands, (r) => suggestedLands(r.stats)) },
    { key: 'mdfc', label: 'MDFCs', row: true, by: count, unit: (n) => `${n} MDFCs`, has: (c) => c.isMdfcLand, more: ['Loves MDFCs', 'love MDFCs'], points: points((r) => r.stats.mdfcs, () => S().mdfcs) },
    { key: 'mv', label: 'Average Spell Cost', row: true, by: () => S().mv, unit: (n) => `${n} mana`, has: (c, up) => (up ? c.mv >= S().bigFrom : c.mv <= S().cheapTo),
      more: ['Expensive Spells', 'play expensive spells'], fewer: ['Cheap Spells', 'keep your spells cheap'],
      points: points((r) => r.stats.avgMv, () => S().typicalMv) },
  );
  for (const [type, typical] of Object.entries(S().types)) {
    const many = typePlural(type);
    out.push({ key: 'type:' + type, label: many, row: type === 'Creature', by: count, unit: (n) => `${n} ${n === '1' ? type.toLowerCase() : many.toLowerCase()}`, has: (c) => hasType(c, type),
      more: [`Loves ${many}`, `love ${many.toLowerCase()}`],
      fewer: type === 'Creature' ? ['Light on Creatures', 'go light on creatures'] : undefined, points: points((r) => r.types.get(type) || 0, () => typical) });
  }
  out.push(
    { key: 'bracket', label: 'Bracket', scale: 5, by: () => S().bracket, unit: (n) => `Bracket ${n}`, more: ['High Power', 'play high power'], fewer: ['Casual Tables', 'keep it casual'],
      points: points((r) => (r.deck.format === 'pauper' ? undefined : r.deck.bracket), () => 3) },
    { key: 'spice', label: 'Spice', scale: 5, by: () => S().spice, unit: (n) => `Spice ${n}`, more: ['Likes It Spicy', 'like it spicy'], fewer: ['Sticks to the Classics', 'stick to the classics'],
      points: points((r) => r.deck.spice, () => tuning.spice.default) },
  );
  return out;
}

const round = (n: number) => String(Math.round(n));
function sayOf(m: Measure, mine: number, typical: number): string {
  if (m.key === 'mv') return `Your average spell costs ${mine.toFixed(1)} mana. Typical is ${typical.toFixed(1)}.`;
  if (m.scale) return `Average ${m.label.toLowerCase()}, out of ${m.scale}`;
  const what = m.unit('').trim();
  return `${what[0].toUpperCase()}${what.slice(1)} per deck`;
}

/** Nonland cards in these decks that fit, the ones in the most decks first, then the best known. */
function cardsBehind(decks: Deck[], has: (c: Card) => boolean): { card: Card; decks: number }[] {
  const n = new Map<string, number>();
  for (const d of decks) for (const c of new Set(d.cards.filter((x) => x.board === 'main' && !d.commanders.includes(x.name)).map((x) => x.name))) n.set(c, (n.get(c) || 0) + 1);
  return [...n].flatMap(([name, k]) => { const card = cached(name); return card && !card.isLand && has(card) ? [{ card, decks: k }] : []; })
    .sort((a, b) => b.decks - a.decks || (a.card.edhrecRank ?? 1e9) - (b.card.edhrecRank ?? 1e9)).slice(0, S().behind);
}

/** Which deck is most like the rest, and which one breaks the pattern (only when it clearly does). */
function spread(ms: Measure[], decks: Deck[]): Pick<Style, 'most' | 'odd'> {
  if (decks.length < 3) return {};
  const rows = decks.map((d) => {
    let sum = 0, k = 0, far = 0, why = '';
    for (const m of ms) {
      const p = m.points.find((x) => x.id === d.id), rest = m.points.filter((x) => x.id !== d.id).map((x) => x.n);
      if (!p || rest.length < 2) continue;
      const avg = mean(rest), z = Math.abs(p.n - avg) / m.by(avg);
      sum += z; k++;
      if (z > far) {
        const num = (n: number) => (m.key === 'mv' ? n.toFixed(1) : m.scale ? styleNum(n) : round(n));
        far = z;
        why = m.key === 'mv' ? `Spells cost ${num(p.n)} mana on average, ${num(avg)} in your others.` : `${m.unit(num(p.n))}, your others average ${num(avg)}.`;
      }
    }
    return { d, off: k ? sum / k : 0, far, why: why[0]?.toUpperCase() + why.slice(1) };
  }).sort((a, b) => a.off - b.off);
  const of = (d: Deck) => ({ id: d.id, name: d.name, commander: d.commanders[0] });
  const last = rows[rows.length - 1], next = rows[rows.length - 2];
  return {
    most: of(rows[0].d),
    odd: last.far >= S().odd.far && last.off >= next.off * S().odd.lead ? { ...of(last.d), why: last.why } : undefined,
  };
}

/** What stands out, strongest first. */
function traitsOf(ms: Measure[], decks: Deck[]): Trait[] {
  const out: (Trait & { score: number })[] = [];
  for (const m of ms) {
    if (m.points.length < S().minDecks) continue; // one blue deck says nothing about counterspells
    const mine = mean(m.points.map((p) => p.n)), typical = mean(m.points.map((p) => p.want));
    const up = mine > typical, words = up ? m.more : m.fewer, by = m.by(typical);
    const score = Math.abs(mine - typical) / by;
    if (!words || score < 1) continue;
    const lean = m.points.filter((p) => (up ? p.n - p.want : p.want - p.n) >= by / 2).length;
    if (lean / m.points.length < S().agree) continue;
    out.push({ key: m.key, label: words[0], phrase: words[1], mine, typical, score, say: sayOf(m, mine, typical), scale: m.scale, cards: m.has ? cardsBehind(decks, (c) => m.has!(c, up)) : [], per: m.points.map(({ id, name, n }) => ({ id, name, n })) });
  }
  // Light can only go down to zero, heavy has no limit: capped, so a big heavy doesn't bury a real light.
  const rank = (t: { score: number }) => Math.min(t.score, 1 / S().share);
  return out.sort((a, b) => rank(b) - rank(a) || b.score - a.score).map(({ score: _s, ...t }) => t);
}

const top = <T>(xs: T[], rank: (x: T) => number, n: number) => [...xs].sort((a, b) => rank(b) - rank(a)).slice(0, n);

const list = (xs: string[]) => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function styleHeadline(phrases: string[]): string {
  if (!phrases.length) return 'Balanced: nothing in your decks strays far from typical.';
  // "You run heavy on ramp and removal", not "run heavy on ramp and run heavy on removal".
  const groups = new Map<string, string[]>();
  for (const p of phrases.slice(0, S().headline)) {
    const [, how, what] = p.match(/^(run heavy on|go light on|love) (.+)$/) ?? [p, p, ''];
    groups.set(how, [...(groups.get(how) || []), what]);
  }
  const xs = [...groups].map(([how, whats]) => `${how} ${list(whats)}`.trim());
  const s = groups.size < phrases.slice(0, S().headline).length ? xs.join(', ') : list(xs);
  return `You ${s}.`;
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
  const read = readDecks(decks), ms = measures(read);
  const all = traitsOf(ms, decks), traits = all.slice(0, S().traits);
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
    colors: ([...'WUBRG'] as Color[]).map((color) => ({ color, decks: colors.get(color) || 0 })).sort((a, b) => b.decks - a.decks),
    // Ties go to the less played card: that one is more yours.
    regulars: top(regulars, (r) => r.decks * 1e6 + Math.min(r.card.edhrecRank ?? 1e5, 1e5), S().regulars),
    average: ms.filter((m) => m.row && m.points.length).map((m) => ({ key: m.key, label: m.label, mine: mean(m.points.map((p) => p.n)), typical: mean(m.points.map((p) => p.want)), out: outliers.has(m.key) })),
    curve: {
      mine: read[0]?.stats.curve.map((_, mv) => mean(read.map((r) => r.stats.curve[mv]))) ?? [], typical: tuning.defaults.curve,
      avg: mean(read.map((r) => r.stats.avgMv)), typicalAvg: S().typicalMv,
    },
    types: TYPES.map((label) => ({ label, n: mean(read.map((r) => r.types.get(label) || 0)) })).filter((t) => t.n >= 0.5).sort((a, b) => b.n - a.n),
    ...spread(ms, decks),
  };
}

export const styleNum = (n: number, key = '') => (key === 'mv' ? n.toFixed(1) : fmt(Math.round(n * 10) / 10));
