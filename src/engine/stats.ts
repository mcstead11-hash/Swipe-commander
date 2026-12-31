import { madeBy, noMaxSize } from './rulebreaker';
import { priceIn, isBasicLand } from './budget';
import { tappedWeight } from './tapped';
import { tuning } from '../config/tuning';
import type { Baseline, Card, Deck } from '../data/types';
import { cached, isBasic } from '../data/cards';
import { rolesOf, bracketFlagsOf, unconditionalWipe } from './roles';
import { isFastManaGameChanger } from './gameChangers';
import type { Combo } from '../sources/spellbook';
import { relevantCombos } from './combos';
import { bigManaOf, bigManaWords, type BigMana } from './ramp';
import { roleWeight, conditionalRoles } from './reliable';

/** Pure deck analysis: role counts, curve, lands, pips, price, bracket. */

export interface DeckStats {
  size: number; // cards in main incl. commanders
  /** The commander lifts the deck size limit (Whtz), so past 100 nothing needs cutting. */
  noMaxSize?: boolean;
  nonland: Card[];
  roles: Record<string, number>; // conditional Ramp/Removal/Card Draw count as half (engine/reliable.ts); removal includes counterspell credit in blue control decks (see removalFromCounters)
  removalFromCounters: number; // blue control decks: extra counterspells count as part removal (tuning.balance.counterAsRemoval)
  curve: number[]; // nonland count by MV (6 = 6+)
  lands: number; // effective lands incl. MDFC value
  /** The land target you picked for this deck, if any (deck.landTarget). Read it through landTarget(). */
  pickedLands?: number;
  realLands: number;
  /** Lands that enter tapped, weighted (engine/tapped.ts tappedWeight): steers toward untapped lands. Optional for old callers. */
  tappedLands?: number;
  mdfcs: number;
  pips: Record<string, number>;
  sources: Record<string, number>;
  price: number;
  avgMv: number;
  gameChangers: string[];
  /** Permanent Fast Mana Game Changers (also in gameChangers). */
  fastManaGameChangers: string[];
  massLandDenial: string[];
  extraTurns: string[];
  tutors: string[];
  /** Wipes that destroy or exile every creature, no exceptions for flying or toughness (tuning.wipes). */
  cleanWipes?: string[];
  bigMana?: BigMana; // how top-heavy the deck is (engine/ramp.ts): more and bigger ramp
  /** Per role, the cards that fill it only conditionally and count as half (engine/reliable.ts). */
  conditional?: Record<string, string[]>;
}

export function mainCards(deck: Deck): { card: Card; qty: number }[] {
  return deck.cards
    .filter((c) => c.board === 'main')
    .map((c) => ({ card: cached(c.name)!, qty: c.qty }))
    .filter((x) => x.card);
}

/** A deck whose goal or chosen themes are about counterspells / control (not just any blue deck). */
export function isControlDeck(deck: Deck): boolean {
  const v = deck.vision;
  const f = [...(v?.goalFeatures || []), ...(v?.features || []), ...(v?.starred || [])];
  const avoid = new Set(v?.goalAvoid || []);
  return f.some((x) => tuning.balance.controlFeatures.includes(x) && !avoid.has(x));
}

export function deckStats(deck: Deck): DeckStats {
  const cards = mainCards(deck);
  const roles: Record<string, number> = Object.fromEntries(tuning.roles.map((r) => [r.key, 0]));
  const curve = Array(7).fill(0);
  const pips: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const sources: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let realLands = 0, mdfcs = 0, price = 0, mvSum = 0, nonlandCount = 0;
  const nonland: Card[] = [];
  const conditional: Record<string, string[]> = {};
  const fastManaGameChangers: string[] = [];
  const gameChangers: string[] = [], massLandDenial: string[] = [], extraTurns: string[] = [], tutors: string[] = [], cleanWipes: string[] = [];
  const all = [...cards, ...deck.commanders.map((n) => ({ card: cached(n)!, qty: 1 })).filter((x) => x.card)];
  const skipCmdr = deck.budgetSkipCommander ? new Set(deck.commanders) : null;
  for (const { card, qty } of all) {
    if (!skipCmdr?.has(card.name)) price += (isBasicLand(card) ? 0 : priceIn(deck, card) || 0) * qty; // basics count as free
    if (card.gameChanger) gameChangers.push(card.name);
    if (card.gameChanger && isFastManaGameChanger(card.name)) fastManaGameChangers.push(card.name);
    const flags = bracketFlagsOf(card);
    if (flags.includes('massLandDenial')) massLandDenial.push(card.name);
    if (flags.includes('extraTurn')) extraTurns.push(card.name);
    if (rolesOf(card).includes('tutor')) tutors.push(card.name);
    if (card.isLand) {
      realLands += qty;
      for (const m of madeBy(card, deck)) if (m in sources) sources[m] += qty;
      continue;
    }
    if (card.isMdfcLand) {
      mdfcs += qty;
      for (const m of madeBy(card, deck)) if (m in sources) sources[m] += qty * tuning.lands.mdfcLandValue;
    } else if (card.producedMana.length && rolesOf(card).includes('ramp')) {
      for (const m of madeBy(card, deck)) if (m in sources) sources[m] += qty * tuning.analytics.rockSourceValue; // rocks/dorks count partly
    }
    if (deck.commanders.includes(card.name)) continue;
    nonland.push(card);
    nonlandCount += qty;
    mvSum += card.mv * qty;
    curve[Math.min(6, Math.round(card.mv))] += qty;
    for (const r of rolesOf(card)) if (r in roles) roles[r] += qty * roleWeight(card, r); // conditional ones count as half
    for (const r of conditionalRoles(card)) (conditional[r] ||= []).push(card.name);
    if (unconditionalWipe(card)) cleanWipes.push(card.name);
    for (const sym of card.manaCost.match(/\{[^}]+\}/g) || []) {
      for (const c of 'WUBRG') if (sym.includes(c)) pips[c] += qty;
    }
  }
  // Control decks: counterspells past the counterspell target also answer threats, so they count as part removal.
  // Ordinary blue decks keep wanting real removal (Matt: skew to removal unless it's explicitly control).
  const blue = isControlDeck(deck) && deck.commanders.some((n) => cached(n)?.identity.includes('U'));
  const C = tuning.balance.counterAsRemoval;
  const counterTarget = tuning.roles.find((r) => r.key === 'counter')?.target ?? 2;
  const removalFromCounters = blue ? Math.min(C.cap, Math.max(0, roles.counter - counterTarget) * C.each) : 0;
  roles.removal += removalFromCounters;
  const size = cards.reduce((s, c) => s + c.qty, 0) + deck.commanders.length;
  return {
    size, noMaxSize: noMaxSize(deck) || undefined, nonland, roles, removalFromCounters, curve, realLands, mdfcs, tappedLands: tappedWeight(deck),
    lands: realLands + mdfcs * tuning.lands.mdfcLandValue, pickedLands: deck.landTarget,
    pips, sources, price, avgMv: nonlandCount ? mvSum / nonlandCount : 0,
    gameChangers, fastManaGameChangers, massLandDenial, extraTurns, tutors, cleanWipes, conditional,
    bigMana: bigManaOf(nonland, deck.commanders.map((n) => cached(n)).filter((c): c is Card => !!c)),
  };
}

/* ---------- Targets ---------- */

/** How many lands the deck should end up with, MDFCs counting toward it: the number you picked, else the suggested one. */
export function landTarget(stats?: Pick<DeckStats, 'avgMv' | 'nonland' | 'pickedLands'>): number {
  return stats?.pickedLands ?? suggestedLands(stats);
}

/** What the app suggests: 38 lands (tuning.lands.target); only a very low curve trims it. */
export function suggestedLands(stats?: Pick<DeckStats, 'avgMv' | 'nonland'>): number {
  const L = tuning.lands;
  if (!stats || stats.nonland.length < L.lowCurveMinSpells || stats.avgMv >= L.lowCurveBelow) return L.target;
  return Math.max(L.minTarget, L.target - Math.ceil((L.lowCurveBelow - stats.avgMv) / L.lowCurveStep - 1e-9));
}

/** Whether the deck's colors can really fill this role (counterspells need blue). No identity = assume yes. */
export function roleFits(key: string, identity?: readonly string[]): boolean {
  if (!identity) return true;
  const colors = (tuning.roles.find((r) => r.key === key) as { colors?: readonly string[] } | undefined)?.colors;
  return !colors || colors.some((c) => identity.includes(c));
}

/** Role targets; with `identity`, roles the deck's colors can't fill get a target of 0. */
export function targets(baseline: Baseline, stats?: Pick<DeckStats, 'avgMv' | 'nonland' | 'bigMana' | 'pickedLands'>, identity?: readonly string[]) {
  const roles: Record<string, number> = {};
  for (const r of tuning.roles) roles[r.key] = !roleFits(r.key, identity) ? 0 : baseline.deckCount ? baseline.roles[r.key] ?? r.target : r.target;
  // A top-heavy deck (lots of 6+ drops or X spells) wants a few more ramp pieces (tuning.bigMana).
  if (roles.ramp && stats?.bigMana?.extraRamp) roles.ramp += stats.bigMana.extraRamp;
  return {
    roles,
    curve: baseline.deckCount ? baseline.curve : tuning.defaults.curve,
    lands: landTarget(stats),
  };
}

/**
 * The deck still wants a wipe that clears every creature (Matt 2026-12-01: at least 1, tuning.wipes).
 * A nudge only: the feed and Finish lean toward one, Stats says so, nothing is forced. False when the
 * deck's board wipe target is 0 or the stats don't know.
 */
export function needsCleanWipe(stats: Pick<DeckStats, 'cleanWipes'>, wipeTarget: number): boolean {
  return !!stats.cleanWipes && wipeTarget > 0 && stats.cleanWipes.length < tuning.wipes.unconditionalMin;
}

/* ---------- Notes ("light on draw", "heavy on 3-drops") ---------- */

/** A line worth a look. With `role`, it's about that role's count: `light` when there are too few, else too many. */
export interface DeckNote { text: string; role?: string; light?: boolean }

export const deckNotes = (stats: DeckStats, baseline: Baseline, identity?: string[]): string[] => deckNoteRows(stats, baseline, identity).map((n) => n.text);

export function deckNoteRows(stats: DeckStats, baseline: Baseline, identity?: string[]): DeckNote[] {
  const t = targets(baseline, stats, identity);
  const notes: DeckNote[] = [];
  const say = (text: string) => notes.push({ text });
  const progress = Math.min(1, stats.size / 100);
  // Same rule as the Stats tab: few tutors is fine, and roles outside the deck's colors are skipped.
  const neverLight = (key: string) => tuning.analytics.neverLight.includes(key);
  for (const r of tuning.roles) {
    if (!roleFits(r.key, identity)) continue;
    const want = t.roles[r.key] * Math.max(progress, 0.25);
    const have = stats.roles[r.key];
    // Light waits, like the Stats tab's flags: a 5-card deck isn't short on anything yet (Matt 2026-12-28).
    if (want >= 1 && stats.size >= tuning.analytics.flagsFrom && !neverLight(r.key) && have / want < tuning.notes.lightBelow) notes.push({ text: `Light on ${r.label.toLowerCase()} (${+have.toFixed(1)} of ${t.roles[r.key]})`, role: r.key, light: true });
    else if (t.roles[r.key] > 0 && have / t.roles[r.key] > tuning.notes.heavyAbove) notes.push({ text: `Heavy on ${r.label.toLowerCase()} (${+have.toFixed(1)} vs ${t.roles[r.key]})`, role: r.key });
  }
  if (stats.size >= tuning.wipes.noteFrom && needsCleanWipe(stats, t.roles.wipe || 0)) say(tuning.wipes.note);
  const bm = stats.bigMana;
  if (bm?.extraRamp && roleFits('ramp', identity)) say(`Top-heavy (${bigManaWords(bm)}), so aiming for ${t.roles.ramp} ramp and leaning on bigger pieces`);
  stats.curve.forEach((n, mv) => {
    const want = (t.curve[mv] || 0) * Math.max(progress, 0.25);
    if (n - want >= tuning.notes.curveHeavyBy) say(`Heavy on ${mv === 6 ? '6+' : mv}-drops (${n} vs ~${Math.round(t.curve[mv] || 0)})`);
  });
  if (stats.size >= 60) {
    const landWant = t.lands;
    if (stats.lands < landWant - 2) say(`Low on lands (${fmt(stats.lands)} of ${landWant})`);
  }
  for (const c of 'WUBRG') {
    if (stats.pips[c] >= 8 && stats.realLands >= 20 && stats.sources[c] < stats.pips[c] / 3) {
      say(`${colorName(c)} sources look thin for ${stats.pips[c]} ${colorName(c).toLowerCase()} pips`);
    }
  }
  return notes;
}

/** How a count reads on every screen and the share picture: 8.5 stays 8.5 (half counts are conditional cards), 9.0 is 9. */
export const fmt = (n: number) => String(+n.toFixed(1));
export const colorName = (c: string) => ({ W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' })[c] || c;

/* ---------- Bracket guard ---------- */

export interface BracketStatus { within: boolean; problems: string[] }

export function bracketStatus(deck: Deck, stats: DeckStats, combos: Combo[]): BracketStatus {
  if (deck.format === 'pauper') return { within: true, problems: [] }; // Pauper Commander has no brackets or Game Changers
  const rule = tuning.brackets[deck.bracket];
  const problems: string[] = [];
  if (stats.gameChangers.length > rule.gameChangers) problems.push(`${stats.gameChangers.length} Game Changers (limit ${rule.gameChangers})`);
  if (stats.fastManaGameChangers.length > rule.fastManaGameChangers) problems.push(`${stats.fastManaGameChangers.length} fast-mana Game Changers (limit ${rule.fastManaGameChangers})`);
  if (!rule.massLandDenial && stats.massLandDenial.length) problems.push(`Mass land denial: ${stats.massLandDenial.join(', ')}`);
  if (stats.extraTurns.length > rule.extraTurns) problems.push(`${stats.extraTurns.length} extra-turn cards`);
  if (stats.tutors.length > rule.tutors) problems.push(`${stats.tutors.length} tutors (limit ${rule.tutors})`);
  const two = relevantCombos(combos).filter((c) => c.cards.length === 2);
  if (!rule.twoCardCombos && two.length) problems.push(`Two-card combo: ${two[0].cards.join(' + ')}`);
  return { within: problems.length === 0, problems };
}

/** Why adding this card would break the bracket. Empty when it wouldn't, or when the deck is already over. */
export function bracketFlags(card: Card, deck: Deck, stats: DeckStats, status: BracketStatus, almost: Combo[]): string[] {
  if (!status.within || deck.format === 'pauper') return [];
  const rule = tuning.brackets[deck.bracket];
  const out: string[] = [];
  if (card.gameChanger && stats.gameChangers.length + 1 > rule.gameChangers) out.push('Game Changer');
  else if (card.gameChanger && isFastManaGameChanger(card.name) && stats.fastManaGameChangers.length + 1 > rule.fastManaGameChangers) out.push('Fast-mana Game Changer');
  const flags = bracketFlagsOf(card);
  if (flags.includes('massLandDenial') && !rule.massLandDenial) out.push('Mass land denial');
  if (flags.includes('extraTurn') && stats.extraTurns.length + 1 > rule.extraTurns) out.push('Extra turns');
  if (rolesOf(card).includes('tutor') && stats.tutors.length + 1 > rule.tutors) out.push('Tutor limit');
  if (!rule.twoCardCombos && relevantCombos(almost).some((c) => c.cards.length === 2 && c.cards.includes(card.name))) out.push('Two-card combo');
  return out;
}

export function isFull(stats: DeckStats) {
  return stats.size >= 100;
}

export { isBasic };
