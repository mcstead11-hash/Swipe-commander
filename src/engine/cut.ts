import { tuning } from '../config/tuning';
import type { Baseline, Card, Deck, DeckCard } from '../data/types';
import type { Candidate } from '../sources/types';
import { cached, isBasic } from '../data/cards';
import { fitOf, gradeCard, gradeWords, blameFor, keyLabel, type Grades, type PeerIndex } from './quality';
import { definingThemes, isThemeKey, themeOfFeature } from './themes';
import { strengthWords } from './strength';
import { rolesOf } from './roles';
import { targets, landTarget, fmt, type DeckStats } from './stats';
import { popularityOf } from './staples';
import { isStarPick, unstarVision } from './swipe';
import { canHaveMany } from './copies';
import { overSize } from './rulebreaker';
import { deadCount, goodCount, inGames } from './games';

/**
 * Cut mode: once a deck is over 100, the Swipe tab shows the deck's own cards, the ones most worth
 * cutting first, until it's back to 100. Cuts go to the Maybe Deck (one copy of a basic is simply removed).
 *
 * Order (lowest keep score first):
 * - spells: worth(), Quality and Fit together with the weaker one counting extra, so a card has to be both good
 *   and on theme to stay late in the stack (ramp, removal and the like needn't be on theme);
 *   a spell whose text the rules can't read counts as at least a typical card of this deck, never as a weak one;
 *   a card filling a role the deck is at or under its target on is pushed back (cutting it opens a gap);
 * - lands: when the deck has more lands than it needs, basics first, then the least played nonbasics;
 *   otherwise every land comes after the spells;
 * - star picks (★) last. Cards you already kept this round are left out.
 *
 * Refine (refineOrder, Matt 2026-12-31) is the same stack at any size, oldest cards first: checking early picks against what the deck became.
 */

export interface CutPick {
  card: Card;
  qty: number;
  keep: number;
  worth: number; // keep before the role and star bonuses, 0-1 (lands: same as keep)
  short: string[]; // roles the deck is at or under target on that this card fills
  grades?: Grades;
  flagged?: boolean; // you flagged it while playtesting (Refine)
  why: string; // one plain line: why it's up for a cut
}

/** How far over the list itself is. On a fresh open its cards are still being looked up, and `stats` would say it's under 100. */
export const listOver = (deck: Deck) => overSize(deck, deck.commanders.length + deck.cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0));
export const overBy = (stats: Pick<DeckStats, 'size' | 'noMaxSize'>) => (stats.noMaxSize ? 0 : Math.max(0, stats.size - 100));

/** An Upgrade deck being swapped card by card: it may run over 100 on purpose ("add, cut later") and has its own Choose Cuts. */
export const swapping = (deck: Pick<Deck, 'mode' | 'upgradeStep' | 'history'>) =>
  deck.mode === 'upgrade' && (deck.upgradeStep === 'swaps' || (!deck.upgradeStep && deck.history.some((h) => h.kind === 'upgradePair')));

/** Cut mode is on for any deck over 100 that isn't mid-swap. */
export const cutMode = (deck: Deck, stats: Pick<DeckStats, 'size' | 'noMaxSize'>) => tuning.cut.on && !swapping(deck) && overBy(stats) > 0;

/** How good a spell is in this deck, 0-1: Quality and Fit, the weaker one counting extra. */
export function worth(card: Card, g: Grades): number {
  if (g.fit === undefined) return g.quality / 10;
  const fit = rolesOf(card).some((r) => tuning.phasing.stapleRoles.includes(r)) ? Math.max(g.fit, tuning.cut.roleFit) : g.fit;
  return (0.25 * (g.quality + fit) + 0.5 * Math.min(g.quality, fit)) / 10;
}

/** Too little of its text was understood to call it weak. A card short on what it needs ("Needs Elves") was understood enough. */
const unread = (g: Grades) => !!g.strength && !g.strength.missing && g.strength.sure < tuning.cut.unreadBelow;

/** Middle Quality of the deck's spells the rules can read (of all of them when there are none). */
function typicalQuality(all: Grades[]): number {
  const readable = all.filter((g) => !unread(g));
  const q = (readable.length ? readable : all).map((g) => g.quality).sort((a, b) => a - b);
  return q.length ? q[q.length >> 1] : 0;
}
/** Grades for cutting: the part of the text nobody could read counts as typical for this deck, not as bad. */
function fairGrades(g: Grades, typical: number): Grades {
  if (!g.strength || g.strength.missing || g.quality >= typical) return g;
  return { ...g, quality: g.quality + (1 - g.strength.sure) * (typical - g.quality) };
}

/** Off theme: name what the card is about instead, and what it does for its mana, so several in a row don't all read the same. */
function offTheme(card: Card, g: Grades, side?: Side): string {
  const fit = gradeWords(card, g).fit;
  if (g.fitLevel !== 'none') return fit;
  const own = definingThemes(card)[0];
  const does = g.strength && !unread(g) ? `. ${strengthWords(card, g.strength)}` : '';
  if (side) return `One of ${side.count} ${keyLabel(side.key)} cards here${does}`;
  return (own ? `${keyLabel(own)}, not one of your main themes` : fit) + does;
}

/**
 * Side themes: a deck runs more than the two or three themes its chips have on, and a list you brought in never said
 * which it cares about. What plenty of its spells share is part of the plan, so those cards aren't off theme (Matt's
 * launch check, 2027-01-01: nine clones in a deck read as Mutate and Counters came up first). Each card's biggest one.
 */
interface Side { key: string; count: number }
function sideThemes(spells: Card[]): Map<string, Side> {
  const keys = new Map(spells.map((c) => [c.name, definingThemes(c)]));
  const counts = new Map<string, number>();
  for (const ks of keys.values()) for (const k of ks) counts.set(k, (counts.get(k) || 0) + 1);
  const out = new Map<string, Side>();
  for (const [name, ks] of keys) {
    const key = ks.filter((k) => counts.get(k)! >= tuning.cut.sideFrom).sort((a, b) => counts.get(b)! - counts.get(a)!)[0];
    if (key) out.set(name, { key, count: counts.get(key)! });
  }
  return out;
}

const GENERIC = 'Good, but the weakest of the lot';
/** Ramp, removal and the like aren't here for the theme, so "off theme" is no reason to cut one. Having more than enough of them is. */
function plenty(card: Card, g: Grades, stats: DeckStats, want: Record<string, number>): string | undefined {
  if (g.fitLevel !== 'none' || g.strength?.missing) return undefined;
  const r = rolesOf(card).find((x) => tuning.phasing.stapleRoles.includes(x) && want[x] > 0 && (stats.roles[x] ?? 0) > want[x]);
  return r && `${roleLabel(r)}: you run ${fmt(stats.roles[r])}, and ${fmt(want[r])} is typical`;
}

/** The short reason a spell is up for a cut: what it's missing, that it's off theme, or that it does little for its mana. Undefined when it's just the weakest of good cards. */
function weakness(card: Card, g: Grades, side?: Side): string | undefined {
  if (g.strength?.missing) return strengthWords(card, g.strength);
  const blame = g.fit === undefined ? 'quality' : blameFor(g);
  if (blame === 'soft') return undefined;
  if (blame === 'fit') return offTheme(card, g, side);
  const rare = !!card.edhrecRank && card.edhrecRank > tuning.quality.rankMid;
  if (unread(g)) return rare ? 'Rarely played in Commander' : 'No clear reason to cut this one';
  if (g.strength && g.strength.v < 0.62) return strengthWords(card, g.strength);
  return rare ? 'Rarely played, and weaker than your other cards' : undefined;
}

/**
 * Cards whose themes the deck moved on from: hardly anything else in it shares them. Each maps to its theme and how many
 * others do it. Themes the goal or the commander asks for never count as left behind, nor do cards doing a staple job.
 */
export function leftBehind(deck: Deck, pool: Map<string, Candidate>, lookup: (n: string) => Card | undefined = cached): Map<string, { key: string; others: number }> {
  const C = tuning.cut, out = new Map<string, { key: string; others: number }>();
  const cmdrs = new Set(deck.commanders);
  const spells = deck.cards.filter((dc) => dc.board === 'main' && !cmdrs.has(dc.name))
    .map((dc) => ({ card: lookup(dc.name), qty: dc.qty })).filter((x): x is { card: Card; qty: number } => !!x.card && !x.card.isLand);
  if (spells.reduce((n, x) => n + x.qty, 0) < C.aloneFrom) return out;
  const counts = new Map<string, number>();
  const rows = spells.map(({ card, qty }) => {
    const fit = fitOf(card, deck, pool.get(card.name)?.signals);
    for (const k of fit.matched) counts.set(k, (counts.get(k) || 0) + qty);
    return { card, qty, fit };
  });
  const asked = new Set((deck.vision?.goalFeatures || []).map((f) => themeOfFeature(f) ?? f));
  for (const n of deck.commanders) { const c = lookup(n); if (c) { for (const k of definingThemes(c)) asked.add(k); for (const k of fitOf(c, deck).matched) asked.add(k); } }
  for (const { card, qty, fit } of rows) {
    const key = fit.key;
    if (!key || !(isThemeKey(key) || key.startsWith('sub:')) || fit.matched.some((k) => asked.has(k))) continue;
    if (rolesOf(card).some((r) => tuning.phasing.stapleRoles.includes(r))) continue;
    if (fit.matched.every((k) => counts.get(k)! - qty <= C.aloneUpTo)) out.set(card.name, { key, others: counts.get(key)! - qty });
  }
  return out;
}

export function cutOrder(deck: Deck, stats: DeckStats, baseline: Baseline, pool: Map<string, Candidate>, peers?: PeerIndex, identity?: readonly string[], lookup: (n: string) => Card | undefined = cached, refine = false): CutPick[] {
  const C = tuning.cut;
  const want = targets(baseline, stats, identity).roles;
  const extraLands = stats.lands - landTarget(stats);
  const kept = new Set((refine ? deck.refineKept : deck.cutKept) || []);
  const alone = refine ? leftBehind(deck, pool, lookup) : undefined;
  const cmdrs = new Set(deck.commanders);
  const flags = new Set((refine && deck.flagged) || []);
  const out: CutPick[] = [];
  const graded = new Map<string, Grades>();
  for (const dc of deck.cards) {
    const card = dc.board === 'main' && !cmdrs.has(dc.name) ? lookup(dc.name) : undefined;
    if (card && !card.isLand) graded.set(dc.name, gradeCard(card, pool.get(card.name), deck, undefined, peers));
  }
  const typical = typicalQuality([...graded.values()]);
  const sides = sideThemes([...graded.keys()].map((n) => lookup(n)!));
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || cmdrs.has(dc.name) || kept.has(dc.name)) continue;
    const card = lookup(dc.name);
    if (!card) continue;
    if (refine && isBasic(card.name) && extraLands <= 0 && !flags.has(dc.name)) continue; // nothing to decide on: the Lands tab sets basics
    const signals = pool.get(card.name)?.signals || {};
    let keep: number, why: string, grades: Grades | undefined, base: number | undefined, short: string[] = [];
    if (card.isLand) {
      if (extraLands > 0) {
        keep = isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals);
        why = `${extraLands >= 1 ? fmt(extraLands) : 'A bit'} more ${extraLands > 1 ? 'lands' : 'land'} than this deck needs`;
      } else {
        keep = C.landKeep + (isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals));
        why = extraLands < 0 ? `Lands: you're at ${fmt(stats.lands)} of ${fmt(landTarget(stats))}, so cutting it opens a gap` : 'Your lands are right on target, so cutting one leaves you short';
      }
    } else {
      grades = fairGrades(graded.get(dc.name)!, typical);
      const side = sides.get(card.name);
      if (side && grades.fit !== undefined) grades = { ...grades, fit: Math.max(grades.fit, C.sideFit) };
      keep = base = worth(card, grades);
      short = rolesOf(card).filter((r) => want[r] > 0 && (stats.roles[r] ?? 0) <= want[r]);
      keep += short.length * C.roleKeep;
      why = short.length
        ? `${roleLabel(short[0])}: you're at ${fmt(stats.roles[short[0]] ?? 0)} of ${fmt(want[short[0]])}, so cutting it opens a gap`
        : plenty(card, grades, stats, want) ?? weakness(card, grades, side) ?? (!refine ? 'Good and on theme. A close call' : blameFor(grades) !== 'soft' ? 'No clear reason to cut this one' : grades.fit === undefined ? 'A good card' : 'Good and on theme');
      const left = alone?.get(card.name);
      if (left) {
        const theme = keyLabel(left.key);
        if (!short.length) why = left.others ? `Only ${left.others} other ${left.others === 1 ? 'card does' : 'cards do'} ${theme} now` : `Nothing else in the deck does ${theme} now`;
      }
      // How it did in the games you logged.
      const G = tuning.games, dead = deadCount(deck, card.name);
      keep += (Math.min(G.maxMarks, goodCount(deck, card.name)) - Math.min(G.maxMarks, dead)) * G.deadKeep;
      if (dead && !short.length) why = `Felt dead in ${inGames(dead)}`;
    }
    if (!refine && isStarPick(deck, card.name)) { keep += C.starKeep; why = 'One of your star picks'; }
    out.push({ card, qty: dc.qty, keep, worth: base ?? keep, short, grades, why, ...(flags.has(dc.name) ? { flagged: true } : {}) });
  }
  return out.sort((a, b) => a.keep - b.keep || a.card.name.localeCompare(b.card.name));
}

/**
 * When each main-deck card went in, oldest first: the version history has the time of its latest add, and the list's own
 * order settles a tie. A replacement takes the old card's place in the list, so the list alone would call it old.
 */
function byAge(deck: Deck): Map<string, number> {
  const at = new Map<string, number>();
  for (const v of deck.versions ?? []) for (const [name, board, qty] of v.lines) if (board === 'main' && qty > 0) at.set(name, v.at);
  const main = deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
  const spot = new Map(main.map((n, i) => [n, i]));
  return new Map([...main].sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0) || spot.get(a)! - spot.get(b)!).map((n, i) => [n, i]));
}

/** Refine: cards you flagged while playtesting, then the whole deck, oldest first (Matt). Basics only come up, at the end, while there are more lands than it needs. */
export const refineOrder = (deck: Deck, stats: DeckStats, baseline: Baseline, pool: Map<string, Candidate>, peers?: PeerIndex, identity?: readonly string[], lookup: (n: string) => Card | undefined = cached): CutPick[] => {
  const age = byAge(deck);
  const rank = (p: CutPick) => (p.flagged ? -2 * age.size : 0) + (isBasic(p.card.name) ? age.size : 0) + (age.get(p.card.name) ?? age.size);
  return cutOrder(deck, stats, baseline, pool, peers, identity, lookup, true).sort((a, b) => rank(a) - rank(b));
};

/** Offered once there's a deck to judge against. Over 100, the Swipe tab is already Cut. */
export const canRefine = (deck: Deck, stats: Pick<DeckStats, 'size' | 'noMaxSize'>) => stats.size >= tuning.cut.refineFrom && !cutMode(deck, stats);

const roleLabel = (key: string) => tuning.roles.find((r) => r.key === key)?.label || key;

/** Takes one card out of the main deck, to the Maybe Deck (one copy of a basic is simply removed). On the undo list. */
export function cutFrom(d: Deck, name: string): Deck {
  const dc = d.cards.find((c) => c.name === name && c.board === 'main');
  if (!dc) return d;
  const card = cached(name);
  const many = !!card && canHaveMany(card);
  let cards: DeckCard[];
  let toMaybe = false;
  if (many && dc.qty > 1) cards = d.cards.map((c) => (c === dc ? { ...c, qty: c.qty - 1 } : c));
  else if (many || d.cards.some((c) => c.name === name && c.board === 'maybe')) cards = d.cards.filter((c) => c !== dc);
  else { cards = d.cards.map((c) => (c === dc ? { ...c, board: 'maybe' as const } : c)); toMaybe = true; }
  const vision = unstarVision(d.vision, name);
  const flagged = !!d.flagged?.includes(name);
  return { ...d, cards, vision, ...(flagged ? { flagged: d.flagged!.filter((n) => n !== name) } : {}), history: [...d.history, { kind: 'cut', name, before: dc, toMaybe, ...(flagged ? { flagged } : {}), ...(vision !== d.vision ? { prevVision: d.vision } : {}) }] };
}

export interface Swap extends CutPick {
  gain: number; // how much better the new card is than this one, 0-1 scale
  clear: boolean; // better by enough to call it an upgrade
}

/**
 * Not on screen since Matt 2026-12-24 (new cards are only added; you choose cuts after, in cutOrder's order).
 * What to take out for `card` when the deck is full, the most to gain first. The new card is graded the same way as
 * the deck's own, so a cut is only called an upgrade when it is one. When the deck already has enough of the new card's
 * job, cards doing that job go first (like for like); when it's short, the weakest card goes and the new one fills the gap.
 * A land makes room among the lands, a spell among the spells. Star picks are never offered.
 */
export function cutsFor(card: Card, deck: Deck, order: CutPick[], ctx: { stats: DeckStats; baseline: Baseline; pool?: Map<string, Candidate>; peers?: PeerIndex; identity?: readonly string[] }, max = tuning.upgrade.cutOptions): Swap[] {
  const C = tuning.cut;
  const fits = order.filter((c) => c.card.isLand === card.isLand && c.card.name !== card.name && !isStarPick(deck, c.card.name));
  if (card.isLand) return fits.slice(0, max).map((c) => ({ ...c, gain: 0, clear: true }));
  const roles = rolesOf(card);
  const want = targets(ctx.baseline, ctx.stats, ctx.identity).roles;
  const enough = roles.filter((r) => want[r] > 0 && (ctx.stats.roles[r] ?? 0) >= want[r]);
  const mine = gradeCard(card, ctx.pool?.get(card.name), deck, undefined, ctx.peers);
  const fills = roles.some((r) => want[r] > 0 && (ctx.stats.roles[r] ?? 0) < want[r]) ? C.fillsGap : 0;
  const value = worth(card, mine) + fills;
  return fits.map((c) => {
    const opens = c.short.filter((r) => !roles.includes(r)); // gaps the new card doesn't cover
    const theirs = rolesOf(c.card);
    const at = c.worth + opens.length * C.roleKeep;
    const gain = value - at, clear = gain >= C.clearGain;
    const same = theirs.find((r) => enough.includes(r));
    const job = same && tuning.roles.find((r) => r.key === same)?.label.toLowerCase();
    const why = opens.length ? c.why
      : !clear ? 'A close call. Your deck has nothing clearly weaker'
        : (c.grades && weakness(c.card, c.grades)) || (job ? `You have enough ${job}, and this is weaker` : GENERIC);
    return { ...c, gain, clear, why, sort: at - (same ? C.sameJob : 0) };
  }).sort((a, b) => a.sort - b.sort || a.card.name.localeCompare(b.card.name)).slice(0, max);
}
