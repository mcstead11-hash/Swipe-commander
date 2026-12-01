import { tuning } from '../config/tuning';
import type { Card } from '../data/types';

/* Shared by Finish and the swipe feed: what counts as a popular staple, and whether it fits the deck's themes. */

type Sig = Record<string, number>;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** How widely played a card is, 0-1: EDHREC inclusion for this commander, or its overall EDHREC rank on a log scale. */
export function popularityOf(card: Card, signals: Sig): number {
  const S = tuning.finish.rounds.staple;
  const inc = clamp01((signals['edhrec.inclusion'] ?? 0) / S.inclusionFull);
  const r = card.edhrecRank;
  return Math.max(inc, r ? clamp01(1 - Math.log10(r) / Math.log10(S.rankFloor)) : 0);
}

/** How well a card fits the deck's direction, 0-1: your vision, goal, theme words, 🎯 or EDHREC theme pages.
 * (Not shared mechanics: those include role tags like ramp, which every deck has.) */
export function themeFitOf(signals: Sig): number {
  const g = signals;
  return clamp01(Math.max(g.visionPerfect ?? 0, g.vision ?? 0, g.goal ? 1 : 0, g.theme ?? 0, g.lookingFor ?? 0, g.concept ?? 0, (g['edhrec.theme'] ?? 0) * 2));
}

/** A popular staple that doesn't fit the deck's themes (what the staple cap counts). Power cards at brackets 4-5 are exempt. */
export function offThemeStaple(card: Card, signals: Sig): boolean {
  const C = tuning.finish.staples;
  // At high brackets a power card (fast mana, efficient tutor, Game Changer) is part of the plan, not filler.
  if (signals.powerStaple) return false;
  return !card.isLand && popularityOf(card, signals) >= C.stapleAt && themeFitOf(signals) < C.onThemeAt;
}

/* ---------- Role-aware cap (Matt 2026-11-29) ---------- */

/** How many off-theme staples each core role may take for free at this spice (finish.staples.freeByRole). */
export function freeAllowance(spice: number): Record<string, number> {
  const C = tuning.finish.staples;
  const k = C.freeScaleBySpice[spice] ?? 1;
  return Object.fromEntries(Object.entries(C.freeByRole).map(([r, n]) => [r, Math.round(n * k)]));
}

/** Card draw never counts against the staple cap (but gets no extra priority either). */
export const uncappedRole = (roles: readonly string[]) => roles.some((r) => tuning.finish.staples.uncappedRoles.includes(r));

const FIXING_RAMP = /search your library for (?:up to )?(?:two|2) basic land cards?[^.]*into your hand/i;

/** The commander's mana value (the highest, with partners), 0 when unknown. */
export function commanderMvOf(commanders: readonly string[], lookup: (name: string) => Card | undefined): number {
  return Math.max(0, ...commanders.map((n) => lookup(n)?.mv ?? 0));
}

/**
 * Does a ramp card fit this deck? It should cost less than the commander (what are you ramping toward?),
 * and land-to-hand fixing ramp like Cultivate only fits 3+ colors or a deck with a big top end.
 * `commanderMv`: the commander's mana value (highest of partners); `colors`: the deck's color count; `topEnd`: spells at 6+ mana;
 * `bigManaNeed`: how top-heavy the deck is (engine/ramp.ts).
 */
export function rampFits(card: Card, commanderMv: number, colors: number, topEnd: number, bigManaNeed = 0): boolean {
  const F = tuning.finish.staples.rampFit;
  // A top-heavy deck ramps toward its big spells, not just the commander (tuning.bigMana.relaxFitAt).
  const towardTopEnd = bigManaNeed >= tuning.bigMana.relaxFitAt;
  if (!towardTopEnd && commanderMv > 0 && commanderMv < F.anyMvFrom && card.mv >= commanderMv) return false;
  if (FIXING_RAMP.test(card.oracle) && colors < F.fixingColors && topEnd < F.fixingTopEnd) return false;
  return true;
}
