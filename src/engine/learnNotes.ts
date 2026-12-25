import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { chipKey } from './score';
import { visionThemeGroups } from './direction';
import { steerFeatures, steerScore, type Momentum } from './steer';
import { isThemeKey } from './themes';

/**
 * Learning notes: now and then the swipe screen says how your swipes just changed the feed (Matt 2026-12-25).
 * Every note names a signal the engine really used, or it isn't shown:
 *  - "More Sacrifice: you added Viscera Seer": that pick is what pulled up the card on screen (engine/steer.ts), and the
 *    theme is well represented in the cards coming up.
 *  - "Pickier about Aristocrats now": your skips on weak cards raised that theme's Quality bar (engine/quality.ts).
 * Only themes in your goal or deck vision: "You keep picking X" (sidePrompt.ts) speaks for the others, and it always wins.
 * Mana value is left out on purpose: skips barely move it, so a note about it would be false.
 */

export interface LearnNote {
  /** Theme and kind, so a deck never gets the same note twice. */
  id: string;
  text: string;
  /** The reason, shown when you tap it. */
  why: string;
}

/** Your goal and vision themes that are on, by chip key. */
function chosenThemes(deck: Deck): Map<string, string> {
  return new Map(deck.vision ? visionThemeGroups(deck.vision).filter((g) => g.on).map((g) => [g.key, g.label] as const) : []);
}

/** A Quality bar's key as a chip key (bars use bare theme keys: "landfall"). */
const barChip = (k: string) => chipKey(isThemeKey(k) ? 'theme:' + k : k);

/** Is it too soon (or too much) for another note? */
export function noteAllowed(deck: Deck): boolean {
  const N = tuning.learnNotes, at = deck.learnNotes;
  const n = deck.swipeCount ?? 0;
  if (!N.on || deck.mode !== 'build' || n < N.firstAfter) return false;
  return !at || (at.shown.length < N.perDeck && (at.at === undefined || n - at.at >= N.every));
}

/** Remember that a note was shown, or (no id) that the "You keep picking X" prompt was: notes stay quiet for a while after either. */
export function markNote(deck: Deck, id?: string): NonNullable<Deck['learnNotes']> {
  const shown = deck.learnNotes?.shown ?? [];
  return { at: deck.swipeCount ?? 0, shown: id ? [...shown, id] : shown };
}

/** How many of your recent skips raised a theme's Quality bar. */
function timesRaised(deck: Deck, key: string): number {
  let after = deck.qualityBars ?? {}, n = 0;
  for (let i = deck.history.length - 1; i >= 0; i--) {
    const a = deck.history[i];
    if (a.kind !== 'swipe' || !a.prevBars) continue;
    if (a.blame === 'quality' && (after[key] ?? 0) > (a.prevBars[key] ?? 0)) n++;
    after = a.prevBars;
  }
  return n;
}

/** The last swipe pushed a chosen theme's Quality bar past the point worth mentioning. */
function pickierNote(deck: Deck, chosen: Map<string, string>, seen: string[]): LearnNote | undefined {
  const last = deck.history[deck.history.length - 1];
  if (last?.kind !== 'swipe' || last.blame !== 'quality' || !last.prevBars) return undefined;
  const at = tuning.learnNotes.pickierAt;
  for (const [k, v] of Object.entries(deck.qualityBars ?? {})) {
    const label = chosen.get(barChip(k)), id = 'pickier:' + barChip(k);
    if (!label || seen.includes(id) || v < at || (last.prevBars[k] ?? 0) >= at) continue;
    const n = timesRaised(deck, k);
    return { id, text: `Pickier about ${label} now`,
      why: `You skipped ${n > 1 ? n + ' weaker' : 'a weaker'} ${label} ${n > 1 ? 'cards' : 'card'}, so the feed now favors stronger ones.` };
  }
  return undefined;
}

/** One of your recent picks is what brought up the card on screen, through a theme you chose. */
function moreNote(deck: Deck, card: Card, ranked: Card[], m: Momentum, chosen: Map<string, string>, seen: string[]): LearnNote | undefined {
  const N = tuning.learnNotes;
  const because = steerScore(card, m).because;
  const from = because && because !== card.name ? m.accepts.find((a) => a.name === because) : undefined;
  if (!from || !deck.cards.some((c) => c.name === because && c.board === 'main')) return undefined;
  const shared = steerFeatures(card)
    .filter((f) => from.feats.has(f) && chosen.has(chipKey(f)) && (m.pull.get(f) ?? 0) > 0)
    .sort((a, b) => m.idf(b) - m.idf(a));
  for (const f of shared) {
    const key = chipKey(f), label = chosen.get(key)!, id = 'more:' + key;
    if (seen.includes(id)) continue;
    const coming = ranked.slice(0, N.lookAhead).filter((c) => steerFeatures(c).some((x) => chipKey(x) === key)).length;
    if (coming < N.minComing) continue;
    const name = because!.split(' // ')[0];
    const full = `More ${label}: you added ${name}`;
    return { id, text: full.length <= N.maxChars ? full : `More ${label} now`, why: `You added ${name}, so more ${label} cards are coming up.` };
  }
  return undefined;
}

/** The note to show now, if there's something true and new to say. `ranked` = the feed's cards, best first. */
export function learnNote(deck: Deck, card: Card | undefined, ranked: Card[], m: Momentum | undefined | null): LearnNote | undefined {
  if (!noteAllowed(deck)) return undefined;
  const chosen = chosenThemes(deck);
  if (!chosen.size) return undefined;
  const seen = deck.learnNotes?.shown ?? [];
  return pickierNote(deck, chosen, seen) ?? (card && !card.isLand && m ? moreNote(deck, card, ranked, m, chosen, seen) : undefined);
}

/** Halfway There: the chosen theme you've been pickiest about, if it's worth a line. */
export function learnedAtHalfway(deck: Deck): { key: string; label: string } | undefined {
  const chosen = chosenThemes(deck);
  const best = Object.entries(deck.qualityBars ?? {})
    .filter(([k, v]) => v >= tuning.learnNotes.pickierAt && chosen.has(barChip(k)))
    .sort((a, b) => b[1] - a[1])[0];
  return best && { key: barChip(best[0]), label: chosen.get(barChip(best[0]))! };
}

/** Forget what your skips taught about a theme's strength. Undoing older swipes doesn't bring it back. */
export function forgetLearned(deck: Deck, key: string): Pick<Deck, 'qualityBars' | 'history'> {
  const drop = (bars: Record<string, number>) => Object.fromEntries(Object.entries(bars).filter(([k]) => barChip(k) !== key));
  return {
    qualityBars: drop(deck.qualityBars ?? {}),
    history: deck.history.map((a) => (a.kind === 'swipe' && a.prevBars ? { ...a, prevBars: drop(a.prevBars) } : a)),
  };
}
