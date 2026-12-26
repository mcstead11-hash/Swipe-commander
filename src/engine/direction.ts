import { ruleHides, ruleLean } from './rules';
import { tuning } from '../config/tuning';
import { goalFeaturesOn } from './goalBodies';
import { TRIBE_TYPES, themeTuning } from '../config/themes';
import { conceptFit, breaksConcept } from './concept';
import { bracketPower, bracketHides } from './power';
import type { Card, Deck, DeckVision } from '../data/types';
import type { Candidate } from '../sources/types';
import { featuresOf } from './roles';
import { themesOf, definingThemes, themeOfFeature, weakThemeScores, themeScores, isBroadTheme } from './themes';
import { isMechanic, chipKey, chipLabel } from './score';
import { merit } from './quality';
import { isGenericStaple } from './phase';
import { steerFeatures } from './steer';
import { wantsTribe } from './tribes';

/** Deck direction rounds: pick 1 of 3 cards per round to set the deck's idea. */

const mech = (c: Card) => new Set(featuresOf(c).filter(isMechanic));
/** Did a pick match the goal? */
export const hitsGoal = (c: Card, goal: string[]) => goalFeaturesOn(c, goal).some((f) => goal.includes(f));

function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** How much a card says "this is what the deck is about": synergy, theme-ness, not a staple. */
export function directionScore(c: Card, cand?: Candidate, onGoal = false) {
  const s = cand?.signals || {};
  let v = (s['edhrec.synergy'] ?? 0) * 3 + (s['edhrec.inclusion'] ?? 0) + (s['spellbook.combo'] ?? 0) + (s['edhrec.theme'] ?? 0);
  v += Math.min(1, mech(c).size / 4) * 0.5;
  if (isGenericStaple(c, cand, onGoal)) v -= 3;
  // A theme's flag-bearer should be a card worth playing, not its weakest example.
  if (tuning.quality.on) v += (merit(c, s) - 0.5) * tuning.quality.signpostWeight;
  return v;
}

/** A tribe only counts as a direction when the card's text cares about it (not Ashiok's own subtype). */
const caresAbout = (c: Card, f: string) => !f.startsWith('sub:') || new RegExp('\\b' + f.slice(4).replace(/[^a-z]/g, '.').replace(/f$/, '') + '(f|fs|ves|s|es)?\\b', 'i').test(c.oracle.replace(/\bnon-\w+/gi, '').replace(new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ''));
const PREFER = ['otag:', 'theme:', 'kw:', 'sub:'];

export function visionFeatures(picks: Card[], commanders: Card[], perfect: Set<string> = new Set()): { features: string[]; starred: string[]; groups: { key: string; features: string[]; weight: number; starred: boolean }[] } {
  // Near-identical themes (theme:mill, kw:mill, otag:mill) are one chip: counts merge under one key.
  const counts = new Map<string, number>();
  const rep = new Map<string, string>();
  const all = new Map<string, Set<string>>();
  const starred = new Set<string>();
  const cmdr = new Set(commanders.flatMap((c) => [...mech(c)]));
  for (const c of picks) {
    const w = perfect.has(c.name) ? tuning.direction.perfectMultiplier : 1;
    const seen = new Set<string>();
    const defining = new Set(cardThemes(c));
    for (const f of themeFeaturesOf(c, true)) { // taxonomy themes and cared-about tribes only
      if (isBroad(f) && !cmdr.has(f)) continue; // Creature Spells is only a direction when your commander is about it
      const k = chipKey(f);
      if (!all.has(k)) all.set(k, new Set());
      all.get(k)!.add(f);
      const r = rep.get(k);
      if (!r || PREFER.findIndex((p) => f.startsWith(p)) < PREFER.findIndex((p) => r.startsWith(p))) rep.set(k, f);
      if (seen.has(k)) continue;
      seen.add(k);
      counts.set(k, (counts.get(k) || 0) + w * (cmdr.has(f) ? 1.5 : 1) * (defining.has(f) ? 1 : tuning.direction.secondaryThemeWeight));
      if (w > 1) starred.add(k);
    }
  }
  // A creature type most of your picks share (four Hydras) is a direction too, even if no card's text names it.
  for (const [f, t] of sharedTribes(picks, commanders, perfect)) {
    const k = chipKey(f);
    if (!all.has(k)) all.set(k, new Set());
    all.get(k)!.add(f);
    if (!rep.has(k)) rep.set(k, f);
    counts.set(k, Math.max(counts.get(k) || 0, t.weight));
    if (t.starred) starred.add(k);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const keys = sorted.slice(0, tuning.direction.visionFeatures).map(([k]) => k);
  const features = keys.map((k) => rep.get(k)!);
  const groups = sorted.map(([k, w]) => ({ key: k, features: [rep.get(k)!, ...[...all.get(k)!].filter((f) => f !== rep.get(k))], weight: w, starred: starred.has(k) }));
  return { features, starred: keys.filter((k) => starred.has(k)).map((k) => rep.get(k)!), groups };
}

/** Creature types (own type line) on a card. */
const ownTribes = (c: Card) => [...new Set(featuresOf(c).filter((f) => f.startsWith('sub:')))];

/**
 * Creature types enough of your picks are (not just care about) to count as a
 * theme: at least tribe.minPicks picks and tribe.minShare of them, more for
 * types that are everywhere (Human). Your commander being one, or caring
 * about it, lowers the bar by one pick.
 */
export function sharedTribes(picks: Card[], commanders: Card[], perfect: Set<string> = new Set()): Map<string, { weight: number; starred: boolean; picks: number }> {
  const T = tuning.direction.tribe;
  const out = new Map<string, { weight: number; starred: boolean; picks: number }>();
  if (!picks.length) return out;
  const tally = new Map<string, { n: number; w: number; starred: boolean }>();
  for (const c of picks) {
    const w = perfect.has(c.name) ? tuning.direction.perfectMultiplier : 1;
    for (const f of ownTribes(c)) {
      const t = tally.get(f) || { n: 0, w: 0, starred: false };
      t.n++; t.w += w; t.starred ||= w > 1;
      tally.set(f, t);
    }
  }
  for (const [f, t] of tally) {
    const cmdr = commanders.some((c) => ownTribes(c).includes(f) || caresAbout(c, f));
    const common = T.common.includes(f.slice(4));
    const need = Math.max(2, T.minPicks - (cmdr ? 1 : 0));
    const share = common ? T.commonShare : T.minShare;
    if (t.n < need || t.n / picks.length < share) continue;
    out.set(f, { weight: t.w * T.weight * (cmdr ? 1.5 : 1), starred: t.starred, picks: t.n });
  }
  return out;
}

/** One theme chip on the deck vision screen: near-duplicate mechanics merged under one label. */
export interface ThemeOption { key: string; label: string; features: string[]; weight: number; starred: boolean; goal?: boolean /* the goal asks for it */ }

/**
 * The theme chips offered after the signpost rounds: goal mechanics plus the
 * ones inferred from your picks, merged by chipKey and strongest first.
 * Goal mechanics count by how early the goal names them; picks by how many share it.
 */
export function themeOptions(goalFeats: string[], picks: Card[], commanders: Card[], perfect: Set<string> = new Set()): ThemeOption[] {
  const D = tuning.direction;
  const groups = new Map<string, ThemeOption & { goalW: number }>();
  const get = (k: string) => {
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { key: k, label: '', features: [], weight: 0, goalW: 0, starred: false }));
    return g;
  };
  const addF = (g: ThemeOption, f: string) => {
    if (!g.features.includes(f)) g.features.push(f);
    const l = chipLabel(f);
    if (!g.label || l.length < g.label.length) g.label = l; // "Blink" over "Flicker Creature"
  };
  goalFeats.filter(isChipFeature).forEach((f, i) => { const g = get(chipKey(f)); addF(g, f); g.goalW = Math.max(g.goalW, D.goalThemeWeight / (1 + i * 0.5)); g.goal = true; });
  for (const v of visionFeatures(picks, commanders, perfect).groups) {
    const g = get(v.key);
    v.features.forEach((f) => addF(g, f));
    g.weight += v.weight;
    g.starred ||= v.starred;
  }
  return [...groups.values()]
    .map(({ goalW, ...g }) => ({ ...g, weight: g.weight + goalW }))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || b.weight - a.weight)
    .slice(0, D.themeOptions);
}

/**
 * The vision Start Swiping saves: the goal's reading and the themes left on. A part you only want "a little" of steers
 * through the goal alone (its gentler pull) unless one of your picks has it or you turned its chip on yourself.
 */
export function startVision(gv: Pick<DeckVision, 'goal' | 'goalFeatures' | 'goalAvoid' | 'goalLight'>, opts: ThemeOption[], isOn: (o: ThemeOption) => boolean, picks: Card[], extra: { goalOff?: string[]; perfect?: string[]; asked?: (o: ThemeOption) => boolean } = {}): DeckVision {
  const on = opts.filter(isOn), light = new Set(gv.goalLight), counts = chipPickCounts(opts, picks);
  const off = new Set([...opts.filter((o) => !isOn(o)).flatMap((o) => o.features), ...(extra.goalOff || [])]);
  const full = (o: ThemeOption) => !!counts.get(o.key) || !!extra.asked?.(o);
  return {
    picks: picks.map((p) => p.name), perfect: extra.perfect || [], starred: on.filter((o) => o.starred).flatMap((o) => o.features), ...gv,
    features: on.flatMap((o) => (full(o) ? o.features : o.features.filter((f) => !light.has(f)))),
    goalFeatures: (gv.goalFeatures || []).filter((f) => !off.has(f)), offThemes: off.size ? [...off] : undefined,
  };
}

/** A saved vision's theme chips, on and off, merged the same way as on the vision screen. */
export function visionThemeGroups(v: DeckVision): { key: string; label: string; features: string[]; on: boolean; starred: boolean }[] {
  const star = new Set(v.starred || []);
  const groups = new Map<string, { key: string; label: string; features: string[]; on: boolean; starred: boolean }>();
  const add = (f: string, on: boolean) => {
    const k = chipKey(f);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { key: k, label: chipLabel(f), features: [], on: false, starred: false }));
    if (!g.features.includes(f)) g.features.push(f);
    if (chipLabel(f).length < g.label.length) g.label = chipLabel(f);
    g.on ||= on;
    g.starred ||= on && star.has(f);
  };
  // Goal mechanics show as chips too (a theme you added with "Add to Goal" can be turned off here).
  [...v.features, ...(v.goalFeatures || [])].filter(isVisionTheme).forEach((f) => add(f, true));
  (v.offThemes || []).filter(isVisionTheme).forEach((f) => add(f, false));
  return [...groups.values()];
}

/** Turn a saved theme chip on or off. Off themes stop steering (goal included) but stay offered, greyed out. */
export function setThemeOn(v: DeckVision, features: string[], on: boolean): DeckVision {
  const fs = new Set(features);
  const drop = (xs?: string[]) => (xs || []).filter((f) => !fs.has(f));
  return on
    ? { ...v, features: [...new Set([...v.features, ...features])], offThemes: drop(v.offThemes) }
    : { ...v, features: drop(v.features), starred: drop(v.starred), goalFeatures: v.goalFeatures && drop(v.goalFeatures), offThemes: [...new Set([...(v.offThemes || []), ...features])] };
}

/**
 * Which theme chips start on: everything the goal asks for (it was lit in the goal box, so it stays lit), then of the
 * themes read off your picks the strongest two, a third only if it's nearly as strong as the top one, plus anything you starred. Fewer is better: the rest
 * are a tap away and an unselected theme never hides cards.
 */
export function defaultThemesOn(opts: ThemeOption[]): Set<string> {
  const D = tuning.direction;
  const top = opts[0]?.weight || 0;
  return new Set(opts.filter((o, i) => o.goal || o.starred || i < D.themesOn || (i < D.themesOnMax && o.weight >= top * D.extraThemeAt)).map((o) => o.key));
}

/**
 * The 2-3 themes a signpost card stands for, as shown under it: its most
 * defining themes from the taxonomy, then a tribe its text cares about.
 * Roles every deck runs (draw, ramp, removal) are never themes.
 */
export function cardThemes(c: Card, pool?: Card[], n = 3): string[] {
  const out = (pool ? inPoolThemes(c, pool, n) : definingThemes(c, n)).map((k) => 'theme:' + k);
  for (const f of tribesOf(c)) if (out.length < n && out.length < 2) out.push(f);
  if (out.length) return out;
  // Nothing clears the bar: never leave a signpost unlabeled. Its creature type if the pool has a
  // real tribe of it (Mistcutter Hydra in a Hydra pool), then the theme it leans toward most.
  if (pool) {
    const counts = tribeCounts(pool);
    const tribe = ownTribes(c).filter((f) => !tuning.direction.tribe.common.includes(f.slice(4)) && (counts.get(f) || 0) >= tuning.direction.minClusterSize)
      .sort((a, b) => (counts.get(a) || 0) - (counts.get(b) || 0))[0];
    if (tribe) out.push(tribe);
  }
  const weak = weakThemeScores(c)[0];
  if (weak && out.length < 2) out.push('theme:' + weak.key);
  return out;
}

/**
 * A card's themes ordered for this commander's pool: a theme lots of the pool
 * shares (+1/+1 Counters in a Hydra pool) beats a side note (Goldvein Hydra's
 * Treasure), so the label says why the card is here.
 */
function inPoolThemes(c: Card, pool: Card[], n: number): string[] {
  const share = poolThemeShare(pool);
  const B = tuning.direction.labelPoolBonus;
  const s = themeScores(c).map((t) => ({ key: t.key, v: t.score + B * Math.min(1, (share.get(t.key) || 0) / tuning.direction.labelPoolShare) }));
  s.sort((a, b) => b.v - a.v);
  const top = s[0]?.v || 0;
  return s.filter((t, i) => i < 2 || t.v >= top * themeTuning.thirdAt).slice(0, n).map((t) => t.key);
}
const shareCache = new WeakMap<Card[], Map<string, number>>();
function poolThemeShare(pool: Card[]) {
  let m = shareCache.get(pool);
  if (!m) {
    m = new Map();
    const spells = pool.filter((c) => !c.isLand);
    for (const c of spells) for (const k of themesOf(c)) m.set(k, (m.get(k) || 0) + 1);
    for (const [k, v] of m) m.set(k, v / Math.max(1, spells.length));
    shareCache.set(pool, m);
  }
  return m;
}

const tribeCache = new WeakMap<Card[], Map<string, number>>();
function tribeCounts(pool: Card[]) {
  let m = tribeCache.get(pool);
  if (!m) {
    m = new Map();
    for (const c of pool) for (const f of ownTribes(c)) m.set(f, (m.get(f) || 0) + 1);
    tribeCache.set(pool, m);
  }
  return m;
}

/** Creature types the card's text cares about (an Elf lord, not an Elf; Dragonlord's Servant cares about Dragons without being one). */
const tribesOf = (c: Card) => {
  const own = featuresOf(c).filter((f) => f.startsWith('sub:') && caresAbout(c, f));
  return [...new Set([...own, ...namedTribes(c)])];
};
const TRIBE_RE = new RegExp('\\b(' + TRIBE_TYPES.join('|') + ')(?:s|es)?\\b', 'gi');
const ELVES: Record<string, string> = { elves: 'elf', dwarves: 'dwarf', wolves: 'wolf', fungi: 'fungus' };
const namedCache = new WeakMap<Card, string[]>();
/** Tribes named in the text as something to care about: not the card's own name, not a token it makes. */
function namedTribes(c: Card): string[] {
  let hit = namedCache.get(c);
  if (hit) return hit;
  const first = c.name.split(' // ')[0];
  const t = c.oracle.split(first).join('').replace(/\([^)]*\)/g, '').replace(/\bcreate[^.]*?tokens?\b/gi, '').replace(/\bnon-?\w+/gi, '');
  const out = new Set<string>();
  for (const m of t.matchAll(TRIBE_RE)) out.add('sub:' + m[1].toLowerCase());
  for (const m of t.matchAll(/\b(elves|dwarves|wolves|fungi)\b/gi)) out.add('sub:' + ELVES[m[1].toLowerCase()]);
  hit = [...out];
  namedCache.set(c, hit);
  return hit;
}
/**
 * Can this feature live in a deck vision (a theme chip)? A taxonomy theme, or a tag or keyword that maps to
 * one, or a creature type. Never a job every deck has (Mana Rock, Cast Trigger, Card Draw) or a broad label.
 */
export const isVisionTheme = (f: string) => isChipFeature(f) && !f.startsWith('role:') && !isBroad(f);
/** Drops anything from a saved vision that isn't a real theme (older builds starred raw Scryfall tags like Mana Rock). */
/** Themes split apart (2026-11-30): Sacrifice's death triggers became Aristocrats, Politics' Monarch became its own. */
const SPLITS: Record<string, string[]> = { 'theme:sacrifice': ['theme:aristocrats'], 'theme:politics': ['theme:monarch'] };
export function cleanVision(v: DeckVision): DeckVision {
  const keep = (xs?: string[]) => xs && xs.filter(isVisionTheme);
  const offThemes = keep(v.offThemes);
  const off = new Set(offThemes || []);
  // Themes that were split in two: a deck that had the old one keeps both halves (unless you turned one off).
  const split = (xs?: string[]) => xs && [...new Set(xs.flatMap((f) => [f, ...(SPLITS[f] || []).filter((x) => !off.has(x))]))];
  const features = split(keep(v.features))!;
  const goalFeatures = split(v.goalFeatures);
  const starred = split(keep(v.starred));
  const same = (a?: string[], b?: string[]) => a?.length === b?.length;
  if (same(features, v.features) && same(starred, v.starred) && same(offThemes, v.offThemes) && same(goalFeatures, v.goalFeatures)) return v;
  return { ...v, features, starred, offThemes, goalFeatures };
}
/** A feature that can be a theme chip: a taxonomy theme (or a tag/keyword that maps to one) or a creature type. */
export const isChipFeature = (f: string) => f.startsWith('sub:') || f.startsWith('text:') || f.startsWith('body:') || !!themeOfFeature(f);

const EVERGREEN = new Set(['kw:flying', 'kw:haste', 'kw:vigilance', 'kw:trample', 'kw:reach', 'kw:defender', 'kw:deathtouch', 'kw:lifelink', 'kw:menace', 'kw:first strike', 'kw:double strike', 'kw:hexproof', 'kw:indestructible', 'kw:flash', 'kw:ward', 'kw:enchant', 'kw:equip', 'theme:etb', 'theme:draw', 'theme:transform']);
/** Mechanics that can stand for a deck direction (otags, themes, cared-about tribes, non-evergreen keywords). */
const KW_THEMES = new Set(tuning.direction.keywordThemes.map((k) => 'kw:' + k));
/** A keyword is a theme only if it's a known deck direction (Proliferate yes, Compleated no). */
const themeWorthy = (f: string) => !f.startsWith('kw:') || KW_THEMES.has(f);
const directionFeatures = (c: Card) => steerFeatures(c).filter((f) => !EVERGREEN.has(f) && themeWorthy(f));
/** Themes a card reads as (taxonomy themes plus tribes its text cares about): chips, Stats themes. */
export const themeFeaturesOf = (c: Card, keepBroad = false) => [...themesOf(c).filter((k) => keepBroad || !isBroadTheme(k)).map((k) => 'theme:' + k), ...tribesOf(c)];
const isBroad = (f: string) => f.startsWith('theme:') && isBroadTheme(f.slice(6));

/**
 * Each card's "direction": its most specific mechanic that at least
 * tuning.direction.minClusterSize cards in the pool share (so it's a real
 * direction, not a one-off). Rarer beats more common.
 */
function clusterer(pool: Card[]) {
  const df = new Map<string, number>();
  for (const c of pool) for (const f of new Set(directionFeatures(c))) df.set(f, (df.get(f) || 0) + 1);
  const min = tuning.direction.minClusterSize;
  return (c: Card): string | undefined => {
    let best: string | undefined, bn = Infinity;
    for (const f of directionFeatures(c)) {
      const n = df.get(f) || 0;
      if (n >= min && (n < bn || (n === bn && f.startsWith('otag:')))) { bn = n; best = f; }
    }
    return best;
  };
}

/** One signpost round: the options shown and the ones you picked (none = "None of these"). */
export interface DirectionRound { shown: Card[]; picks: Card[] }

/**
 * Mechanics you've said "not this" to: every card in a skipped round, and
 * (more lightly) the cards you passed over when you did pick. Anything that
 * also shows up in a pick is forgiven.
 */
export function rejectedFeatures(log: DirectionRound[]): Map<string, number> {
  const D = tuning.direction;
  const out = new Map<string, number>();
  const liked = new Set(log.flatMap((r) => r.picks.flatMap((p) => [...mech(p)])));
  for (const r of log) {
    const w = r.picks.length ? D.passedWeight : D.skipWeight;
    for (const c of r.shown) {
      if (r.picks.some((p) => p.name === c.name)) continue;
      for (const f of mech(c)) if (!liked.has(f)) out.set(f, (out.get(f) || 0) + w);
    }
  }
  return out;
}

/**
 * The next round's options. Round 1: diverse directions. Later: cards that
 * build on the picks, plus contrast card(s) that go somewhere new.
 */
export function nextRound(pool: Card[], cands: Map<string, Candidate>, picks: Card[], shown: Set<string>, deck: Deck, perfect: Set<string> = new Set(), rng: () => number = Math.random, seed: string[] = [], rejected: Map<string, number> = new Map()): Card[] {
  const D = tuning.direction;
  const eligible = pool
    .filter((c) => !c.isLand && !shown.has(c.name) && !deck.commanders.includes(c.name) && !breaksConcept(c, deck.concept) && !bracketHides(c, deck) && !ruleHides(c, deck))
    .map((c) => {
      const f = new Set([...mech(c), ...goalFeaturesOn(c, seed).filter((x) => x.startsWith('body:') || x.startsWith('text:'))]);
      const goalHits = seed.filter((x) => f.has(x)).length;
      let rej = 0;
      for (const x of f) rej += rejected.get(x) || 0;
      const penalty = f.size ? (D.rejectPenalty * rej) / f.size : 0;
      // Bracket 1: cards that fit the concept lead, and power cards sit back.
      const concept = conceptFit(c, deck.concept).value * tuning.concept.roundBoost;
      const power = deck.bracket <= 2 ? Math.min(0, bracketPower(c, deck).value) * 0.5 : 0;
      return { c, base: directionScore(c, cands.get(c.name), goalHits > 0) + rng() * D.roundNoise + goalHits * tuning.goal.roundBoost - penalty + concept + power + ruleLean(c, deck) * tuning.rules.roundLean, f };
    })
    .filter((x) => x.f.size > 0)
    .sort((a, b) => b.base - a.base)
    .slice(0, D.poolSize);
  if (!eligible.length) return [];
  const out: typeof eligible = [];
  const diversePick = (from: typeof eligible, n: number, lambda = D.diversity) => {
    for (let k = 0; k < n && from.length; k++) {
      let best = -Infinity, bi = 0;
      from.forEach((x, i) => {
        if (out.includes(x)) return;
        const maxSim = Math.max(0, ...out.map((o) => similarity(o.f, x.f)));
        const v = x.base - lambda * maxSim;
        if (v > best) { best = v; bi = i; }
      });
      if (best > -Infinity) out.push(from[bi]);
    }
  };
  // Directions you've already been shown (or said no to) don't come back as round-1-style options.
  const cluster = clusterer(eligible.map((x) => x.c));
  const seen = new Set([...shown].map((n) => pool.find((c) => c.name === n)).filter((c): c is Card => !!c).map(cluster).filter(Boolean));
  /** n cards from n different, not-yet-shown directions: the best card of each, weighted to the strongest directions. */
  const spread = (n: number) => {
    const champs = new Map<string, (typeof eligible)[number]>();
    for (const x of eligible) {
      if (out.includes(x)) continue;
      const k = cluster(x.c);
      if (!k || seen.has(k) || out.some((o) => cluster(o.c) === k)) continue;
      if (!champs.has(k)) champs.set(k, x); // eligible is sorted best first
    }
    const ranked = [...champs.values()];
    diversePick(ranked, n, D.diversity);
  };
  const round = Math.floor(shown.size / D.cardsPerRound); // 0-based
  // Your goal leads: every round shows a card for a goal step it hasn't shown yet (round 1: up to two), so a multi-step plan is fully seeded.
  if (seed.length) {
    const shownCards = [...shown].map((n) => pool.find((c) => c.name === n)).filter((c): c is Card => !!c);
    const covered = new Set(shownCards.flatMap((c) => [...mech(c)]));
    const want = round === 0 ? D.cardsPerRound - 1 : 1;
    for (const g of seed) {
      if (out.length >= want) break;
      if (covered.has(g)) continue;
      const x = eligible.find((e) => e.f.has(g) && !out.includes(e) && !out.some((o) => o.f.has(g) || cluster(o.c) === cluster(e.c)));
      if (x) { out.push(x); x.f.forEach((f) => covered.add(f)); }
    }
    out.forEach((o) => { const k = cluster(o.c); if (k) seen.add(k); });
  }
  if (!picks.length || round < D.openRounds) {
    spread(D.cardsPerRound - out.length);
    if (out.length < D.cardsPerRound) diversePick(eligible, D.cardsPerRound - out.length);
  } else {
    const picked = new Set(picks.flatMap((p) => [...mech(p)]));
    const star = new Set(picks.filter((p) => perfect.has(p.name)).flatMap((p) => [...mech(p)]));
    const withFit = eligible.map((x) => ({
      ...x,
      fit: similarity(x.f, picked) + [...x.f].filter((f) => picked.has(f)).length * 0.15
        + [...x.f].filter((f) => star.has(f)).length * 0.15 * (D.perfectMultiplier - 1),
    }));
    const building = [...withFit].sort((a, b) => b.fit * 2 + b.base - (a.fit * 2 + a.base));
    const nBuild = Math.max(0, D.cardsPerRound - D.contrastPerRound - out.length);
    // build-on options: strong fit, but different from each other
    diversePick(building.slice(0, 40).map((x) => ({ ...x, base: x.base + x.fit * 2 })), nBuild, D.buildDiversity);
    // contrast: a direction you haven't been shown yet
    const before = out.length;
    spread(D.cardsPerRound - out.length);
    if (out.length === before) {
      const contrast = withFit.filter((x) => x.fit < 0.1 && !out.some((o) => o.c === x.c)).sort((a, b) => b.base - a.base);
      out.push(...contrast.slice(0, D.cardsPerRound - out.length));
    }
    if (out.length < D.cardsPerRound) diversePick(eligible, D.cardsPerRound - out.length);
  }
  return out.map((x) => x.c);
}

/**
 * Which vision picks go into the deck. Every starred pick is added unless the user
 * unticked it (addOff); anything the user ticked themselves (addPicks) stays ticked
 * even when unstarred. Works the same wherever the star was set (signpost rounds or
 * the vision review), so the checkbox always shows the real state.
 */
export function visionAdds(picks: string[], perfect: Iterable<string>, addPicks: Iterable<string>, addOff: Iterable<string> = []): Set<string> {
  const stars = new Set(perfect), ticked = new Set(addPicks), off = new Set(addOff);
  return new Set(picks.filter((n) => ticked.has(n) || (stars.has(n) && !off.has(n))));
}

/** What a Deck Vision pick does: steers only, steers and goes in the deck, or goes in the deck as just the card (its themes don't count). */
export type PickMode = 'steer' | 'both' | 'add';
export function pickMode(name: string, adds: Set<string>, deckOnly: Set<string>): PickMode {
  return deckOnly.has(name) ? 'add' : adds.has(name) ? 'both' : 'steer';
}

/** How many of your steering picks carry each theme chip (goal-only chips get 0). */
export function chipPickCounts(options: { key: string; features: string[] }[], picks: Card[]): Map<string, number> {
  const out = new Map<string, number>();
  const keysOf = picks.map((c) => new Set([...themeFeaturesOf(c, true), ...ownTribes(c)].map(chipKey)));
  for (const o of options) {
    const ks = new Set([o.key, ...o.features.map(chipKey)]);
    out.set(o.key, keysOf.filter((s) => [...ks].some((k) => s.has(k))).length);
  }
  return out;
}

/** Nothing in it yet: still being set up. */
const untouched = (d: Deck) => !d.cards.length && !d.swipeCount;

/** The only deck someone has, still being set up. Its direction stops after the first round with a pick (Matt 2026-12-25). */
export const isFirstDeck = (deck: Deck, decks: Deck[]) => untouched(deck) && decks.every((d) => d.id === deck.id);

/**
 * A fresh Challenge deck skips the goal question: the wheel picked the theme (Matt 2026-12-25). Tribal still asks,
 * because the goal step is where you say which creature type, and so does bracket 1, which asks for a concept.
 */
export const challengeSkipsGoal = (deck: Deck) =>
  !!deck.challenge && !!deck.vision?.goal && !wantsTribe(deck.vision.goal) && deck.bracket !== 1 && untouched(deck) && !deck.directionDraft;
