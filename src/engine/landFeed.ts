import { basicColors } from './rulebreaker';
import { tuning } from '../config/tuning';
import type { Card, Color, Deck } from '../data/types';
import { cached, isBasic } from '../data/cards';
import type { DeckStats } from './stats';
import { landTarget } from './stats';
import type { Scored } from './score';
import { featuresOf } from './roles';
import { pickFixingLands } from './finish';
import { fitOf, deckThemes } from './quality';
import { landThemes } from './themes';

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
export function landShare(deck: Deck, stats: DeckStats, identity: readonly string[]): { share: number; nonbasicRoom: boolean; onThemeOnly: boolean } {
  const L = tuning.landFeed;
  const onThemeOnly = !spellsFull(stats);
  if (stats.size < L.startAt) return { share: 0, nonbasicRoom: false, onThemeOnly };
  const target = landTarget(stats);
  const need = target - stats.lands;
  const open = 100 - stats.size;
  if (need <= 0 || open <= 0) return { share: 0, nonbasicRoom: false, onThemeOnly };
  const t = Math.min(1, (stats.size - L.startAt) / Math.max(1, L.fullAt - L.startAt));
  let share = Math.min(L.startShare + (L.endShare - L.startShare) * t, need / open);
  // While spells are still filling up, only on-theme lands show, and only now and then.
  if (onThemeOnly) share = Math.min(share, L.onThemeShare);
  const cap = landThemed(deck) ? L.themedMaxNonbasic : basicColors(deck, identity as Color[]).length <= 1 ? L.maxNonbasic.mono : L.maxNonbasic.multi;
  return { share, nonbasicRoom: nonbasicCount(deck) < Math.round(target * cap), onThemeOnly };
}

/**
 * Spells fill every slot that isn't for lands: the open slots are no more than the lands still needed
 * (MDFCs counting as lands). Derived from the land target, so 38 lands = 62 cards with the commander.
 */
export function spellsFull(stats: DeckStats): boolean {
  const need = Math.ceil(landTarget(stats) - stats.lands - 1e-9);
  return need > 0 && 100 - stats.size <= need;
}

/**
 * A land that's really part of the deck's plan (Fit at least tuning.landFeed.onThemeFit): a landfall payoff,
 * a land your themes use, or a land with high EDHREC synergy for your commander. Generic duals don't count.
 */
export function onThemeLand(card: Card, deck: Deck, signals: Record<string, number> = {}): boolean {
  if (!card.isLand || isBasic(card.name)) return false;
  const keys = deckThemes(deck).keys;
  if (landThemes(card).some((k) => keys.has(k))) return true;
  return (fitOf(card, deck, signals).v ?? 0) >= tuning.landFeed.onThemeFit - 1e-9;
}

/**
 * The "your deck needs lands" nudge: once spells fill every slot that isn't for lands (open slots are no more
 * than lands still needed, MDFCs counting as lands), how many lands are still missing. Undefined otherwise.
 */
export function landsNeeded(stats: DeckStats): number | undefined {
  if (!tuning.landFeed.alert || !spellsFull(stats)) return undefined;
  return Math.ceil(landTarget(stats) - stats.lands - 1e-9);
}

/**
 * Spice only changes land variety, never which lands are good (Matt 2026-12-04): this share of land picks
 * (tuning.lands.varietyBySpice) comes from a little deeper in the ranking, past the first `skip`, up to
 * tuning.lands.varietyDepth. Returns that deeper land, or undefined to take the usual best one.
 * `ranked` is already filtered to lands the feed can show, best first.
 */
export function varietyLand<T>(ranked: T[], spice: number, rng: () => number, skip: number): T | undefined {
  const share = tuning.lands.varietyBySpice[spice] ?? 0;
  const deep = ranked.slice(skip, tuning.lands.varietyDepth);
  if (!deep.length || rng() >= share) return undefined;
  return deep[Math.floor(rng() * deep.length)];
}

/**
 * A land slot's card: sometimes a good MDFC from the spell ranking, otherwise one of the best nonbasic
 * lands (fixing-nudged). `valid` filters out anything the feed can't show right now.
 * `onTheme` (before spells are full): only lands passing it; an MDFC still takes the slot mdfcShare of the time.
 */
export function pickLandSlot(
  spells: Scored[], lands: Scored[], stats: DeckStats, identity: Color[], nonbasicRoom: boolean,
  rng: () => number, valid: (name: string) => boolean, onTheme?: (r: Scored) => boolean, spice = 1, deck?: Deck,
): Scored | undefined {
  const L = tuning.landFeed;
  if (onTheme) lands = lands.filter(onTheme);
  // A spell // land card is a spell first, so it has to fit the deck like one: an off-theme one doesn't get in through
  // the land slot (Matt 2026-12-20: Sink into Stupor, Fit 0/10, showed up in an Advisors deck).
  const mdfc = spells.slice(0, L.mdfcDepth).find((r) => r.card.isMdfcLand && (r.grades?.fit ?? 10) >= L.mdfcMinFit && valid(r.card.name));
  const okLands = nonbasicRoom ? lands.filter((r) => r.card.isLand && !isBasic(r.card.name) && valid(r.card.name)) : [];
  // Spell // land cards are spells first, so they can take a land slot before spells are full too (Matt 2026-12-08),
  // but only mdfcShare of the time then, so they don't crowd the feed.
  if (mdfc && ((!okLands.length && !onTheme) || rng() < L.mdfcShare)) return mdfc;
  if (!okLands.length) return undefined;
  const odd = varietyLand(okLands, spice, rng, L.topN);
  if (odd) return odd;
  const top = pickFixingLands(okLands, L.topN, deck ? basicColors(deck, identity) : identity, stats, deck).map((x) => x.s);
  // Best first, but not always the same one: weights 1, 1/2, 1/3...
  const w = top.map((_, i) => 1 / (i + 1));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) if ((r -= w[i]) <= 0) return top[i];
  return top[0];
}
