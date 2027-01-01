import { branchNo, leanOn } from './lean';
import { deckFits } from './rulebreaker';
import { isPauper, legalInPauper } from './pauper';
import { overBudget, priceOf, evenShare, budgetPace } from './budget';
import { landEntry, untappedPressure, untappedness } from './tapped';
import { companionBlock } from './companion';
import { tuning } from '../config/tuning';
import type { Baseline, Card, Deck, Settings } from '../data/types';
import type { Candidate } from '../sources/types';
import { isPlayable, norm, cached } from '../data/cards';
import { lookingForMatch } from './similar';
import { rolesOf, featuresOf, caresAboutType, unconditionalWipe } from './roles';
import { themeOfFeature, themeLabel, isThemeKey, backsFeature, chipWord, themeOfWord } from './themes';
export { backsFeature };
import { targets, isControlDeck, needsCleanWipe, type DeckStats } from './stats';
import { pickSignature, signatureTurn } from './signature';
import { answersGoal, isGenericStaple, isUbiquitous, isTutor } from './phase';
import { offThemeStaple, uncappedRole, rampFits, commanderMvOf, popularityOf } from './staples';
import { failedChecks, checksOf } from './checks';
import { bracketPower, bracketOf, bracketHides, POWER_LABELS } from './power';
import { conceptFit, breaksConcept, tutorTarget, conceptWords } from './concept';
import { themeFitOf } from './staples';
import type { Combo } from '../sources/spellbook';
import { comboMode } from './combos';
import { tribePlural, ownCreatureTypes } from './tribes';
import { GOAL_READS, goalFeaturesOn } from './goalBodies';
import { momentum, steerScore, sideTheme, featureRarity, type Momentum } from './steer';
import { decoyRelax, splitProbe, probeTheme, hasTheme } from './contrast';
import { gradeCard, gradeWords, peerSteps, type Grades, type PeerIndex } from './quality';
import { dryRunPick } from './dryRun';
import { balanceBoost } from './themeBalance';
import { bigRampSignal, bigManaWords } from './ramp';
import { conditionalRoles, roleWeight } from './reliable';
import { rejectSteps, rejectCount } from './rejected';
import { ruleHides, ruleLean } from './rules';
import { deadCount, gameLean, inGames } from './games';

export interface Scored {
  card: Card;
  score: number;
  signals: Record<string, number>;
  reasons: string[];
  roles: string[];
  grades?: Grades; // Quality and Fit (engine/quality.ts); left out for lands
}

export interface ScoreContext {
  deck: Deck;
  stats: DeckStats;
  baseline: Baseline;
  settings: Settings;
  weights?: Record<string, number>; // overrides (upgrade goals)
  phase?: number; // staple phase-in 0..1 (undefined = no phasing)
  deckFeatures?: Map<string, number>; // mechanic counts across your picks
  recent?: string[][]; // features of the last few cards shown, newest last
  comboMap?: Map<string, Combo[]>; // cards that would complete a 2-3 card infinite
  momentum?: Momentum | null; // pull from your last swipes (computed by rank() when left out; null = off)
  stapleCapped?: boolean; // swipe feed: the deck already has its spice share of off-theme staples (feedStaplesCapped)
  identity?: readonly string[]; // the deck's colors (rank() fills it in): roles they can't fill get no target
  peers?: PeerIndex; // the ranked pool by job and mana value, so Quality compares a card with its peers (rank() fills it in)
  goalRarity?: (f: string) => number; // how specific each goal mechanic is in this pool (rank() fills it in; tuning.goal.feed.rareShare)
}

/**
 * Signals that say "you'd want this card" (theme, goal, steering, role gaps...). Their positive part only counts
 * in full when the card is good enough: it's multiplied by the Quality gate (tuning.quality).
 */
export const WANT_SIGNALS = new Set(['vision', 'visionPerfect', 'goal', 'tribe', 'steer', 'mechanicOverlap', 'affinity', 'theme', 'lookingFor',
  'lookingFor.otag', 'lookingFor.found', 'edhrec.theme', 'edhrec.synergy', 'themeBalance', 'roleGap', 'cleanWipe', 'curveFit', 'comboSeek', 'spellbook.combo', 'spice.deepcut', 'gameLean', 'lean']);
/** Signals that say "this card is popular". Their positive part is multiplied by the Fit gate (role cards are exempt: they come in through role slots). */
export const POPULAR_SIGNALS = new Set(['edhrec.inclusion', 'scryfall.popularity']);

/** Signals that follow your recent picks. They count by Fit as well as Quality: sharing a trait with a pick isn't fitting the deck. */
export const TASTE_SIGNALS = new Set(['steer', 'affinity', 'mechanicOverlap']);

/**
 * One signal's real share of the score after the Quality and Fit gates: "want" signals count by the Quality gate,
 * popularity by the Fit gate. The deep-cut (spice) bonus needs both: spice favors rarely played cards that fit the
 * deck, never obscure cards in general (Matt 2026-12-22: an off-theme Axebane Guardian ranked 4th).
 */
export function gatedPart(k: string, c: number, grades: Grades | undefined, fGate: number): number {
  if (!grades || c <= 0) return c;
  if (k === 'spice.deepcut') return c * grades.qGate * grades.fGate;
  if (TASTE_SIGNALS.has(k)) return c * grades.qGate * (grades.tGate ?? 1);
  if (WANT_SIGNALS.has(k)) return c * grades.qGate;
  if (POPULAR_SIGNALS.has(k)) return c * fGate;
  return c;
}

/** Overlap between two feature lists (0-1), ignoring role tags (those have their own logic). */
export function featureSimilarity(a: string[], b: string[]) {
  const A = new Set(a.filter((f) => !f.startsWith('role:'))), B = new Set(b.filter((f) => !f.startsWith('role:')));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export const spiceLevel = (deck: Deck) => Math.min(5, Math.max(1, deck.spice ?? tuning.spice.unsetDefault));
export const spiceOf = (deck: Deck) => tuning.spice.levels[spiceLevel(deck)];

/** Counts of shareable features (creature types, keywords, mechanics) across the deck's nonland picks. */
export function deckFeatureCounts(deck: Deck, lookup: (n: string) => Card | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = lookup(dc.name);
    if (!c || c.isLand) continue;
    for (const f of featuresOf(c)) if (isMechanic(f) && backsFeature(c, f)) m.set(f, (m.get(f) || 0) + dc.qty);
  }
  for (const n of deck.commanders) {
    const c = lookup(n);
    if (c) for (const f of featuresOf(c)) if (isMechanic(f) && backsFeature(c, f)) m.set(f, (m.get(f) || 0) + 3); // commander counts extra
  }
  const starred = new Set(deck.vision?.starred || []);
  for (const f of [...(deck.vision?.features || []), ...(deck.vision?.goalFeatures || [])]) {
    const n = tuning.direction.seedCount * (deck.vision?.goalLight?.includes(f) ? tuning.goal.feed.lightShare : 1) * (starred.has(f) ? tuning.direction.perfectMultiplier : 1);
    m.set(f, (m.get(f) || 0) + n);
  }
  return m;
}
export const isMechanic = (f: string) => f.startsWith('sub:') || f.startsWith('kw:') || f.startsWith('theme:') || f.startsWith('otag:');

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

const themeWordCache = new Map<string, string[]>();
export function themeWords(theme: string): string[] {
  const hit = themeWordCache.get(theme);
  if (hit) return hit;
  const w = themeWordsRaw(theme);
  if (themeWordCache.size > 50) themeWordCache.clear();
  themeWordCache.set(theme, w);
  return w;
}
function themeWordsRaw(theme: string): string[] {
  const stop = new Set(['the', 'and', 'with', 'deck', 'for', 'that', 'cards', 'card', 'lots', 'more', 'want', 'like']);
  return theme.toLowerCase().split(/[^a-z0-9+/-]+/).filter((w) => w.length > 2 && !stop.has(w));
}

export function affinityScore(features: string[], deck: Deck, settings: Settings) {
  if (!features.length) return { value: 0, top: '' };
  let sum = 0, best = 0, top = '';
  for (const f of features) {
    const v = (deck.affinity[f] || 0) + tuning.learning.globalShare * (settings.globalAffinity[f] || 0);
    sum += v;
    if (v > best) { best = v; top = f; }
  }
  return { value: Math.max(-1, Math.min(1, sum / Math.sqrt(features.length) / tuning.learning.clamp)), top };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tutorCache = new WeakMap<Deck, number>();
function tutorCount(deck: Deck): number {
  let n = tutorCache.get(deck);
  if (n === undefined) {
    n = deck.cards.filter((dc) => dc.board === 'main' && (() => { const c = cached(dc.name); return !!c && isTutor(c); })()).length;
    tutorCache.set(deck, n);
  }
  return n;
}

/** A tutor that finds the deck's theme: it fits the deck's direction, or it searches for a type the deck is built on. */
function onThemeTutor(card: Card, ctx: ScoreContext, signals: Record<string, number>): boolean {
  if (!isTutor(card)) return false;
  if (themeFitOf(signals) >= tuning.finish.staples.onThemeAt) return true;
  const t = tutorTarget(card);
  if (!t) return false;
  const stem = t.replace(/s$/, '');
  return (ctx.deckFeatures?.get(`sub:${stem}`) ?? 0) >= 2 || conceptWords(ctx.deck.concept).includes(stem)
    || ctx.deck.commanders.some((n) => (cached(n)?.typeLine || '').toLowerCase().includes(stem));
}

/** Main-deck creatures of the goal's creature types (cached per deck version). */
const tribeCountCache = new WeakMap<Deck, number>();
function tribeCount(deck: Deck, tribes: string[]): number {
  const hit = tribeCountCache.get(deck);
  if (hit !== undefined) return hit;
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (c && ownCreatureTypes(c).some((f) => tribes.includes(f))) n += dc.qty;
  }
  tribeCountCache.set(deck, n);
  return n;
}

/** How many cards in the deck hit one of the goal mechanics (cached per deck version). */
const goalCountCache = new WeakMap<Deck, number>();
function goalCardCount(deck: Deck, gf: string[]): number {
  const hit = goalCountCache.get(deck);
  if (hit !== undefined) return hit;
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (c && !c.isLand && goalFeaturesOn(c, gf).some((f) => gf.includes(f))) n += dc.qty;
  }
  goalCountCache.set(deck, n);
  return n;
}

export const featureLabel = (f: string) => (f.startsWith('sub:') ? tribePlural(f) : cap(rawFeatureLabel(f))); // "Advisors", not "Advisor cards"
/** Labels for a list of features, each shown once (several otags share a label, e.g. three read as Lands Matter). */
export const featureLabels = (fs: string[], max = Infinity): string[] => [...new Set(fs.map(featureLabel))].slice(0, max);
/** Short Title Case label for a theme chip ("Mill", not "Mill cards"). */
export const chipLabel = (f: string) => {
  if (f.startsWith('text:')) return `Says "${f.slice(5)}"`; // the card's words, as written
  const t = themeOfFeature(f) ?? themeOfWord(plainChipLabel(f));
  return t ? themeLabel(t) : plainChipLabel(f);
};
const plainChipLabel = (f: string) => rawFeatureLabel(f).replace(/ cards$/, '').replace(/(^|[\s/(-])([a-z])/g, (_, p, c) => p + c.toUpperCase())
  .replace(/\b(Etb|Ltb|Mv)\b/g, (m) => m.toUpperCase());
/** Themes that read as the same idea on a chip ("Flicker Creature" is Blink, "Sacrifice Outlet" is Sacrifice). */
const CHIP_SYNONYMS: Record<string, string> = {
  'flicker creature': 'blink', flicker: 'blink', 'flicker permanent': 'blink',
  'sacrifice outlet': 'sacrifice', 'free sacrifice outlet': 'sacrifice',
  'life gain': 'lifegain', 'lifegain matter': 'lifegain', 'lifegains matter': 'lifegain',
  reanimation: 'reanimate',
};
/** Key that treats near-identical themes as one chip (theme:mill, kw:mill, otag:mill; Blink and Flicker Creature). */
export const chipKey = (f: string) => {
  const t = themeOfFeature(f);
  if (t) return t;
  const k = chipWord(plainChipLabel(f));
  const syn = CHIP_SYNONYMS[k] ?? k;
  return themeOfWord(syn) ?? syn; // a plain word that names a curated theme is that theme ("Aura" is Auras)
};
/**
 * Theme names for the "Why this card" text: real deck directions only (no Trample,
 * no creature type the card doesn't care about unless you chose it (`chosen`), no card types), one name per idea.
 */
export function themeNames(features: string[], card?: Card, max = 3, chosen = false): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const f of features) {
    if (card && !chosen && !backsFeature(card, f)) continue;
    const kind = f.slice(0, f.indexOf(':'));
    const ok = !!themeOfFeature(f) || kind === 'otag' || (kind === 'sub' && (chosen || (!!card && caresAboutType(card, f))));
    if (!ok) continue;
    const k = chipKey(f);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(chipLabel(f));
    if (out.length >= max) break;
  }
  return out;
}
/** Each theme is named once across the "why" list: the goal line first, then vision, then the rest. */
const THEMED: [RegExp, (names: string, rest: string) => string | null][] = [
  [/^(On your goal: )(.+)$/, (n, p) => p + n],
  [/^((?:Fits|Perfect fit for) your vision: )(.+)$/, (n, p) => p + n],
  [/^(Because you added .+?) \((.+)\)$/, (n, p) => (n ? `${p} (${n})` : p)],
  [/^(You've been picking )(.+)$/, (n, p) => p + n],
  [/^(Same themes as your picks: )(.+)$/, (n, p) => p + n],
];
export function tidyReasons(reasons: string[]): string[] {
  const said = new Set<string>();
  const out = [...reasons] as (string | null)[];
  for (const [re, build] of THEMED) {
    out.forEach((r, i) => {
      const m = r && re.exec(r);
      if (!m) return;
      const [, prefix, list] = m;
      const names = list.split(', ').filter((n) => !said.has(n.replace(/^★ /, '')));
      names.forEach((n) => said.add(n.replace(/^★ /, '')));
      const keepBare = re === THEMED[2][0];
      out[i] = names.length || keepBare ? build(names.join(', '), prefix) : null;
    });
  }
  return out.filter((r): r is string => !!r);
}
const rawFeatureLabel = (f: string) => {
  const [kind, v] = f.split(':');
  if (kind === 'role') return tuning.roles.find((r) => r.key === v)?.label.toLowerCase() || v;
  if (kind === 'mv') return `${v}-drops`;
  if (kind === 'otag' && themeOfFeature(f)) return themeLabel(themeOfFeature(f)!);
  if (kind === 'otag') return v.startsWith('synergy-') ? `${v.slice(8)}s matter` : v.replace(/-/g, ' ');
  if (kind === 'text') return `says "${v}"`; // a word quoted in the goal
  if (GOAL_READS[f]) return GOAL_READS[f].label;
  if (kind === 'body') return v === 'discount' ? 'cheaper than MV' : themeLabel(themeOfFeature(f)!);
  if (kind === 'theme') return isThemeKey(v) ? themeLabel(v) : `${v} cards`;
  if (kind === 'sub' || kind === 'kw') return `${v} cards`;
  return v + (kind === 'type' ? 's' : '');
};

/** 'skipped' while a skipped card is resting, 'blacklisted' after a second skip, null when it may show. */
export function skipState(deck: Deck, name: string): 'skipped' | 'blacklisted' | null {
  if (!deck.skipped.includes(name)) return null;
  const s = deck.skips?.[name] ?? { n: 1, at: 0 }; // older decks: treat as one skip at the start
  if (s.n >= 2) return 'blacklisted';
  return (deck.swipeCount ?? 0) - s.at < tuning.feed.resurfaceAfter ? 'skipped' : null;
}

/** A signpost card you saw and didn't pick rests like a skip: you'd have picked it if you wanted it. */
export function passedSignpost(deck: Deck, name: string): boolean {
  const v = deck.vision;
  if (!v?.passed?.includes(name)) return false;
  return (deck.swipeCount ?? 0) - (v.passedAt ?? 0) < tuning.feed.resurfaceAfter;
}

/**
 * Excluded from suggestion feeds (never because of brackets: those are only flagged).
 * Budget caps and bracket 1 rules do hide cards, because you set them; search still adds anything.
 * `credit`: price of a card leaving in the same move (swap, upgrade cut). Infinity skips the deck cap.
 */
export function excluded(card: Card, deck: Deck, stats: DeckStats, identity: string[], credit = 0): string | null {
  if (deck.cards.some((c) => c.name === card.name) && !/^Basic/.test(card.typeLine)) return 'in deck';
  const skip = skipState(deck, card.name);
  if (skip) return skip;
  if (passedSignpost(deck, card.name)) return 'passed signpost';
  if (deck.commanders.includes(card.name) || deck.companion === card.name) return 'commander';
  if (!deckFits(card, deck, identity)) return 'colors';
  // Sticker sheets, tokens, Attractions, banned... (data/cards.ts). Pauper Commander: printed at common (engine/pauper.ts).
  if (isPauper(deck) ? !legalInPauper(card) : !isPlayable(card)) return 'not legal';
  if (deck.companion) {
    const others = deck.companion.startsWith('Umori') ? deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c) : [];
    const why = companionBlock(card, deck.companion, others);
    if (why) return 'companion';
  }
  if (ruleHides(card, deck)) return 'your rule'; // Profile > My Rules (engine/rules.ts)
  if (bracketHides(card, deck)) return 'bracket'; // fast-mana Game Changers at 1-3 (engine/power.ts)
  if (breaksConcept(card, deck.concept)) return 'concept rule'; // your own bracket 1 rules (no rares, one set...)
  return overBudget(card, deck, stats, credit, credit > 0);
  return null;
}

/** `full` = false skips building the "why" text (rank scores the whole pool that way, then re-scores the top). Scores are identical. */
export function scoreCard(card: Card, cand: Candidate | undefined, ctx: ScoreContext, full = true): Scored {
  const w = { ...tuning.weights, ...spiceOf(ctx.deck).weights, ...(ctx.weights || {}) };
  const signals: Record<string, number> = { ...(cand?.signals || {}) };
  const reasons: string[] = [];
  const t = targets(ctx.baseline, ctx.stats, ctx.identity);
  const roles = rolesOf(card);
  // Lands: quality doesn't move with spice (fetches and shocks always surface); spice only adds variety (landFeed.ts).
  if (card.isLand) {
    // Popularity counts once, through landQuality; deep cuts and random jitter get no spice boost.
    for (const k of POPULAR_SIGNALS) w[k] = 0;
    w['spice.deepcut'] = 0;
    w.jitter = tuning.weights.jitter;
    signals.landQuality = popularityOf(card, signals);
    w.landQuality = tuning.lands.qualityWeight;
    // A deck with a bunch of tapped lands leans toward ones that come in untapped (tuning.lands.untapped).
    const press = untappedPressure(ctx.stats.tappedLands ?? 0);
    if (press > 0) {
      signals.untapped = press * untappedness(card);
      w.untapped = tuning.lands.untapped.weight;
      if (full && signals.untapped > 0) reasons.push(landEntry(card) === 'untapped' ? 'Enters untapped' : 'Can enter untapped');
    }
  }
  // Spell // land cards: a spell now, a land when you need one (Matt 2026-12-08: show more of them).
  if (card.isMdfcLand) {
    signals.mdfcLand = 1;
    w.mdfcLand = tuning.landFeed.mdfcBonus;
    full && reasons.push('Doubles as a land');
  }

  // Role gaps
  let gap = 0, gapRole = '';
  for (const r of roles) {
    const want = t.roles[r] || 0;
    if (!want) continue;
    const g = (Math.max(0, want - (ctx.stats.roles[r] || 0)) / want) * roleWeight(card, r); // conditional fills half the gap
    if (g > gap) { gap = g; gapRole = r; }
  }
  if (gap > 0) {
    signals.roleGap = gap;
    const label = tuning.roles.find((r) => r.key === gapRole)!.label;
    full && reasons.push(`Fills ${label.toLowerCase()} (${+ctx.stats.roles[gapRole].toFixed(1)} of ${t.roles[gapRole]})`);
  }
  // No wipe that clears every creature yet (Matt 2026-12-01): unconditional wipes get a nudge.
  if (roles.includes('wipe') && needsCleanWipe(ctx.stats, t.roles.wipe || 0) && unconditionalWipe(card)) {
    signals.cleanWipe = 1;
    full && reasons.push('Wipes every creature, and the deck has no wipe like that yet');
  }
  if (!roles.length && !card.isLand) signals.noRole = 1;
  // Ramp, Removal or Card Draw that only works sometimes (Zell Dincht, Lightning Bolt): reliable ones first.
  const cond = conditionalRoles(card);
  if (cond.length && cond.length === roles.filter((r) => tuning.reliability.roles.includes(r)).length) {
    signals.conditional = 1;
    full && reasons.push(`Conditional ${tuning.roles.find((r) => r.key === cond[0])?.label.toLowerCase() || cond[0]}, counts as half`);
  }
  // Not a control deck and the counterspells are covered: prefer real removal over more counters.
  if (roles.includes('counter') && !roles.includes('removal') && (ctx.stats.roles.counter || 0) >= (t.roles.counter || 0) && !isControlDeck(ctx.deck)) signals.extraCounter = 1;

  // Curve
  if (!card.isLand) {
    const b = Math.min(6, Math.round(card.mv));
    const totalTarget = t.curve.reduce((a, x) => a + x, 0) || 1;
    const nonland = ctx.stats.curve.reduce((a, x) => a + x, 0);
    const progress = nonland / totalTarget;
    const want = t.curve[b] || 0;
    const fill = want ? ctx.stats.curve[b] / want : 1;
    if (ctx.stats.curve[b] >= want && want >= 0 && nonland > 10) signals.curveOver = Math.min(1, (ctx.stats.curve[b] - want + 1) / 3);
    else if (fill < progress) signals.curveFit = Math.min(1, progress - fill);
  }

  // Learned taste
  const aff = affinityScore(featuresOf(card), ctx.deck, ctx.settings);
  if (aff.value) signals.affinity = aff.value;
  if (full && aff.value > 0.15 && aff.top) {
    const [name] = themeNames([aff.top], card);
    if (name) reasons.push(`You've been picking ${name}`);
  }

  // Steering: your last few swipes pull toward / push away from mechanics, immediately.
  if (ctx.momentum && w.steer && !card.isLand) {
    const st = steerScore(card, ctx.momentum);
    if (st.value) signals.steer = st.value;
    if (st.wanted && full) {
      const [name] = themeNames([st.wanted], card, 1, true);
      if (name) reasons.unshift(`What your picks have in common: ${name}`);
    } else if (st.because && full) {
      const [via] = st.via ? themeNames([st.via], card) : [];
      reasons.unshift(`Because you added ${st.because}${via ? ` (${via})` : ''}`);
    }
  }

  // Just back from a branch: what was left of it, for a while.
  const left = leanOn(ctx.deck, card.name);
  if (left) {
    signals.lean = left;
    full && reasons.unshift(`More from your ${ctx.deck.lean!.from.split(',')[0]} branch: ${ctx.deck.lean!.label}`);
  }

  // Mechanic overlap with your picks (what makes spicy picks still fit)
  if (ctx.deckFeatures && ctx.deckFeatures.size) {
    const mine = featuresOf(card).filter((f) => isMechanic(f) && backsFeature(card, f));
    let sum = 0;
    const shared: string[] = [];
    for (const f of mine) {
      const n = ctx.deckFeatures.get(f) || 0;
      if (n >= 2) {
        const sat = tuning.learning.saturateAt;
        const v = n <= sat ? Math.min(1, n / 6) : Math.max(0.2, 1 - (n - sat) / sat); // fades once a mechanic is everywhere
        sum += v;
        shared.push(f);
      }
    }
    if (sum > 0) {
      signals.mechanicOverlap = Math.min(1, sum / Math.sqrt(Math.max(1, mine.length)));
      const names = full ? themeNames(shared, card) : [];
      if (names.length) reasons.push(`Same themes as your picks: ${names.join(', ')}`);
    }
  }

  // Deck goal: its mechanics lead the feed until the deck has plenty of them.
  const light = new Set(ctx.deck.vision?.goalLight || []);
  const gf = (ctx.deck.vision?.goalFeatures || []).filter((f) => !f.startsWith('role:'));
  if (gf.length && !card.isLand) {
    const hits = goalFeaturesOn(card, gf).filter((f) => gf.includes(f));
    if (hits.length) {
      const G = tuning.goal.feed;
      const have = goalCardCount(ctx.deck, gf);
      let fade = have <= G.fadeFrom ? 1 : Math.max(G.fadeFloor, 1 - (1 - G.fadeFloor) * (have - G.fadeFrom) / Math.max(1, G.fadeTo - G.fadeFrom));
      // Keep skipping goal cards and the goal backs off, so what you do pick can come through.
      if (ctx.momentum) {
        const S = tuning.steering;
        const p = Math.min(0, ...hits.map((f) => ctx.momentum!.pull.get(f) || 0));
        if (p < 0) fade *= Math.max(S.goalRelaxFloor, 1 / (1 - p / S.goalRelaxAt));
        fade *= decoyRelax(hits, ctx.momentum.contrast); // its goal mechanic is the part of your picks you don't want on its own
      }
      // A specific goal mechanic (Donate, Pingers) leads over a common one that half the pool has (Tokens, Artifacts).
      // One you asked for "a little" of (Blink in "some light blink") pulls gently, however many you have.
      const spec = Math.max(...hits.map((f) => (ctx.goalRarity?.(f) ?? 1) * (light.has(f) ? G.lightShare : 1)));
      signals.goal = fade * spec;
      const names = full ? themeNames(hits, card, 2, true) : [];
      if (names.length) reasons.unshift(`On your goal: ${names.join(', ')}`);
    }
  }

  // Tribal: a creature type the goal picked (Advisors) is the deck's backbone. Its cards lead until the deck has plenty,
  // whether or not their text names the type.
  const tribes = (ctx.deck.vision?.goalFeatures || []).filter((f) => f.startsWith('sub:') && !(ctx.deck.vision?.offThemes || []).includes(f));
  if (tribes.length && !card.isLand) {
    const mine = ownCreatureTypes(card).filter((f) => tribes.includes(f));
    if (mine.length) {
      const T = tuning.goal.tribe;
      const have = tribeCount(ctx.deck, tribes);
      signals.tribe = have <= T.fadeFrom ? 1 : Math.max(T.fadeFloor, 1 - (1 - T.fadeFloor) * (have - T.fadeFrom) / Math.max(1, T.fadeTo - T.fadeFrom));
      full && reasons.unshift(`Your tribe: ${mine.map(tribePlural).join(', ')}`);
    }
  }

  // Things the goal says no to ("no sacrifice", "stop their recursion").
  const avoid = ctx.deck.vision?.goalAvoid || [];
  if (avoid.length && !card.isLand) {
    const hits = goalFeaturesOn(card, avoid).filter((f) => avoid.includes(f));
    if (hits.length) { signals.goalAvoid = 1; full && reasons.push(`Your goal says no to ${themeNames(hits, card, 1)[0] ?? featureLabel(hits[0])}`); }
  }

  // Your own Show More / Show Less rules.
  const lean = ruleLean(card, ctx.deck);
  if (lean) { signals.rule = lean; full && reasons.push(lean > 0 ? 'You asked for more of these' : 'You asked for fewer of these'); }
  // You've said no to it in other decks too: a little lower for each one (never hidden).
  const rej = rejectSteps(ctx.settings, card.name);
  if (rej) { signals.rejected = rej; full && reasons.push(`You've passed on it in ${rejectCount(ctx.settings.rejected?.[card.name])} decks`); }

  // Your games with this deck ("How did it play?").
  if (ctx.deck.games?.length) {
    const g = gameLean(card, ctx.deck);
    if (g.value) signals.gameLean = g.value;
    if (full && g.from) reasons.push(`Like ${g.from}, which carried a game`);
    const dead = deadCount(ctx.deck, card.name);
    if (dead) { signals.playedDead = Math.min(tuning.games.maxMarks, dead); full && reasons.push(`Felt dead in ${inGames(dead)}`); }
  }

  // Deck vision
  const vf = [...(ctx.deck.vision?.features || []), ...(ctx.deck.vision?.goalFeatures || [])];
  if (vf.length) {
    const hits = goalFeaturesOn(card, vf).filter((f) => vf.includes(f));
    const star = new Set(ctx.deck.vision?.starred || []);
    const starHits = hits.filter((f) => star.has(f));
    const normal = hits.filter((f) => !star.has(f));
    const picked = new Set(ctx.deck.vision?.features || []); // a theme your signpost picks or chips turned on counts in full
    if (normal.length) signals.vision = Math.min(1, normal.reduce((n, f) => n + (light.has(f) && !picked.has(f) ? tuning.goal.feed.lightShare : 1), 0) / 2) * decoyRelax(normal, ctx.momentum?.contrast ?? undefined);
    if (starHits.length) signals.visionPerfect = Math.min(1, starHits.length / 2);
    if (hits.length && full) {
      const starred = themeNames(starHits, card, 3, true);
      const label = [...starred.map((n) => '★ ' + n), ...themeNames(normal, card, 3, true).filter((n) => !starred.includes(n))].slice(0, 3).join(', ');
      if (label) reasons.unshift(`${starHits.length ? 'Perfect fit for' : 'Fits'} your vision: ${label}`);
    }
  }

  // Payoffs vs enablers: one of your themes is short on one side and this card is on it.
  const bal = balanceBoost(card, ctx.deck);
  if (bal) { signals.themeBalance = bal.value; full && reasons.unshift(bal.reason); }

  // 🎯 More like the cards you marked "what I'm looking for"
  let similarTo: string | undefined;
  if (!card.isLand && ctx.deck.vision?.perfect?.length) {
    const targets = ctx.deck.vision.perfect.map((n) => cached(n)).filter(Boolean) as Card[];
    const m = lookingForMatch(card, targets);
    if (m.value > 0) signals.lookingFor = m.value;
    if (m.target && m.value >= tuning.lookingFor.minToShow) similarTo = m.target.name;
    if (m.target && m.value >= tuning.lookingFor.minToShow) full && reasons.unshift(`Like your 🎯 ${m.target.name}`);
  }

  // Deep cut
  if (!card.edhrecRank || card.edhrecRank > tuning.spice.deepCutRank) {
    signals['spice.deepcut'] = 1;
    if (spiceLevel(ctx.deck) >= 3 && !card.isLand) full && reasons.push('Deep cut: rarely played');
  }

  // Theme notes
  const words = themeWords(ctx.deck.theme);
  if (words.length) {
    const text = (card.oracle + ' ' + card.typeLine + ' ' + card.name).toLowerCase();
    const hits = words.filter((x) => text.includes(x.replace(/s$/, '')));
    if (hits.length) {
      signals.theme = Math.min(1, hits.length / Math.min(2, words.length));
      full && reasons.push(`Matches your theme: ${hits.join(', ')}`);
    }
  }

  // Collection
  if (ctx.settings.collectionOn && ctx.settings.collection.some((n) => norm(n) === norm(card.name))) {
    signals.owned = 1;
    full && reasons.push('You own it');
  }

  // Budget pressure
  const price = priceOf(card);
  if (ctx.deck.budgetDeck && price) {
    // Scaled to what's left per open slot, so on a $15 deck a $1 card is already a big ask.
    const even = Math.max(0.01, evenShare(ctx.deck, ctx.stats, card));
    if (price > even * tuning.budget.priceyEvenShares) signals.nearBudget = Math.min(1, price / (even * tuning.budget.paceFullShares));
    const pace = budgetPace(card, ctx.deck, ctx.stats);
    if (pace) signals.budgetPace = pace;
  }

  // Bracket 1 concept: the idea behind the deck (flavor, story, art style).
  if (ctx.deck.concept?.text && !card.isLand) {
    const cf = conceptFit(card, ctx.deck.concept);
    if (cf.value) { signals.concept = cf.value; full && reasons.unshift(`Fits your concept: ${cf.hits.slice(0, 3).join(', ')}`); }
  }

  // Bracket: favor what decks at this bracket want (fast mana, tutors, Game Changers at 4-5), push it down at 1-2.
  const rule = tuning.brackets[bracketOf(ctx.deck)];
  const power = card.isLand ? { value: 0 } : bracketPower(card, ctx.deck, {
    gameChangers: ctx.stats.gameChangers.length < rule.gameChangers, tutors: ctx.stats.tutors.length < rule.tutors,
    fastManaGameChangers: (ctx.stats.fastManaGameChangers?.length ?? 0) < rule.fastManaGameChangers,
  }, onThemeTutor(card, ctx, signals));
  if (power.value) {
    signals.bracketPower = power.value;
    if (power.value > 0 && bracketOf(ctx.deck) >= tuning.bracketPower.capExemptFrom) signals.powerStaple = 1;
    if (full && power.top && power.value >= 1) reasons.push(`Strong pick for bracket ${bracketOf(ctx.deck)}: ${POWER_LABELS[power.top]}`);
  }

  // Phasing: hold back generic staples early, let them in later (synergistic ones first).
  if (ctx.phase !== undefined && isGenericStaple(card, cand, !!signals.theme || answersGoal(card, ctx.deck))) {
    const P = tuning.phasing;
    signals.staplePhase = 1;
    const tutor = isTutor(card);
    // Higher brackets loosen the tutor limits and let power cards (fast mana, tutors, Game Changers) in sooner.
    const B = tuning.bracketPower, br = bracketOf(ctx.deck);
    const T = B.tutors[br] ?? { early: P.tutorPenalty, late: P.tutorLatePenalty, cap: P.tutorCap };
    let early = tutor ? T.early : isUbiquitous(card, cand) ? P.ubiquitousPenalty : P.earlyPenalty;
    const late = tutor ? (tutorCount(ctx.deck) >= T.cap ? P.tutorPenalty : T.late) : P.latePenalty;
    if (!tutor && power.value > 0 && B.phaseRelief[br] !== undefined) early *= B.phaseRelief[br]; // tutors use their own table above
    w.staplePhase = early * (1 - ctx.phase) + late * ctx.phase;
    if (signals.cleanWipe) {
      signals.cleanWipe *= ctx.phase;
      if (!signals.cleanWipe) reasons.splice(reasons.findIndex((r) => r.startsWith('Wipes every')), 1);
    }
    if (signals.roleGap) {
      signals.roleGap *= ctx.phase;
      if (!signals.roleGap) reasons.splice(reasons.findIndex((r) => r.startsWith('Fills')), 1);
    }
  }

  // Combos (2-3 card infinites). Only Seek pulls combo pieces up; Flag just marks them, Off pushes them down.
  const mode = comboMode(ctx.deck);
  if (mode !== 'seek') delete signals['spellbook.combo'];
  const combos = ctx.comboMap?.get(card.name);
  if (combos?.length) {
    const partners = combos[0].cards.filter((n) => n !== card.name).join(' + ');
    if (mode === 'off') signals.comboOff = 1;
    if (mode === 'seek') signals.comboSeek = 1;
    full && reasons.unshift(`Completes an infinite combo with ${partners}${combos[0].produces[0] ? ` (${combos[0].produces[0]})` : ''}`);
  }

  // Variety: don't serve near-copies of what you just saw
  if (ctx.recent?.length) {
    const mine = featuresOf(card);
    const sim = Math.max(...ctx.recent.map((r) => featureSimilarity(mine, r)));
    if (sim > tuning.feed.recentSimilarity) signals.recentSimilar = sim;
  }

  // No goal: prefer cards a source vouches for (EDHREC, Scryfall popularity, your decks)
  // over cards that only got into the pool by sharing a tag with something.
  if (!card.isLand && !gf.length) {
    const N = tuning.feed.noGoal;
    w['edhrec.synergy'] = (w['edhrec.synergy'] ?? 0) * N.synergyBoost;
    // A Scryfall text-search hit alone doesn't count: it only means the words matched.
    const vouched = Object.entries(cand?.signals || {}).some(([k, v]) => v > 0 && /^(edhrec|userDecks|history|spellbook)\./.test(k));
    const fits = signals.vision || signals.visionPerfect || signals.lookingFor || (signals.steer ?? 0) > 0 || signals.theme || signals.owned;
    if (!vouched && !fits && spiceLevel(ctx.deck) <= N.unbackedUpToSpice) signals.unbacked = 1;
  }

  // Staple cap (by spice, shared with Finish): past the deck's share of off-theme staples, they drop in priority. Never hidden.
  // Card draw is never capped.
  if (ctx.stapleCapped && !uncappedRole(roles) && offThemeStaple(card, signals)) signals.stapleCap = 1;
  // Guided mode: a card that fixes a failed deck check (no win conditions, nothing that answers indestructible...).
  if (!card.isLand || /\/\//.test(card.oracle)) {
    const failed = failedChecks(ctx.stats, ctx.settings, () => mainCards(ctx.deck));
    if (failed.size) {
      const fixes = checksOf(card).filter((k) => failed.has(k));
      if (fixes.length) {
        signals.checkGap = 1;
        full && reasons.push(`Adds ${tuning.checks.list.find((c) => c.key === fixes[0])!.label.toLowerCase()}`);
      }
    }
  }
  // Ramp that doesn't fit (costs as much as the commander, or Cultivate-style fixing in 1-2 colors) drops a little, unless it's on theme.
  const bm = ctx.stats.bigMana;
  if (roles.includes('ramp') && themeFitOf(signals) < tuning.finish.staples.onThemeAt
    && !rampFits(card, commanderMvOf(ctx.deck.commanders, cached), (ctx.identity ?? []).length, ctx.stats.curve[6] || 0, bm?.need)) signals.rampMisfit = 1;
  // A top-heavy deck (6+ drops, X spells) leans on ramp that makes 2+ mana or puts lands down over one-mana dorks.
  if (bm && roles.includes('ramp')) {
    const big = bigRampSignal(card, bm);
    if (big) {
      signals.bigRamp = big;
      if (full && big > 0) reasons.push(`Big ramp for your ${bigManaWords(bm)}`);
    }
  }

  signals.jitter = hash(card.name + ctx.deck.id + Math.floor(ctx.deck.history.length / tuning.feed.jitterReshuffleEvery));

  // Quality and Fit: a card has to clear both (tuning.quality).
  const grades = card.isLand ? undefined : gradeCard(card, cand, ctx.deck, signals, ctx.peers);
  if (grades && w.cardQuality) signals.cardQuality = grades.quality / 10;
  if (grades && similarTo && grades.fitLevel === 'similar') grades.similarTo = similarTo;
  const gated = tuning.quality.on && !!grades;
  const roleCard = roles.some((r) => tuning.phasing.stapleRoles.includes(r));
  const fGate = gated && !roleCard ? grades!.fGate : 1;
  let score = 0;
  for (const [k, v] of Object.entries(signals)) score += gatedPart(k, v * (w[k] ?? 0), gated ? grades : undefined, fGate);
  // At higher spice, lead the "why" with synergy and put popularity last.
  if (!full) return { card, score, signals, reasons, roles, grades };
  // A source line that already names your 🎯 card ("Tagged … like your 🎯 X") makes "Like your 🎯 X" a repeat.
  const fromSources = cand?.reasons || [];
  const all = [...fromSources, ...tidyReasons(reasons).filter((r) => !(r.startsWith('Like your 🎯 ') && fromSources.some((s) => s.includes(r.slice(5)))))];
  const ordered = spiceLevel(ctx.deck) >= 3
    ? [...all.filter((r) => !/EDHREC decks|budget list/.test(r)), ...all.filter((r) => /EDHREC decks|budget list/.test(r))]
    : all;
  return { card, score, signals, reasons: ordered, roles, grades };
}

/** Quality and Fit in plain words for the drill-down, e.g. "Quality 2/10: Rarely played (EDHREC #20,648)". */
export function gradeLines(s: Scored): { quality: string; fit: string } | undefined {
  if (!s.grades) return undefined;
  const w = gradeWords(s.card, s.grades);
  return { quality: w.quality, fit: w.fit };
}

export function rank(cards: Card[], pool: Map<string, Candidate>, ctx: ScoreContext, identity: string[]): Scored[] {
  return finish(rankSteps(cards, pool, ctx, identity));
}

/** Runs a sliced job to the end in one go. */
export function finish<T>(g: Generator<void, T>): T {
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/**
 * `rank` in slices: yields every `sliceMs` so a caller can hand the main thread back
 * (a drag or the next frame) between slices. Same result as rank.
 */
export function* rankSteps(cards: Card[], pool: Map<string, Candidate>, ctx: ScoreContext, identity: string[], sliceMs = Infinity): Generator<void, Scored[]> {
  if (ctx.momentum === undefined) ctx = { ...ctx, momentum: momentum(ctx.deck, cards) ?? null };
  if (!ctx.peers) ctx = { ...ctx, peers: yield* peerSteps(cards, pool, sliceMs) };
  if (!ctx.identity) ctx = { ...ctx, identity };
  if (!ctx.goalRarity && ctx.deck.vision?.goalFeatures?.length) ctx = { ...ctx, goalRarity: featureRarity(cards, tuning.goal.feed.rareShare, tuning.goal.feed.commonFloor) };
  // Score everything without the "why" text, then fill it in for the top of the list (all anyone reads).
  const ranked: Scored[] = [];
  let t = sliceMs < Infinity ? performance.now() : 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (!excluded(c, ctx.deck, ctx.stats, identity)) ranked.push(scoreCard(c, pool.get(c.name), ctx, false));
    if (sliceMs < Infinity && (i & 31) === 31 && performance.now() - t > sliceMs) { yield; t = performance.now(); }
  }
  ranked.sort((a, b) => b.score - a.score);
  const top = Math.min(ranked.length, tuning.feed.reasonsTop);
  for (let i = 0; i < top; i++) ranked[i] = scoreCard(ranked[i].card, pool.get(ranked[i].card.name), ctx);
  return ranked;
}

/** Which rule picked a feed card (for the admin steering log). */
export interface PickWhy { reason?: 'top' | 'wildcard' | 'signature' | 'roleGap' | 'goalTurn' | 'dryRun' | 'sideTheme' | 'offGoal' | 'probe' | 'maybe' | 'list' | 'landSlot' | 'mdfcSlot' | 'fallback'; detail?: string }

/**
 * Picks the next card. Usually a weighted draw among the top few (so the
 * same order doesn't repeat), sometimes a wildcard from further down.
 */
export function pickNext(
  ranked: Scored[], rng = Math.random,
  explore = tuning.feed.explore, depth = tuning.feed.exploreDepth,
  topN = tuning.feed.sampleTopN, temperature = tuning.feed.temperature, why?: PickWhy,
): Scored | undefined {
  if (!ranked.length) return undefined;
  if (rng() < explore) { if (why) why.reason = 'wildcard'; return ranked[Math.floor(rng() * Math.min(depth, ranked.length))]; }
  if (why) why.reason = 'top';
  if (temperature <= 0 || topN <= 1) return ranked[0];
  const top = ranked.slice(0, topN);
  const weights = top.map((s) => Math.exp((s.score - top[0].score) / temperature));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) if ((r -= weights[i]) <= 0) return top[i];
  return top[0];
}

/** One part of the goal: its mechanics, swipes since you last saw one of its cards, and how many more noes than yeses it has had. */
export interface GoalPart { features: string[]; ago: number; net: number }

/** The parts of the goal and how your swipes treated each. Parts wanted only "a little", and ones turned off, don't count. */
export function goalParts(deck: Deck): GoalPart[] {
  const v = deck.vision;
  if (!v?.goalFeatures?.length) return [];
  const out = new Set([...(v.goalLight ?? []), ...(v.offThemes ?? []), ...(v.goalAvoid ?? [])].map(chipKey));
  const byKey = new Map<string, GoalPart>();
  for (const f of v.goalFeatures) {
    const k = chipKey(f), p = byKey.get(k);
    if (p) p.features.push(f); else if (!out.has(k)) byKey.set(k, { features: [f], ago: Infinity, net: 0 });
  }
  const parts = [...byKey.values()];
  let ago = 0;
  for (let i = deck.history.length - 1; i >= 0; i--) {
    const a = deck.history[i];
    if (a.kind !== 'swipe' || branchNo(a)) continue;
    const c = cached(a.name);
    if (c) {
      for (const p of parts) {
        if (!inPart(c, p)) continue;
        p.ago = Math.min(p.ago, ago);
        p.net += a.dir === 'left' ? 1 : a.dir === 'right' ? -1 : 0;
      }
    }
    ago++;
  }
  for (const p of parts) p.ago = Math.min(p.ago, ago);
  return parts;
}
export const inPart = (c: Card, p: GoalPart) => goalFeaturesOn(c, p.features).some((f) => p.features.includes(f));

/** Parts of the goal the feed has left unseen too long (tuning.steering.goalTurn), most overdue first. The first part asked for comes up sooner. */
export function goalPartsDue(deck: Deck): GoalPart[] {
  const parts = goalParts(deck), G = tuning.steering.goalTurn;
  if (parts.length < 2) return [];
  return parts.map((p, i) => ({ p, late: p.ago / ((i ? G.after : G.leadAfter) * (1 + Math.max(0, p.net))) }))
    .filter((x) => x.late >= 1).sort((a, b) => b.late - a.late).map((x) => x.p);
}

/** Every how many cards one comes from outside the goal (0 = never, no goal): tuning.steering.sideEvery, wider while you keep turning those down. */
export function sideGap(deck: Deck): number {
  const S = tuning.steering, gf = deck.vision?.goalFeatures || [];
  if (!(S.sideEvery > 0) || !gf.length) return 0;
  let no = 0;
  for (let i = deck.history.length - 1; i >= 0; i--) {
    const a = deck.history[i];
    if ((a.kind !== 'swipe' && a.kind !== 'add') || branchNo(a)) continue;
    const c = cached(a.name);
    if (!c || c.isLand || goalFeaturesOn(c, gf).some((f) => gf.includes(f))) continue;
    if (a.kind === 'add' || a.dir !== 'left') break;
    no++;
  }
  return S.sideEvery * Math.min(S.sideBackoff.max, 1 + Math.floor(no / S.sideBackoff.per));
}

/**
 * The feed's pick: usually pickNext, but every tuning.steering.sideEvery-th
 * card comes from the strongest theme you're picking outside your deck goal,
 * so a side theme isn't drowned out by the goal boost.
 */
export function pickFeed(ranked: Scored[], deck: Deck, m: Momentum | null | undefined, rng = Math.random, explore?: number, depth?: number, gapRole?: string, ahead = 0, why?: PickWhy): Scored | undefined {
  const S = tuning.steering;
  const n = deck.swipeCount ?? 0;
  // A long run of no's: back to the deck's strongest theme cards for a few (engine/dryRun.ts).
  const back = dryRunPick(ranked, deck, ahead);
  if (back) { if (why) Object.assign(why, { reason: 'dryRun', detail: back.grades?.fitKey }); return back; }
  // Signature turn: a card this commander's decks play far more than others do (engine/signature.ts).
  const every = sideGap(deck);
  const sideSlot = every > 0 && n % every === every - 1;
  if (!sideSlot && signatureTurn(deck)) {
    const pick = pickSignature(ranked, deck, rng);
    if (pick) { if (why) why.reason = 'signature'; return pick; }
  }
  // Balance slot: every Nth card is the best one for the role you're furthest behind on (see engine/balance).
  const B = tuning.balance;
  if (gapRole && B.every > 0 && n % B.every === B.every - 1 && !sideSlot) {
    const pick = ranked.find((r) => r.roles.includes(gapRole));
    if (pick) { if (why) Object.assign(why, { reason: 'roleGap', detail: gapRole }); return pick; }
  }
  if (sideSlot) {
    const side = sideTheme(deck, m, S.sideMinAccepts);
    if (side) {
      const pick = ranked.find((r) => featuresOf(r.card).includes(side.feature) && !r.signals.goal);
      if (pick) { if (why) Object.assign(why, { reason: 'sideTheme', detail: side.feature }); return pick; }
    } else {
      // No side theme yet: this slot shows one of the best off-goal cards, so you get a chance to start one.
      const off = ranked.filter((r) => !r.signals.goal);
      const pick = pickNext(off, rng, 0, 1, tuning.feed.sampleTopN * 2);
      if (pick) { if (why) why.reason = 'offGoal'; return pick; }
    }
  }
  // Goal turn: a part of the goal you haven't seen in a while gets its best card.
  const G = S.goalTurn;
  if (G.every > 0 && n % G.every === 0) {
    for (const part of goalPartsDue(deck)) {
      const pick = ranked.find((r) => !r.card.isLand && r.signals.goal && inPart(r.card, part));
      if (pick) { if (why) Object.assign(why, { reason: 'goalTurn', detail: part.features[0] }); return pick; }
    }
  }
  // Split probe: after a pick with several themes, its themes take turns, then lean toward the one you take.
  const probe = splitProbe(deck);
  const pt = probe && probeTheme(probe, ahead);
  if (pt) {
    const pool = ranked.slice(0, tuning.steering.contrast.probe.reach).filter((r) => !r.card.isLand && hasTheme(r.card, pt));
    const pick = pickNext(pool, rng, 0, 1);
    if (pick) { if (why) Object.assign(why, { reason: 'probe', detail: pt }); return pick; }
  }
  return pickNext(ranked, rng, explore, depth, undefined, undefined, why);
}

/** Updates affinity maps after an action. Returns new maps. */
export function learn(
  deckAff: Record<string, number>,
  globalAff: Record<string, number>,
  features: string[],
  signal: number,
) {
  const L = tuning.learning;
  const d: Record<string, number> = {}, g = { ...globalAff };
  for (const [k, v] of Object.entries(deckAff)) if (Math.abs(v * L.decay) > 0.01) d[k] = v * L.decay; // older taste fades
  const clamp = (x: number) => Math.max(-L.clamp, Math.min(L.clamp, x));
  for (const f of features) {
    d[f] = clamp((d[f] || 0) + signal * L.deckRate);
    g[f] = clamp((g[f] || 0) + signal * L.globalRate);
  }
  return { deck: d, global: g };
}

/** Main-deck cards (lands included), looked up in the card cache. */
function mainCards(deck: Deck): Card[] {
  return deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c);
}
