import { basicColors, madeBy } from './rulebreaker';
import { overBudget } from './budget';
import { landEntry, untappedPressure, untappedness } from './tapped';
import { isConditional, roleWeight } from './reliable';
import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, Deck, DeckCard, Settings } from '../data/types';
import type { Candidate } from '../sources/types';
import type { Combo } from '../sources/spellbook';
import { cached, isBasic } from '../data/cards';
import { deckStats, targets, bracketStatus, bracketFlags, isControlDeck, needsCleanWipe } from './stats';
import { rank, scoreCard, deckFeatureCounts, goalParts, inPart, spiceLevel, type Scored, type ScoreContext } from './score';
import { popularityOf, themeFitOf, offThemeStaple, freeAllowance, uncappedRole, rampFits, commanderMvOf } from './staples';
import { isSignature, signatureCards, signatureEvery } from './signature';
import { comboPieces, comboMode } from './combos';
import { rolesOf, unconditionalWipe } from './roles';

/** "Finish my deck": fill open slots to 100 with spells (toward role targets), then lands. */

export interface FinishAdd {
  name: string;
  qty: number;
  group: string; // role label, "Synergy", "Lands" or "Basic lands"
  reason: string;
  kind: 'spell' | 'land' | 'basic';
  picked?: boolean; // you chose it in a pick round
}

export interface FinishInput {
  deck: Deck;
  baseline: Baseline;
  settings: Settings;
  pool: Map<string, Candidate>;
  poolCards: Card[];
  landCards: Card[];
  identity: Color[];
  combos: { included: Combo[]; almost: Combo[] };
  /** Staples you chose in the pick rounds: added first, then Finish fills around them. */
  picked?: { name: string; role: string }[];
  /** Cards you passed on in the pick rounds ("None of These" or left unticked): Finish won't add them. */
  passed?: string[];
}

/** An optional swap the review offers when the finished deck is still short on a core role. */
export interface BalanceSwap { cut: string; add: string; role: string; reason: string }

export interface FinishPlan {
  adds: FinishAdd[];
  swaps: BalanceSwap[];
  spellsWanted: number;
  landsWanted: number;
  alternates: Scored[]; // ranked leftover spells, for swaps
  landAlternates: Scored[];
  /** Off-theme staples the fill added against the cap, the most it could add at this spice (role minimums can go
   * past it), and how many more went in free (card draw, and each role's free allowance). */
  staples: { added: number; cap: number; free: number };
}

export const BASICS: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

/** The line about how many of this commander's decks play the card. */
const sourceReason = (s: Scored) => s.reasons.find((r) => /% of .+ decks/.test(r));

function groupOf(s: Scored): string {
  const gap = s.reasons.find((r) => r.startsWith('Fills '));
  if (gap) {
    const role = tuning.roles.find((r) => gap.toLowerCase().startsWith('fills ' + r.label.toLowerCase()));
    if (role) return role.label;
  }
  const first = tuning.roles.find((r) => s.roles.includes(r.key));
  return first && !s.signals.vision && !s.signals.mechanicOverlap ? first.label : 'Synergy';
}

/** Cards that would break the bracket (while within it) or, with combos off, complete an infinite. */
function blocker(deck: Deck, input: FinishInput, stats: ReturnType<typeof deckStats>) {
  const status = bracketStatus(deck, stats, input.combos.included);
  const pieces = comboMode(deck) === 'off' ? comboPieces(input.combos.almost, deck) : new Map();
  return (card: Card) => bracketFlags(card, deck, stats, status, input.combos.almost).length > 0 || pieces.has(card.name);
}

const withCards = (deck: Deck, cards: DeckCard[]): Deck => ({ ...deck, cards });

export function planFinish(input: FinishInput): FinishPlan {
  const { baseline, settings, pool, identity } = input;
  let deck = input.deck;
  let stats = deckStats(deck);
  const t = targets(baseline, stats, identity);
  const landsWanted = Math.max(0, Math.ceil(t.lands - stats.lands));
  const open = Math.max(0, 100 - stats.size);
  const spellsWanted = Math.max(0, open - Math.min(open, landsWanted));
  const adds: FinishAdd[] = [];
  // Your pick-round staples go in first, so the fill re-ranks around them.
  for (const p of input.picked || []) {
    if (adds.length >= spellsWanted || deck.cards.some((c) => c.name === p.name)) continue;
    const label = tuning.roles.find((r) => r.key === p.role)?.label || 'Synergy';
    adds.push({ name: p.name, qty: 1, group: label, reason: 'Your pick', kind: 'spell', picked: true });
    deck = withCards(deck, [...deck.cards, { name: p.name, qty: 1, board: 'main', addedBy: 'finish' }]);
  }
  stats = deckStats(deck);
  const passed = new Set(input.passed || []);
  const mk = (d: Deck) => ({ deck: d, stats: deckStats(d), baseline, settings, deckFeatures: deckFeatureCounts(d, cached) });

  // Spells: greedy, re-ranking after each pick so role gaps and curve update.
  // Popular staples that don't fit the deck's themes are capped by spice (see chooseSpell).
  const spice = swapSpice(deck);
  const stapleCap = Math.round(Math.max(0, spellsWanted - adds.length) * capShare(deck));
  let staplesAdded = 0, staplesFree = 0;
  const freeLeft = freeAllowance(spice);
  const cmdrMv = commanderMvOf(deck.commanders, cached);
  // Free when it's card draw, or its role still has free slots (ramp only when it fits the deck).
  const freeRole = (s: Scored): string | undefined => {
    if (uncappedRole(s.roles)) return 'draw';
    return s.roles.find((r) => (freeLeft[r] ?? 0) > 0 && (r !== 'ramp' || rampFits(s.card, cmdrMv, identity.length, stats.curve[6] || 0, stats.bigMana?.need)));
  };
  const all = rank(input.poolCards.filter((c) => !c.isLand && !passed.has(c.name)), pool, mk(deck), identity);
  // Signature cards keep a share of the fill (tuning.signature), so they stay on the list even when they rank low.
  const sigEvery = signatureEvery(deck);
  const keep = new Set(sigEvery ? signatureCards(all, deck).slice(0, Math.ceil(spellsWanted / sigEvery) * 2) : []);
  let shortlist = all.filter((s, i) => i < tuning.finish.poolDepth || keep.has(s)).map((s) => s.card);
  let sigAdded = 0;
  let leftovers: Scored[] = [];
  // Every part of the goal keeps a small share of the spells, unless you kept skipping its cards.
  const G = tuning.finish.goalParts;
  const parts = goalParts(deck);
  const partShare = parts.length > 1 ? Math.min(G.minShare, G.maxTotal / parts.length) : 0;
  const mine = parts.filter((p) => p.net < G.skippedAt);
  const partBehind = (ranked: Scored[]): Scored[] | undefined => {
    if (!partShare) return undefined;
    const spells = deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c && !c.isLand);
    for (const p of mine) {
      if (spells.filter((c) => inPart(c, p)).length >= Math.floor(partShare * (spells.length + 1))) continue;
      const own = ranked.filter((s) => inPart(s.card, p) && s.score > 0);
      if (own.length) return own;
    }
    return undefined;
  };
  for (let i = adds.length; i < spellsWanted; i++) {
    const isBlocked = blocker(deck, input, stats);
    // The deck cap (in rank's exclusions) keeps money back for every slot still to fill.
    const ranked = rank(shortlist, pool, mk(deck), identity).filter((s) => !isBlocked(s.card));
    const sig = sigEvery && sigAdded < Math.round((i + 1) / sigEvery) ? signatureCards(ranked, deck)[0] : undefined;
    const choice = sig ? { s: sig, staple: false, free: undefined, instead: undefined } : chooseSpell(partBehind(ranked) ?? ranked, { spice, capped: staplesAdded >= stapleCap, short: shortRoles(input, deck, stats), free: freeRole });
    if (!choice) break;
    // Cards from far down the ranking come without their reasons (tuning.feed.reasonsTop).
    const best = choice.s.reasons.length ? choice.s : scoreCard(choice.s.card, pool.get(choice.s.card.name), { ...mk(deck), identity });
    if (isSignature(best)) sigAdded++;
    if (choice.free) { staplesFree++; if (choice.free in freeLeft) freeLeft[choice.free]--; }
    else if (choice.staple) staplesAdded++;
    const reason = choice.instead ? `More on theme than ${choice.instead}` : (sig && !best.signals.goal && sourceReason(best)) || best.reasons[0] || '';
    adds.push({ name: best.card.name, qty: 1, group: groupOf(best), reason, kind: 'spell' });
    deck = withCards(deck, [...deck.cards, { name: best.card.name, qty: 1, board: 'main', addedBy: 'finish' }]);
    stats = deckStats(deck);
    shortlist = shortlist.filter((c) => c !== best.card);
    leftovers = ranked.filter((s) => s !== choice.s);
  }

  // Lands: the rest of the 100 (only up to the land target when spells ran out,
  // so a thin pool isn't padded with lands), some nonbasics, the rest basics split by pips.
  const spellsRanOut = adds.length < spellsWanted;
  const landCap = () => Math.max(0, spellsRanOut ? Math.min(100 - stats.size, Math.ceil(t.lands - stats.lands)) : 100 - stats.size);
  let landSlots = landCap();
  // A Rulebreaker deck's lands also pay for its off-color cards.
  const landIds = basicColors(deck, identity);
  const share = landIds.length <= 1 ? tuning.finish.nonbasicShareMono : tuning.finish.nonbasicShareMulti;
  const nonbasicCount = Math.round(landSlots * share);
  const landBlocked = blocker(deck, input, stats);
  const landRank = rank(input.landCards.filter((c) => !isBasic(c.name)), pool, mk(deck), identity).filter((s) => !landBlocked(s.card));
  // Each nonbasic is checked against what's left of the budget after the ones before it.
  let trial = deck;
  const picks = pickFixingLands(landRank, nonbasicCount, landIds, stats, deck).filter(({ s }) => {
    if (!deck.budgetDeck) return true;
    const st = deckStats(trial);
    if (overBudget(s.card, trial, st)) return false;
    trial = withCards(trial, [...trial.cards, { name: s.card.name, qty: 1, board: 'main', addedBy: 'finish' }]);
    return true;
  });
  for (const { s, why } of picks) {
    adds.push({ name: s.card.name, qty: 1, group: 'Lands', reason: why || s.reasons[0] || '', kind: 'land' });
    deck = withCards(deck, [...deck.cards, { name: s.card.name, qty: 1, board: 'main', addedBy: 'finish' }]);
  }
  const pickedLands = new Set(picks.map((p) => p.s.card.name));
  stats = deckStats(deck);
  landSlots = landCap();
  for (const b of splitBasics(landSlots, landIds, stats, deck.commanders)) adds.push({ ...b, group: 'Basic lands', kind: 'basic' });

  const swaps = balanceSwaps(deck, input, adds, t.roles);
  return { adds, swaps, spellsWanted, landsWanted, alternates: leftovers, landAlternates: landRank.filter((s) => !pickedLands.has(s.card.name)), staples: { added: staplesAdded, cap: stapleCap, free: staplesFree } };
}

/* ---------- Staple cap ----------
 * Popular staples that don't fit the deck's themes are capped by spice, as a share of the spell
 * slots the fill adds (tuning.finish.staples). On-theme staples are free. A less-played card for
 * the same job can take a staple's slot when it's as good, or a bit worse but clearly more on theme
 * (more so at higher spice), costs at most 1 more mana and clears the pick rounds' bars. Role
 * minimums win: past the cap, a staple still goes in when it's the only decent card for a short role.
 */

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export const popularity = (s: Scored) => popularityOf(s.card, s.signals);
export const themeFit = (s: Scored) => themeFitOf(s.signals);
export const isOffThemeStaple = (s: Scored) => offThemeStaple(s.card, s.signals);

/**
 * Swipe feed: has the deck reached its share of off-theme staples for its spice? Counted over the
 * spells in the deck so far (same capBySpice as Finish). Over the cap, the feed lowers their priority.
 */
export function feedStaplesCapped(ctx: ScoreContext, pool: Map<string, Candidate>): boolean {
  let spells = 0, staples = 0;
  const freeLeft = freeAllowance(spiceLevel(ctx.deck));
  for (const dc of ctx.deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (!c || c.isLand) continue;
    spells += dc.qty;
    const s = scoreCard(c, pool.get(c.name), { ...ctx, stapleCapped: false }, false);
    if (!isOffThemeStaple(s) || uncappedRole(s.roles)) continue; // card draw never counts
    const free = s.roles.find((r) => (freeLeft[r] ?? 0) > 0); // each role's first few staples are free
    if (free) freeLeft[free]--;
    else staples += dc.qty;
  }
  return staples >= Math.max(1, Math.round(spells * capShare(ctx.deck)));
}

/** Share of the fill that may be off-theme staples: by spice, and at most concept.finish.stapleCap at bracket 1. */
export function capShare(deck: Deck): number {
  const share = tuning.finish.staples.capBySpice[spiceLevel(deck)] ?? 0.45;
  return deck.bracket === 1 ? Math.min(share, tuning.concept.finish.stapleCap) : share;
}
/** Spice level for swaps and the popularity bar: bracket 1 decks take on-concept cards even if a bit weaker. */
export const swapSpice = (deck: Deck) => (deck.bracket === 1 ? Math.max(spiceLevel(deck), tuning.concept.finish.swapSpice) : spiceLevel(deck));

/** The pick rounds' quality bar at this spice: popular enough (looser as spice rises) and not too much mana for the job. */
function passesBar(s: Scored, role: string | undefined, spice: number): boolean {
  const S = tuning.finish.rounds.staple;
  const mvFrom = S.mvFrom[role ?? 'default'] ?? S.mvFrom.default;
  return popularity(s) >= (S.minPopularityBySpice[spice] ?? 0.35) && s.card.mv <= mvFrom + S.mvOverMax;
}

/** Core roles still under their target (counterspells only in blue control decks). */
function shortRoles(input: FinishInput, deck: Deck, stats: ReturnType<typeof deckStats>): string[] {
  const t = targets(input.baseline, stats, input.identity);
  return tuning.balance.roles.filter((r) => (r !== 'counter' || (input.identity.includes('U') && isControlDeck(input.deck)))
    && ((t.roles[r] || 0) > (stats.roles[r] || 0) || (r === 'wipe' && needsCleanWipe(stats, t.roles.wipe || 0)))); // no wipe that clears every creature yet
}

/** A less-played, more on-theme card that can take this staple's slot, or undefined. */
function swapFor(staple: Scored, top: Scored[], spice: number): Scored | undefined {
  const C = tuning.finish.staples;
  const w = C.themeWeightBySpice[spice] ?? 0;
  const base = themeFit(staple);
  let best: Scored | undefined, bestV = -Infinity;
  for (const x of top) {
    if (x === staple || isOffThemeStaple(x)) continue;
    const role = staple.roles.length ? x.roles.find((r) => staple.roles.includes(r)) : x.roles[0];
    if (staple.roles.length && !role) continue; // must do the same job
    if (x.card.mv > staple.card.mv + C.mvOverStaple || !passesBar(x, role, spice)) continue;
    const gain = themeFit(x) - base;
    const onTheme = gain >= C.themeGainMin;
    const v = x.score + (onTheme ? w * gain : 0);
    if ((onTheme || x.score >= staple.score) && v >= staple.score && v > bestV) { best = x; bestV = v; }
  }
  return best;
}

/**
 * The fill's next spell: the top of the ranking, with off-theme staples swapped or capped.
 * `free`: the role an off-theme staple can go in under for free (card draw, or a role's free allowance), if any.
 */
export function chooseSpell(ranked: Scored[], o: { spice: number; capped: boolean; short: string[]; free?: (s: Scored) => string | undefined }):
  { s: Scored; staple: boolean; instead?: string; free?: string } | undefined {
  const top = ranked.slice(0, tuning.finish.staples.considerTop);
  for (const s of top) {
    if (!isOffThemeStaple(s)) return { s, staple: false };
    const swap = swapFor(s, top, o.spice);
    if (swap) return { s: swap, staple: false, instead: s.card.name };
    const free = o.free?.(s);
    if (free) return { s, staple: true, free };
    if (!o.capped) return { s, staple: true };
    // Over the cap: still fill a short role, with a decent non-staple if there is one, else the staple.
    const role = s.roles.find((r) => o.short.includes(r));
    if (!role) continue;
    const alt = top.find((x) => x !== s && !isOffThemeStaple(x) && x.roles.includes(role) && passesBar(x, role, o.spice));
    return alt ? { s: alt, staple: false } : { s, staple: true };
  }
  const rest = ranked.find((s) => !isOffThemeStaple(s));
  return rest ? { s: rest, staple: false } : ranked[0] && { s: ranked[0], staple: true };
}

/* ---------- Color fixing ---------- */

const BASIC_TYPES: Record<string, string> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };

/** The deck colors a land helps cast: what it taps for, or what a fetch land can find. */
export function landColors(card: Card, identity: Color[], deck?: Deck): Color[] {
  const made = madeBy(card, deck).filter((m): m is Color => identity.includes(m as Color));
  if (made.length) return [...new Set(made)];
  const o = card.oracle;
  if (!/search your library for/i.test(o)) return [];
  const typed = Object.entries(BASIC_TYPES).filter(([t]) => new RegExp(`\\b${t}\\b`).test(o)).map(([, c]) => c as Color).filter((c) => identity.includes(c));
  if (typed.length) return typed;
  return /basic land card/i.test(o) ? [...identity] : [];
}

/** How short each color is: its share of your pips minus its share of your mana sources (0 when covered). */
function colorNeed(identity: Color[], pips: Record<string, number>, sources: Record<string, number>): Record<string, number> {
  const p = identity.reduce((s, c) => s + (pips[c] || 0), 0);
  const q = identity.reduce((s, c) => s + (sources[c] || 0), 0);
  return Object.fromEntries(identity.map((c) => [c, Math.max(0, (p ? (pips[c] || 0) / p : 1 / identity.length) - (q ? (sources[c] || 0) / q : 0))]));
}

/**
 * Nonbasics: mostly the usual ranking, nudged toward lands that make the colors you're
 * short on (and toward duals over colorless utility lands) in multicolor decks. Greedy,
 * so each pick updates what's still short. Not perfect, just skews the right way.
 */
export function pickFixingLands(ranked: Scored[], n: number, identity: Color[], stats: ReturnType<typeof deckStats>, deck?: Deck): { s: Scored; why?: string }[] {
  if (n <= 0) return [];
  const F = tuning.finish.fixing;
  const U = tuning.lands.untapped;
  const mono = identity.length <= 1;
  // Each tapped land picked adds to the deck's count, so a batch (Finish) doesn't fill up on triomes.
  let tapped = stats.tappedLands ?? 0;
  if (mono && untappedPressure(tapped + n) <= 0) return ranked.slice(0, n).map((s) => ({ s }));
  const top = ranked.slice(0, Math.max(F.considerTop, mono ? n : 0));
  const sources = { ...stats.sources };
  const out: { s: Scored; why?: string }[] = [];
  const used = new Set<number>();
  for (let k = 0; k < n && used.size < top.length; k++) {
    const need = colorNeed(identity, stats.pips, sources);
    const press = untappedPressure(tapped);
    let best = -1, bestV = -Infinity;
    top.forEach((s, i) => {
      if (used.has(i)) return;
      const cols = landColors(s.card, identity, deck);
      const fix = mono ? 0 : Math.min(1, cols.reduce((a, c) => a + need[c], 0) * F.needScale) * F.needWeight
        + Math.min(1, Math.max(0, cols.length - 1) / 2) * F.multiWeight
        - (cols.length === 0 ? F.colorlessPenalty : 0);
      const v = 1 - i / top.length + fix + press * untappedness(s.card) * U.pickWeight;
      if (v > bestV) { bestV = v; best = i; }
    });
    used.add(best);
    const s = top[best];
    const e = landEntry(s.card);
    if (e === 'tapped') tapped += 1; else if (e === 'maybe') tapped += U.maybeCounts;
    if (mono) { out.push({ s }); continue; }
    const cols = landColors(s.card, identity, deck);
    for (const c of cols) sources[c] = (sources[c] || 0) + 1;
    out.push({ s, why: cols.length >= 2 ? `Fixes ${cols.join('')}` : undefined });
  }
  return out;
}

/** Pips per color for the basics split: the spells' pips plus the commanders' (weighted, you cast them a lot). */
export function basicPips(stats: ReturnType<typeof deckStats>, commanders: string[]): Record<string, number> {
  const pips = { ...stats.pips };
  const w = tuning.finish.basics.commanderPipWeight;
  for (const n of commanders) {
    for (const sym of cached(n)?.manaCost.match(/\{[^}]+\}/g) || []) for (const c of 'WUBRG') if (sym.includes(c)) pips[c] = (pips[c] || 0) + w;
  }
  return pips;
}

/** Hand out n slots in proportion to weights (largest remainder). */
function apportion(n: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (n <= 0 || sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (w / sum) * n);
  const qty = raw.map(Math.floor);
  let left = n - qty.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { qty[i]++; left--; } });
  return qty;
}

/**
 * Basics, split from the finished deck (spells and nonbasics already in): each color first closes its gap to a
 * source target (pip share of the land count, floored at tuning.finish.basics.minSources when it has pips),
 * then the rest goes by pip share, with at least minEach basics per color that has pips.
 * `skip` leaves out basics you removed in the review.
 */
export function splitBasics(slots: number, identity: Color[], stats: ReturnType<typeof deckStats>, commanders: string[] = [], skip: string[] = []): { name: string; qty: number; reason: string }[] {
  if (slots <= 0) return [];
  if (!identity.length) return skip.includes('Wastes') ? [] : [{ name: 'Wastes', qty: slots, reason: '' }];
  const cols = identity.filter((c) => !skip.includes(BASICS[c]));
  if (!cols.length) return [];
  const B = tuning.finish.basics;
  const pips = basicPips(stats, commanders);
  const totalPips = identity.reduce((s, c) => s + (pips[c] || 0), 0);
  const share = (c: Color) => (totalPips ? (pips[c] || 0) / totalPips : 1 / identity.length);
  const lands = stats.lands + slots;
  const target = (c: Color) => ((pips[c] || 0) > 0 || !totalPips ? Math.max(B.minSources, share(c) * lands) : B.minSourcesNoPips);
  const gap = cols.map((c) => Math.max(0, target(c) - (stats.sources[c] || 0)));
  const gapSum = gap.reduce((a, b) => a + b, 0);
  let qty: number[];
  if (gapSum >= slots) qty = apportion(slots, gap);
  else {
    const base = gap.map(Math.floor);
    const rest = apportion(slots - base.reduce((a, b) => a + b, 0), cols.map((c) => share(c)));
    qty = base.map((q, i) => q + rest[i]);
  }
  // Every color you actually cast gets a couple of basics, taken from the color with the most.
  const min = Math.min(B.minEach, Math.floor(slots / cols.length));
  cols.forEach((c, i) => {
    if ((pips[c] || 0) <= 0 && totalPips) return;
    while (qty[i] < min) {
      const j = qty.indexOf(Math.max(...qty));
      if (j === i || qty[j] <= min) break;
      qty[j]--; qty[i]++;
    }
  });
  return cols.map((c, i) => ({ name: BASICS[c], qty: qty[i], reason: `For your ${colorWord(c)} spells` })).filter((b) => b.qty > 0);
}

const colorWord = (c: Color) => ({ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' })[c];

/**
 * Re-split the basics for a Finish review list after swaps, removals or balance swaps change the spells:
 * same number of basics, spread over the colors the deck now casts. `skip` = basics you removed.
 */
export function resplitBasics(deck: Deck, identity: Color[], nonbasic: { name: string; qty: number }[], basicCount: number, cuts: string[] = [], skip: string[] = []): FinishAdd[] {
  const d = withCards(deck, applyAdds(deck.cards, nonbasic, cuts));
  return splitBasics(basicCount, basicColors(d, identity), deckStats(d), deck.commanders, skip).map((b) => ({ ...b, group: 'Basic lands', kind: 'basic' as const }));
}

/**
 * Still short on removal, ramp, draw...? Pair the best cards for that role with
 * your weakest picks that do none of the short jobs. Never cuts commanders,
 * your signpost picks or 🎯 cards. Offered in the review, off until tapped.
 */
function balanceSwaps(done: Deck, input: FinishInput, adds: FinishAdd[], roleTargets: Record<string, number>): BalanceSwap[] {
  const F = tuning.finish;
  const stats = deckStats(done);
  const short = tuning.balance.roles.filter((r) => (r !== 'counter' || (input.identity.includes('U') && isControlDeck(input.deck))) && (roleTargets[r] || 0) > 0 && (stats.roles[r] || 0) < roleTargets[r] * F.balanceBelow);
  if (!short.length) return [];
  const ctx = { deck: done, stats, baseline: input.baseline, settings: input.settings, deckFeatures: deckFeatureCounts(done, cached) };
  const isBlocked = blocker(done, input, stats);
  const keep = new Set([...done.commanders, ...(done.vision?.picks || []), ...(done.vision?.perfect || [])]);
  const added = new Set(adds.map((a) => a.name));
  const cuts = done.cards
    .filter((c) => c.board === 'main' && !keep.has(c.name))
    .map((c) => cached(c.name))
    .filter((c): c is Card => !!c && !c.isLand && !isBasic(c.name))
    .map((c) => scoreCard(c, input.pool.get(c.name), ctx))
    .filter((x) => !x.roles.some((r) => short.includes(r)))
    .sort((a, b) => Number(added.has(b.card.name)) - Number(added.has(a.card.name)) || a.score - b.score); // Finish's own picks go first
  const candidates = rank(input.poolCards.filter((c) => !c.isLand), input.pool, ctx, input.identity).filter((x) => !isBlocked(x.card));
  const out: BalanceSwap[] = [];
  const used = new Set<string>();
  for (const role of short) {
    const label = tuning.roles.find((r) => r.key === role)!.label.toLowerCase();
    let need = Math.ceil(roleTargets[role] * F.balanceBelow) - (stats.roles[role] || 0);
    for (const c of candidates) {
      if (need <= 0 || out.length >= F.maxSwaps) break;
      if (!c.roles.includes(role) || used.has(c.card.name) || isConditional(c.card, role)) continue; // swaps bring reliable ones
      const cut = cuts.find((x) => !used.has(x.card.name));
      if (!cut) break;
      used.add(c.card.name); used.add(cut.card.name);
      out.push({ cut: cut.card.name, add: c.card.name, role: tuning.roles.find((r) => r.key === role)!.label, reason: `${+(stats.roles[role] || 0).toFixed(1)} ${label} of ${roleTargets[role]}` });
      need -= roleWeight(c.card, role);
    }
  }
  return out;
}

/* ---------- Staple pick rounds ----------
 * Before Finish fills the deck, it asks: for each core role the deck is short on
 * (removal, board wipes, card draw, ramp; counterspells only in blue control decks),
 * one round of 3 cards that fit your colors, bracket and budget, best synergy first.
 * Pick any (or none); Finish adds them and fills the rest. "Just Build It" skips this.
 */

export interface StapleRole { role: string; label: string; have: number; want: number }

/** The deck with your pick-round staples added (for re-scoring the next round). */
function withPicked(deck: Deck, picked: string[]): Deck {
  return withCards(deck, [...deck.cards, ...picked.filter((n) => !deck.cards.some((c) => c.name === n)).map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'finish' as const }))]);
}

/** Roles still short of their full target once your picks so far are in, in round order. Empty when no spell slots are left. */
export function stapleRoles(input: FinishInput, picked: string[] = []): StapleRole[] {
  const R = tuning.finish.rounds;
  const deck = withPicked(input.deck, picked);
  const stats = deckStats(deck);
  const t = targets(input.baseline, stats, input.identity);
  const open = Math.max(0, 100 - stats.size);
  const spellSlots = open - Math.min(open, Math.max(0, Math.ceil(t.lands - stats.lands)));
  if (spellSlots <= 0) return [];
  const blueControl = input.identity.includes('U') && isControlDeck(input.deck);
  return R.roles
    .filter((r) => r !== 'counter' || blueControl) // outside control, blue decks lean on real removal
    .map((role) => ({ role, label: tuning.roles.find((x) => x.key === role)?.label || role, have: +(stats.roles[role] || 0).toFixed(1), want: t.roles[role] || 0 }))
    .filter((r) => r.want > 0 && (r.want - r.have >= R.minShort || (r.role === 'wipe' && needsCleanWipe(stats, r.want))));
}

/**
 * The cards for one pick round. Staples lead: how widely played a card is (EDHREC inclusion
 * for this commander, or its overall EDHREC rank) weighs most, then fit with this deck (the
 * usual score, as a rank) and EDHREC synergy as tiebreaks, with a small nudge against very
 * expensive cards. So Sol Ring and Cultivate beat a niche on-theme ramp card.
 */
export function stapleOptions(input: FinishInput, role: string, picked: string[] = [], seen: Iterable<string> = []): Scored[] {
  const deck = withPicked(input.deck, picked);
  const stats = deckStats(deck);
  const skip = new Set([...seen, ...picked]);
  const isBlocked = blocker(deck, input, stats);
  const ctx = { deck, stats, baseline: input.baseline, settings: input.settings, deckFeatures: deckFeatureCounts(deck, cached) };
  const fits = input.poolCards.filter((c) => !c.isLand && !skip.has(c.name) && rolesOf(c).includes(role));
  const S = tuning.finish.rounds.staple;
  const ranked = rank(fits, input.pool, ctx, input.identity).filter((s) => !isBlocked(s.card));
  const clamp = clamp01;
  const minPop = S.minPopularityBySpice[swapSpice(input.deck)] ?? 0.35;
  const themeW = input.deck.bracket === 1 ? tuning.concept.finish.roundsThemeFit : S.themeFit;
  const mvFrom = S.mvFrom[role] ?? S.mvFrom.default;
  const all = ranked.map((s, i) => {
    const pop = popularity(s);
    // Theme fit: the card also plays into your vision, goal or the deck's mechanics (Sylvan Library in enchantress).
    const g = s.signals;
    const themeFit = clamp(Math.max(g.visionPerfect ?? 0, g.vision ?? 0, g.goal ? 1 : 0, g.theme ?? 0, g.lookingFor ?? 0,
      g.mechanicOverlap ?? 0, g.concept ?? 0, (g['edhrec.theme'] ?? 0) * 2));
    const v = S.popularity * pop + S.quality * (s.grades ? s.grades.quality / 10 : pop) + themeW * themeFit + S.fit * (1 - i / Math.max(1, ranked.length))
      + S.synergy * clamp(s.signals['edhrec.synergy'] ?? 0) - S.manaValue * Math.max(0, s.card.mv - mvFrom)
      + tuning.bracketPower.roundsWeight * (s.signals.bracketPower ?? 0) // bracket 4-5: Sol Ring, Swords; 1-2: Game Changers down
      - S.conditional * (isConditional(s.card, role) ? 1 : 0); // reliable ramp, removal and draw first (reliable.ts)
    return { s, v, ok: pop >= minPop && s.card.mv <= mvFrom + S.mvOverMax };
  }).sort((a, b) => b.v - a.v);
  // Proven staples only (theme fit reorders them, it never lifts a card over the bar);
  // dip below the bar just enough to fill the round when the pool is thin.
  const n = tuning.finish.rounds.options;
  const good = all.filter((x) => x.ok);
  const out = [...good, ...all.filter((x) => !x.ok)].slice(0, n);
  // No wipe that clears every creature yet: the round shows at least one (the best one), if the pool has any.
  if (role === 'wipe' && needsCleanWipe(stats, targets(input.baseline, stats, input.identity).roles.wipe || 0) && !out.some((x) => unconditionalWipe(x.s.card))) {
    const clean = all.find((x) => x.ok && unconditionalWipe(x.s.card)) || all.find((x) => unconditionalWipe(x.s.card));
    if (clean) out.splice(Math.min(out.length, n) - (out.length >= n ? 1 : 0), out.length >= n ? 1 : 0, clean);
  }
  return out.map((x) => x.s);
}

/** Merge the accepted adds into the deck's card list (basics stack onto existing copies). */
export function applyAdds(cards: DeckCard[], adds: { name: string; qty: number }[], cuts: string[] = []): DeckCard[] {
  const out = cards.filter((c) => !(c.board === 'main' && cuts.includes(c.name))).map((c) => ({ ...c }));
  for (const a of adds) {
    const i = out.findIndex((c) => c.name === a.name && c.board === 'main');
    if (i >= 0) out[i].qty += a.qty;
    else {
      const m = out.findIndex((c) => c.name === a.name && c.board === 'maybe');
      if (m >= 0) out.splice(m, 1);
      out.push({ name: a.name, qty: a.qty, board: 'main', addedBy: 'finish' });
    }
  }
  return out;
}
