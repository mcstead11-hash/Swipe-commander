import { tuning } from '../config/tuning';
import type { Color, Deck } from '../data/types';
import { cached, isBasic } from '../data/cards';
import type { DeckStats } from './stats';
import { landTarget } from './stats';
import type { Scored } from './score';
import { featuresOf } from './roles';
import { pickFixingLands } from './finish';

/** Nonbasic lands already in the main deck. */
function nonbasicCount(deck: Deck): number {
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || isBasic(dc.name)) continue;
    if (cached(dc.name)?.isLand) n += dc.qty;
  }
  return n;
}

/** Is the deck about lands (landfall, lands matter)? Then it gets room for more nonbasics. */
export function landThemed(deck: Deck): boolean {
  const want = tuning.landFeed.themedFeatures;
  const v = deck.vision;
  const f = [...(v?.goalFeatures || []), ...(v?.features || []), ...(v?.starred || [])];
  if (f.some((x) => want.includes(x))) return true;
  return deck.commanders.some((n) => { const c = cached(n); return !!c && featuresOf(c).some((x) => want.includes(x)); });
}

/**
 * Chance (0..1) the next main-feed card is a land (tuning.landFeed): 0 under `startAt` cards, then ramping up
 * as the deck fills, never past the share of open slots that still need to be lands.
 * `nonbasicRoom` = false once nonbasics are at their cap (an MDFC can still come up).
 */
export function landShare(deck: Deck, stats: DeckStats, identity: readonly string[]): { share: number; nonbasicRoom: boolean } {
  const L = tuning.landFeed;
  if (stats.size < L.startAt) return { share: 0, nonbasicRoom: false };
  const target = landTarget(stats);
  const need = target - stats.lands;
  const open = 100 - stats.size;
  if (need <= 0 || open <= 0) return { share: 0, nonbasicRoom: false };
  const t = Math.min(1, (stats.size - L.startAt) / Math.max(1, L.fullAt - L.startAt));
  const share = Math.min(L.startShare + (L.endShare - L.startShare) * t, need / open);
  const cap = landThemed(deck) ? L.themedMaxNonbasic : identity.length <= 1 ? L.maxNonbasic.mono : L.maxNonbasic.multi;
  return { share, nonbasicRoom: nonbasicCount(deck) < Math.round(target * cap) };
}

/**
 * The "your deck needs lands" nudge: once spells fill every slot that isn't for lands (open slots are no more
 * than lands still needed, MDFCs counting 0.5), how many lands are still missing. Undefined otherwise.
 */
export function landsNeeded(stats: DeckStats): number | undefined {
  if (!tuning.landFeed.alert) return undefined;
  const need = Math.ceil(landTarget(stats) - stats.lands - 1e-9);
  const open = 100 - stats.size;
  return need > 0 && open <= need ? need : undefined;
}

/**
 * A land slot's card: sometimes a good MDFC from the spell ranking, otherwise one of the best nonbasic
 * lands (fixing-nudged). `valid` filters out anything the feed can't show right now.
 */
export function pickLandSlot(
  spells: Scored[], lands: Scored[], stats: DeckStats, identity: Color[], nonbasicRoom: boolean,
  rng: () => number, valid: (name: string) => boolean,
): Scored | undefined {
  const L = tuning.landFeed;
  const mdfc = spells.slice(0, L.mdfcDepth).find((r) => r.card.isMdfcLand && valid(r.card.name));
  const okLands = nonbasicRoom ? lands.filter((r) => r.card.isLand && !isBasic(r.card.name) && valid(r.card.name)) : [];
  if (mdfc && (!okLands.length || rng() < L.mdfcShare)) return mdfc;
  if (!okLands.length) return undefined;
  const top = pickFixingLands(okLands, L.topN, identity, stats).map((x) => x.s);
  // Best first, but not always the same one: weights 1, 1/2, 1/3...
  const w = top.map((_, i) => 1 / (i + 1));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) if ((r -= w[i]) <= 0) return top[i];
  return top[0];
}
