import { tuning } from '../config/tuning';
import type { Baseline } from '../data/types';
import { targets, isControlDeck, type DeckStats } from './stats';
import type { Deck } from '../data/types';

/**
 * The core role this deck is furthest behind on, scaled to how built it is
 * (8 removal at 60 spells means about 4 at 30). Undefined when nothing is
 * meaningfully short. Counterspells only count in blue control decks.
 */
export function biggestGap(stats: DeckStats, baseline: Baseline, identity: string[], deck: Deck): { role: string; have: number; want: number } | undefined {
  const B = tuning.balance;
  const t = targets(baseline, stats, identity); // stats: a top-heavy deck wants more ramp (tuning.bigMana)
  const progress = Math.min(1, stats.nonland.length / B.fullAt);
  let best: { role: string; have: number; want: number } | undefined;
  let bestD = 0;
  for (const role of B.roles) {
    if (role === 'counter' && (!identity.includes('U') || !isControlDeck(deck))) continue; // outside control, removal comes first
    const full = t.roles[role] || 0;
    const want = full * progress;
    if (want < 1) continue;
    const have = stats.roles[role] || 0;
    const d = (want - have) / full;
    if (d > bestD) { bestD = d; best = { role, have, want: full }; }
  }
  return bestD >= B.minGap ? best : undefined;
}
