import { branchNo } from './lean';
import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import { steeringFeatures } from './roles';
import { isThemeKey, isBroadTheme, backsFeature } from './themes';
import { contrast, contrastScore, type Contrast } from './contrast';
import { ownCreatureTypes } from './tribes';

/**
 * Steering: your last few swipes push the feed right away.
 * Each recent accept pulls toward its mechanics (Scryfall otags first, then
 * text themes and keywords), each skip pushes away from its mechanics, and
 * newer swipes count more. Mechanics that half the pool shares (e.g. "cares
 * about artifacts" text) count for less than rare, specific ones (donate).
 */

/** Mechanic features a card is "about" for steering: otags, themes, keywords, cared-about tribes. */
export function steerFeatures(card: Card): string[] {
  return steeringFeatures(card).filter((f) => !f.startsWith('role:') && !f.startsWith('type:') && f !== 'theme:transform' && backsFeature(card, f)); // card layout (DFC) isn't a deck direction
}

const dfCache = new WeakMap<Card[], { n: number; df: Map<string, number>; otagKey: number }>();
let otagVersion = 0;
/** Call when cards learn new otags so pool statistics are rebuilt. */
export function bumpOtagVersion() { otagVersion++; }

function poolStats(cards: Card[]) {
  const hit = dfCache.get(cards);
  if (hit && hit.otagKey === otagVersion) return hit;
  const df = new Map<string, number>();
  // Creature types count for every card that is one, so a type steers by how rare it really is in the pool.
  for (const c of cards) for (const f of new Set([...steerFeatures(c), ...ownCreatureTypes(c)])) df.set(f, (df.get(f) || 0) + 1);
  const out = { n: cards.length, df, otagKey: otagVersion };
  dfCache.set(cards, out);
  return out;
}

/**
 * How specific each mechanic is in this pool (floor..1): on rareShare of the pool or less = 1, fading on a log scale
 * as it gets common, down to `floor`. Used so a rare goal mechanic (Donate) leads over a common one (Tokens).
 */
export function featureRarity(pool: Card[], rareShare: number, floor: number): (f: string) => number {
  const { n, df } = poolStats(pool);
  return (f: string) => {
    const share = Math.max(1, df.get(f) || 0) / Math.max(1, n);
    return Math.max(floor, Math.min(1, Math.log(1 / share) / Math.log(1 / rareShare)));
  };
}

export interface Momentum {
  /** Net pull per mechanic, newest swipes weighted most (positive = toward). */
  pull: Map<string, number>;
  /** Recent picks (Adds, never Maybes) with their weight and mechanics, for "because you added X" and "You keep picking X". */
  accepts: { name: string; w: number; feats: Set<string> }[];
  idf: (f: string) => number;
  /** Which of your picks' shared traits you want, learned from skips that had some of them but not all (engine/contrast.ts). */
  contrast?: Contrast;
  /** Creature types that steer even on cards whose text doesn't name them: your goal's, or ones your picks keep sharing. */
  tribes?: Set<string>;
}

/**
 * Creature types your picks keep sharing (or your goal names): picks that are Advisors pull more Advisors, even when
 * no card's text says "Advisor". Types that are everywhere (Human) need more of your picks.
 */
function steerTribes(deck: Deck, picks: Card[]): Set<string> {
  const T = tuning.steering.tribe;
  const out = new Set((deck.vision?.goalFeatures || []).filter((f) => f.startsWith('sub:')));
  const n = new Map<string, number>();
  for (const c of picks) for (const f of ownCreatureTypes(c)) n.set(f, (n.get(f) || 0) + 1);
  for (const [f, k] of n) {
    const share = tuning.direction.tribe.common.includes(f.slice(4)) ? T.commonShare : T.minShare;
    if (k >= T.minPicks && k / Math.max(1, picks.length) >= share) out.add(f);
  }
  for (const f of deck.vision?.offThemes || []) out.delete(f);
  return out;
}

/** A card's steering mechanics plus its creature types that are steering this deck. */
const withTribes = (card: Card, feats: string[], tribes?: Set<string>) =>
  tribes?.size ? [...new Set([...feats, ...ownCreatureTypes(card).filter((f) => tribes.has(f))])] : feats;

export function momentum(deck: Deck, pool: Card[]): Momentum | undefined {
  const S = tuning.steering;
  const { n, df } = poolStats(pool);
  // Rare, specific mechanics steer hardest: full strength at rareShare of the pool, fading (log scale) as they get common.
  const idf = (f: string) => {
    const share = Math.max(1, df.get(f) || 0) / Math.max(1, n);
    return Math.max(S.commonFloor, Math.min(1, Math.log(1 / share) / Math.log(1 / S.rareShare)));
  };
  const pull = new Map<string, number>();
  const accepts: Momentum['accepts'] = [];
  // First pass: the recent picks, to learn which creature types you keep choosing.
  const picked: Card[] = [];
  for (let i = deck.history.length - 1, age = 0; i >= 0 && age < S.window; i--) {
    const a = deck.history[i];
    if (branchNo(a) || (a.kind !== 'swipe' && a.kind !== 'add' && a.kind !== 'superLike') || (a.kind === 'add' && a.quiet)) continue;
    age++;
    const c = a.kind !== 'swipe' || a.dir === 'right' ? cached(a.name) : undefined;
    if (c) picked.push(c);
  }
  const tribes = steerTribes(deck, picked);
  let age = 0;
  for (let i = deck.history.length - 1; i >= 0 && age < S.window; i--) {
    const a = deck.history[i];
    if (branchNo(a)) continue;
    let sign = 0;
    if (a.kind === 'swipe') sign = (a.dir === 'right' ? (a.strong ? S.strongYes : S.accept) : a.dir === 'up' ? S.maybe : a.strong ? S.strongNo : S.skip) * (a.learnScale ?? 1); // a no blamed on quality barely steers
    else if (a.kind === 'add') { if (a.quiet) continue; sign = S.add; }
    else if (a.kind === 'superLike') sign = S.superLike;
    else continue;
    const name = a.kind === 'swipe' || a.kind === 'add' || a.kind === 'superLike' ? a.name : '';
    const card = cached(name);
    if (!card) { age++; continue; }
    const w = sign * Math.pow(0.5, age / S.halfLife);
    const feats = new Set(withTribes(card, steerFeatures(card), tribes));
    for (const f of feats) pull.set(f, (pull.get(f) || 0) + w);
    // Only real picks count as accepts ("You keep picking X", "Because you added X"). A Maybe still nudges the feed
    // through its pull, but it isn't a pick: three Maybes must never make a theme look like one you keep choosing.
    const maybe = a.kind === 'swipe' && a.dir === 'up';
    if (sign > 0 && !maybe) accepts.push({ name: card.name, w, feats });
    age++;
  }
  if (!pull.size) return undefined;
  // Picks share a trait the skips had too (an {X} cost on Hydras and on the skipped non-Hydras): that trait's pull fades.
  const c = contrast(deck);
  if (c) for (const [f, d] of c.decoy) { const p = pull.get(f); if (p && p > 0) pull.set(f, p * (1 - S.contrast.damp * d)); }
  return { pull, accepts, idf, ...(c ? { contrast: c } : {}), ...(tribes.size ? { tribes } : {}) };
}

/** Steering value for a card (-1..1) and the recent accept that pulled it most. */
export function steerScore(card: Card, m: Momentum): { value: number; because?: string; via?: string; wanted?: string } {
  const S = tuning.steering;
  const feats = withTribes(card, steerFeatures(card), m.tribes);
  const ct = m.contrast ? contrastScore(card, m.contrast) : { value: 0 };
  if (!feats.length && !ct.value) return { value: 0 };
  let s = 0;
  for (const f of feats) {
    const p = m.pull.get(f);
    if (p) s += p * m.idf(f);
  }
  const value = Math.tanh(s / S.scale + ct.value);
  if (ct.trait && ct.value > 0 && value > 0) return { value, wanted: ct.trait };
  let because: string | undefined, via: string | undefined, best = 0;
  for (const a of m.accepts) {
    let c = 0, top = 0, topF = '';
    for (const f of feats) if (a.feats.has(f)) { const v = a.w * m.idf(f); c += v; if (v > top || (v === top && f.startsWith('otag:'))) { top = v; topF = f; } }
    if (c > best) { best = c; because = a.name; via = topF; }
  }
  return best >= S.reasonMin && value > 0 ? { value, because, via } : { value };
}

/**
 * Can a mechanic be a side theme ("You keep picking X")? Only themes from the
 * curated taxonomy: never a role every deck runs (draw, ramp, removal) or a
 * raw Scryfall tag.
 */
export function isSideTheme(f: string, m?: Momentum | null): boolean {
  if (f.startsWith('sub:')) return !!m?.tribes?.has(f); // a creature type you keep picking ("You keep picking Advisors")
  return f.startsWith('theme:') && isThemeKey(f.slice(6)) && !isBroadTheme(f.slice(6));
}

/**
 * The strongest theme you're picking that isn't part of your deck goal or vision:
 * the mechanic shared by the most recent accepts (Scryfall otags and text themes only).
 */
export function sideTheme(deck: Deck, m: Momentum | undefined | null, minAccepts: number, includeDismissed = false): { feature: string; count: number } | undefined {
  if (!m) return undefined;
  const S = tuning.steering;
  const own = new Set([...(deck.vision?.goalFeatures || []), ...(deck.vision?.features || []), ...(includeDismissed ? [] : deck.dismissedThemes || [])]);
  const count = new Map<string, number>();
  for (const a of m.accepts) for (const f of a.feats) {
    if (own.has(f) || !isSideTheme(f, m) || m.idf(f) < S.sideMinIdf) continue;
    count.set(f, (count.get(f) || 0) + 1);
  }
  let best: { feature: string; count: number } | undefined, bestV = 0;
  for (const [f, n] of count) {
    if (n < minAccepts) continue;
    const v = (m.pull.get(f) || 0) * m.idf(f);
    if (v > bestV) { bestV = v; best = { feature: f, count: n }; }
  }
  return best;
}

/** Main-deck cards that have a mechanic. */
export function themeCount(deck: Deck, f: string): number {
  let n = 0;
  for (const dc of deck.cards) { if (dc.board !== 'main') continue; const c = cached(dc.name); if (c && steeringFeatures(c).includes(f)) n += dc.qty; }
  return n;
}

/**
 * May the "You keep picking X" line show? First time: yes (the caller already needs suggestAt recent picks).
 * Declined once (✕ or timed out): only after suggestAgainAfter more cards in that theme. Declined twice: never for this deck.
 */
export function promptAllowed(deck: Deck, f: string): boolean {
  const r = deck.themePrompts?.[f];
  if (!r) return true;
  if (r.n >= 2) return false;
  return themeCount(deck, f) >= r.at + tuning.steering.suggestAgainAfter;
}

/** Record a declined prompt (✕ or timeout). */
export function declinePrompt(deck: Deck, f: string): Deck['themePrompts'] {
  const r = deck.themePrompts?.[f];
  return { ...(deck.themePrompts || {}), [f]: { n: (r?.n || 0) + 1, at: themeCount(deck, f) } };
}
