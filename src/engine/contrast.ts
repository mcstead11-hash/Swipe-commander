import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import { steerFeatures } from './steer';

/**
 * Trait contrast: learn WHICH part of your picks you want.
 *
 * A pick has several traits at once (a Hydra is a creature type, an {X} cost and a +1/+1 counters card).
 * Steering on its own pulls toward all of them, so the feed offers other {X} cards. When you then skip
 * cards that share one of your picks' common traits (the {X} cost) but miss another one (Hydra), that's
 * evidence the missing trait is what you're after and the shared one isn't enough on its own.
 * The missing trait becomes "wanted" (cards with it are pulled up) and the shared one a "decoy" (cards that
 * only have the decoy are pushed down, and its pull from your picks fades). Nothing is hidden: it only steers.
 * Picking a card without the wanted trait weakens it again on its own (it stops being common to your picks).
 * Config: tuning.steering.contrast.
 */

/** Traits a card can be wanted for: its steering mechanics plus its own creature types and an {X} cost. */
export function traitsOf(card: Card): string[] {
  const out = new Set(steerFeatures(card));
  const faces = card.typeLine.split(' // ');
  for (const face of faces) {
    const [types, subs] = face.split(/\s+—\s+|\s+-\s+/);
    if (!/\bCreature\b/.test(types || '')) continue;
    for (const t of (subs || '').split(' ')) if (t) out.add('sub:' + t.toLowerCase());
  }
  if (/\{X\}/.test(card.manaCost || '')) out.add('cost:x');
  return [...out];
}

export interface Contrast {
  /** Traits your picks share that the cards you skipped were missing (0-1). */
  want: Map<string, number>;
  /** Traits your picks share that the skipped cards had anyway: not enough on their own (0-1). */
  decoy: Map<string, number>;
}

interface Swiped { traits: Set<string>; w: number }

function recent(deck: Deck): { picks: Swiped[]; skips: Swiped[] } {
  const S = tuning.steering;
  const picks: Swiped[] = [], skips: Swiped[] = [];
  let age = 0;
  for (let i = deck.history.length - 1; i >= 0 && age < S.window; i--) {
    const a = deck.history[i];
    let kind: 'pick' | 'skip' | undefined, mult = 1;
    if (a.kind === 'swipe') { if (a.dir === 'right') kind = 'pick'; else if (a.dir === 'left') { kind = 'skip'; if (a.strong) mult = 2; } }
    else if (a.kind === 'add' || a.kind === 'superLike') kind = 'pick';
    else continue;
    const card = kind ? cached(a.name) : undefined;
    if (card && kind) (kind === 'pick' ? picks : skips).push({ traits: new Set(traitsOf(card)), w: mult * Math.pow(0.5, age / S.halfLife) });
    age++;
  }
  return { picks, skips };
}

/** Traits most of your recent picks share. */
function coreOf(picks: Swiped[]): Set<string> {
  const C = tuning.steering.contrast;
  const core = new Set<string>();
  if (picks.length < C.minPicks) return core;
  const total = picks.reduce((s, p) => s + p.w, 0);
  const w = new Map<string, number>(), n = new Map<string, number>();
  for (const p of picks) for (const t of p.traits) { w.set(t, (w.get(t) || 0) + p.w); n.set(t, (n.get(t) || 0) + 1); }
  for (const [t, v] of w) if (v / total >= C.coreShare && (n.get(t) || 0) >= C.minPicks) core.add(t);
  return core;
}

/** Shares some of your picks' common traits but misses others. */
function split(core: Set<string>, traits: Set<string>): { shared: string[]; missing: string[] } {
  const shared: string[] = [], missing: string[] = [];
  for (const t of core) (traits.has(t) ? shared : missing).push(t);
  return { shared, missing };
}

const memo = new WeakMap<Deck['history'], Contrast | null>();

export function contrast(deck: Deck): Contrast | undefined {
  const C = tuning.steering.contrast;
  if (!C.on) return undefined;
  const hit = memo.get(deck.history);
  if (hit !== undefined) return hit ?? undefined;
  const { picks, skips } = recent(deck);
  const core = coreOf(picks);
  const want = new Map<string, number>(), decoy = new Map<string, number>();
  if (core.size >= 2) {
    for (const s of skips) {
      const { shared, missing } = split(core, s.traits);
      if (!shared.length || !missing.length) continue;
      for (const t of missing) want.set(t, (want.get(t) || 0) + s.w);
      for (const t of shared) decoy.set(t, (decoy.get(t) || 0) + s.w);
    }
  }
  const out: Contrast = { want: new Map(), decoy: new Map() };
  for (const t of new Set([...want.keys(), ...decoy.keys()])) {
    const v = ((want.get(t) || 0) - (decoy.get(t) || 0)) / C.fullAt;
    if (v > 0) out.want.set(t, Math.min(1, v));
    else if (v < 0) out.decoy.set(t, Math.min(1, -v));
  }
  const res = out.want.size ? out : undefined; // a decoy only means something next to a trait you do want
  memo.set(deck.history, res ?? null);
  return res;
}

/**
 * Contrast score for a card (-1..1): having a wanted trait pulls it up; having only decoy traits
 * (and none of the wanted ones) pushes it down. `trait` is the strongest wanted trait it has.
 */
export function contrastScore(card: Card, c: Contrast): { value: number; trait?: string } {
  const C = tuning.steering.contrast;
  const traits = traitsOf(card);
  let has = 0, trait: string | undefined, dec = 0;
  for (const t of traits) {
    const v = c.want.get(t);
    if (v && v > has) { has = v; trait = t; }
    dec = Math.max(dec, c.decoy.get(t) || 0);
  }
  if (has) return { value: C.pull * has, trait };
  if (dec) return { value: -C.push * dec * Math.max(...c.want.values()) };
  return { value: 0 };
}

/** How much a goal/vision boost on these features should back off: all of them are decoys (1 = keep it all). */
export function decoyRelax(features: string[], c: Contrast | undefined): number {
  if (!c || !features.length) return 1;
  const C = tuning.steering.contrast;
  let least = 1;
  for (const f of features) least = Math.min(least, c.decoy.get(f) || 0);
  return least > 0 ? Math.max(C.relaxFloor, 1 - least) : 1;
}

/**
 * Did this no miss something your recent picks share while matching the rest? Then it's about what the
 * card is (fit), not how good it is, so it shouldn't raise the theme's Quality bar.
 */
export function missesShared(deck: Deck, card: Card): boolean {
  if (!tuning.steering.contrast.on) return false;
  const core = coreOf(recent(deck).picks);
  if (core.size < 2) return false;
  const { shared, missing } = split(core, new Set(traitsOf(card)));
  return shared.length > 0 && missing.length > 0;
}
