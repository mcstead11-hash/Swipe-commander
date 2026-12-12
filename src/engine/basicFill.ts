import type { Color } from '../data/types';
import type { DeckStats } from './stats';

/**
 * Auto-Fill Basics on the Lands tab: how many of each basic to hold so the deck reaches its land target,
 * split by pips. Never takes the deck past 100 cards (commanders included): spell // land cards count as
 * half a land toward the target but still take a whole slot, so the land target can ask for more basics than
 * there are open slots. When the two disagree, the open slots win. It never cuts basics just because the deck
 * is already over 100 (Cut mode handles that); it only stops adding.
 * `current` = basics in the deck now, keyed by name, in the same order as `basics`/`identity`.
 */
export function autoFillBasics(
  basics: string[], identity: Color[], stats: Pick<DeckStats, 'lands' | 'pips' | 'size'>, want: number, current: Record<string, number>,
): Record<string, number> {
  const have = basics.reduce((s, b) => s + (current[b] || 0), 0);
  // Round a half land up to reach the target; the open-slot cap below keeps that from going past 100.
  const byTarget = Math.max(0, Math.ceil(want - stats.lands + have - 1e-9));
  const open = Math.max(0, 100 - stats.size);
  const total = Math.min(byTarget, have + open);
  const totalPips = identity.reduce((s, c) => s + (stats.pips[c] || 0), 0) || identity.length || 1;
  const out: Record<string, number> = {};
  let left = total;
  basics.forEach((b, i) => {
    const c = identity[i];
    const n = i === basics.length - 1 ? left : Math.min(left, Math.round((total * (c ? stats.pips[c] || 1 : 1)) / totalPips));
    left -= n;
    out[b] = Math.max(0, n);
  });
  return out;
}
