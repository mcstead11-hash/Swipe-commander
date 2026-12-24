import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import type { DeckStats } from './stats';
import { landTarget } from './stats';
import { excluded } from './score';

/**
 * Maybe cards near the end (Matt 2026-12-08): once only a few spell slots are open, the main feed brings back
 * cards from the Maybe pile so you can decide on them. tuning.maybeFeed.
 */

/** Open nonland slots: 100 minus the deck so far minus the lands it still needs. */
export function spellSlotsLeft(stats: DeckStats): number {
  const need = Math.max(0, Math.ceil(landTarget(stats) - stats.lands - 1e-9));
  return Math.max(0, 100 - stats.size - need);
}

/** Chance (0..1) the next main-feed card comes from the Maybe pile. Build decks only; 0 in Cut mode (over 100). */
export function maybeShare(deck: Deck, stats: DeckStats): number {
  const M = tuning.maybeFeed;
  if ((deck.mode ?? 'build') !== 'build' || M.slotsLeft <= 0) return 0;
  const left = spellSlotsLeft(stats);
  return left > 0 && left <= M.slotsLeft ? M.share : 0;
}

/** Was this card already brought back from the Maybe pile (and swiped)? Undo takes the swipe back, so it can return. */
export const maybeReviewed = (deck: Deck, name: string) => deck.history.some((a) => a.kind === 'swipe' && a.fromMaybe && a.name === name);

/** Sent to the Maybe pile in the last few steps: too soon to ask about it again (tuning.maybeFeed.rest). */
export function maybeResting(deck: Deck, name: string): boolean {
  const h = deck.history;
  for (let i = h.length - 1; i >= Math.max(0, h.length - tuning.maybeFeed.rest); i--) {
    const a = h[i];
    if (a.kind === 'swipe' && a.name === name && a.dir === 'up') return true;
  }
  return false;
}

/**
 * Maybe pile cards that can come back now: not also in the main deck, not brought back before or said no to, not just put there, and still
 * allowed by the deck's rules (colors, budget, concept, companion). Pile order.
 */
export function maybeCandidates(deck: Deck, stats: DeckStats, identity: string[]): Card[] {
  const main = new Set(deck.cards.filter((c) => c.board === 'main').map((c) => c.name));
  const out: Card[] = [];
  // Cards you cut (Cut mode, Upgrade cuts) went to the pile on purpose: don't offer them straight back.
  const cut = new Set(deck.history.filter((a) => a.kind === 'cut').map((a) => a.name));
  for (const dc of deck.cards) {
    if (dc.board !== 'maybe' || dc.passed || main.has(dc.name) || cut.has(dc.name) || maybeReviewed(deck, dc.name) || maybeResting(deck, dc.name)) continue;
    const card = cached(dc.name);
    if (!card) continue;
    // Judge it as if it weren't in the pile (otherwise it's "in deck").
    const without = { ...deck, cards: deck.cards.filter((c) => c !== dc) };
    if (excluded(card, without, stats, identity)) continue;
    out.push(card);
  }
  return out;
}
