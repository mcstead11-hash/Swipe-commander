import type { Baseline, Card, Color, Deck, Settings } from '../data/types';

/**
 * A card source is a plug-in that proposes candidate cards and attaches
 * signals to them. Signals are named "<sourceId>.<signal>" and weighted
 * in src/config/tuning.ts. To add a source: write a module that exports
 * a CardSource and list it in src/sources/index.ts.
 */
export interface SourceContext {
  deck: Deck;
  commanders: Card[];
  identity: Color[];
  baseline: Baseline;
  settings: Settings;
  favorites: { name: string; cards: { name: string }[] }[];
}

export interface Candidate {
  name: string;
  signals: Record<string, number>;
  reasons: string[]; // short human-readable notes for the "why this card" drill-down
}

export interface CardSource {
  id: string;
  label: string;
  /** First batch of candidates when a deck's feed is built. */
  gather(ctx: SourceContext): Promise<Candidate[]>;
  /** More candidates when the feed runs low (optional; called with an increasing page). */
  more?(ctx: SourceContext, page: number): Promise<Candidate[]>;
  /** The most-played cards of one card type, a page at a time from 0 (optional; for a card-type feed that runs low). */
  moreOfType?(ctx: SourceContext, type: string, page: number): Promise<Candidate[]>;
  /** Re-evaluate after the deck changes (optional, e.g. combos). */
  refresh?(ctx: SourceContext): Promise<Candidate[]>;
}
