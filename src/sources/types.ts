import type { Baseline, Card, Color, Deck, Settings } from '../data/types';

/**
 * A card source is a plug-in that proposes candidate cards and attaches
 * signals to them. Signals are named "<sourceId>.<signal>" and weighted
 * in src/config/tuning.ts. To add a source: write a module that exports
 * a CardSource and list it in src/sources/index.ts.
 */
export interface SourceContext {
  /** The deck is over 100 and waiting to be cut: its role searches go ahead of the searches for new cards. */
  cutting?: boolean;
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

/** A feed showing only one card type, or only one role (Removal, Mass Interaction...). */
export type Narrow = { kind: 'type'; type: string } | { kind: 'role'; role: string };

export interface CardSource {
  id: string;
  label: string;
  /** First batch of candidates when a deck's feed is built. */
  gather(ctx: SourceContext): Promise<Candidate[]>;
  /** More candidates when the feed runs low (optional; called with an increasing page). */
  more?(ctx: SourceContext, page: number): Promise<Candidate[]>;
  /** The most-played cards of one card type or role, a page at a time from 0 (optional; for a narrowed feed that runs low). */
  moreOf?(ctx: SourceContext, narrow: Narrow, page: number): Promise<Candidate[]>;
  /** Re-evaluate after the deck changes (optional, e.g. combos). */
  refresh?(ctx: SourceContext): Promise<Candidate[]>;
}
