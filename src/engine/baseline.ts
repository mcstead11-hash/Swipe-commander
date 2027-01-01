import { tuning } from '../config/tuning';
import type { Baseline, FavoriteDeck } from '../data/types';
import { getCards, norm } from '../data/cards';
import { rolesOf, loadRoleIndex } from './roles';
import { roleWeight } from './reliable';

/** Bump when role tagging or counting changes, so saved baselines are recomputed. */
export const BASELINE_VERSION = 8; // 6: conditional Ramp/Removal/Card Draw count as half (reliable.ts); 7: board wipes + mass interaction are one role; 8: player-only damage isn't removal

/** Learns your typical counts (per-deck averages) from favorite decks. */
export async function computeBaseline(favorites: FavoriteDeck[]): Promise<Baseline> {
  const empty: Baseline = { deckCount: 0, roles: {}, curve: [...tuning.defaults.curve], lands: tuning.defaults.lands, cardFrequency: {} };
  if (!favorites.length) return empty;
  await loadRoleIndex('all').catch(() => []);
  const allNames = favorites.flatMap((d) => d.cards.map((c) => c.name));
  const db = await getCards(allNames);
  const roleSums: Record<string, number> = {};
  const curveSums = Array(7).fill(0);
  let landSum = 0;
  const freq: Record<string, number> = {};
  for (const d of favorites) {
    const seen = new Set<string>();
    for (const { name, qty } of d.cards) {
      const card = db.get(norm(name));
      if (!card) continue;
      if (!seen.has(card.name)) {
        seen.add(card.name);
        if (!card.isLand && !/^Basic/.test(card.typeLine)) freq[card.name] = (freq[card.name] || 0) + 1;
      }
      if (card.isLand) { landSum += qty; continue; }
      if (card.isMdfcLand) landSum += qty * tuning.lands.mdfcLandValue;
      if (d.commanders.includes(card.name)) continue;
      curveSums[Math.min(6, Math.round(card.mv))] += qty;
      for (const r of rolesOf(card)) roleSums[r] = (roleSums[r] || 0) + qty * roleWeight(card, r);
    }
  }
  const n = favorites.length;
  const roles: Record<string, number> = {};
  for (const r of tuning.roles) roles[r.key] = Math.round((roleSums[r.key] || 0) / n);
  const cardFrequency: Record<string, number> = {};
  for (const [k, v] of Object.entries(freq)) if (v / n >= 0.2 || v >= 2) cardFrequency[k] = v / n;
  return {
    deckCount: n,
    roles,
    curve: curveSums.map((s) => Math.round((s / n) * 10) / 10),
    lands: Math.round(landSum / n),
    cardFrequency,
    version: BASELINE_VERSION,
  };
}
