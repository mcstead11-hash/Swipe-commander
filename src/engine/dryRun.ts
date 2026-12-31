import { branchNo } from './lean';
import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import { cached } from '../data/cards';
import { deckThemes, fitOf } from './quality';
import { themeOfFeature } from './themes';
import type { Scored } from './score';

/** The spells you've said no to in a row, newest first. Any yes or maybe, by swipe or by search, starts it over. Lands don't count. */
function run(deck: Deck): string[] {
  const out: string[] = [];
  for (let i = deck.history.length - 1; i >= 0; i--) {
    const a = deck.history[i];
    if (branchNo(a)) continue;
    if (a.kind === 'add' || (a.kind === 'swipe' && a.dir !== 'left')) break;
    if (a.kind === 'swipe' && !cached(a.name)?.isLand) out.push(a.name);
  }
  return out;
}
export const noStreak = (deck: Deck) => run(deck).length;

/** Is this spot one of the few that go back to your themes? `ahead`: cards already lined up before it. */
export function onDryRun(deck: Deck, ahead = 0): boolean {
  const D = tuning.dryRun, n = noStreak(deck);
  return D.after > 0 && n >= D.after && (n + ahead - D.after) % D.every < D.cards;
}

/**
 * After a long run of no's (tuning.dryRun): a strong card for one of the deck's themes, the theme you turned down least
 * in this run first. Ranked as usual, minus the push-away from those no's. Undefined when it isn't time, or none are left.
 */
export function dryRunPick(ranked: Scored[], deck: Deck, ahead = 0): Scored | undefined {
  if (!onDryRun(deck, ahead)) return undefined;
  const D = tuning.dryRun;
  let strong = ranked.filter((r) => !r.card.isLand && !r.signals.goalAvoid && r.grades?.fitKey
    && r.grades.quality >= D.minQuality && (r.grades.fit ?? 0) >= D.minFit);
  if (!strong.length) return undefined;
  // The themes you chose come before ones read off your picks.
  const v = deck.vision;
  const chosen = new Set([...(v?.goalFeatures || []), ...(v?.features || []), ...(v?.starred || [])].map((f) => themeOfFeature(f) ?? f));
  const mine = strong.filter((r) => chosen.has(r.grades!.fitKey!));
  if (mine.length) strong = mine;
  const refused = new Map<string, number>();
  if (deckThemes(deck).keys.size > 1) {
    for (const name of run(deck)) {
      const c = cached(name);
      const key = c ? fitOf(c, deck).key : undefined;
      if (key) refused.set(key, (refused.get(key) || 0) + 1);
    }
  }
  const no = (r: Scored) => refused.get(r.grades!.fitKey!) || 0;
  const value = (r: Scored) => r.score + Math.max(0, -(r.signals.steer ?? 0)) * tuning.weights.steer;
  return strong.reduce((a, b) => (no(b) - no(a) || value(a) - value(b)) < 0 ? b : a);
}
