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
