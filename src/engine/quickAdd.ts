/** Add a Card (ui/AddCard.tsx): what a result row says, and what Enter adds. */
import type { Board, Card, Deck } from '../data/types';
import { cached, fold, frontFace } from '../data/cards';
import { companionBlock } from './companion';
import { deckFits } from './rulebreaker';
import { formatBlock, isPauper } from './pauper';
import { budgetWarning } from './budget';
import { maxCopies } from './copies';

/** Why the deck's rules keep this card out, or null. Only cards it lets in are ever listed (Matt 2026-12-30). */
export function addBlock(card: Card, deck: Deck, identity: Card['identity']): string | null {
  if (!isPauper(deck) && !card.legalCommander) return 'not legal in Commander';
  if (!deckFits(card, deck, identity)) return 'outside your colors';
  if (formatBlock(card, deck)) return 'not legal in Pauper Commander';
  if (!deck.companion) return null;
  const main = deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c);
  return companionBlock(card, deck.companion, main) ? `not allowed by ${deck.companion.split(',')[0]}` : null;
}

export type AddRow = {
  /** Copies in the deck itself. */
  qty: number;
  /** Which board it's on, the deck first. */
  board?: Board;
  /** What's worth knowing before adding it. Never stops an add. */
  note?: string;
  /** One tap adds it (false: already at its limit, or a commander). */
  canAdd: boolean;
};

export function addRow(name: string, card: Card | undefined, deck: Deck, price = 0): AddRow {
  const on = (b: Board) => deck.cards.find((c) => c.name === name && c.board === b);
  const qty = on('main')?.qty ?? 0;
  const board = (['main', 'side', 'maybe'] as Board[]).find(on);
  if (deck.commanders.includes(name)) return { qty: 1, board: 'main', note: 'Your commander', canAdd: false };
  const canAdd = qty < (card ? maxCopies(card) : 1);
  const where = qty ? (qty > 1 ? `${qty} in deck` : 'In deck') : board === 'side' ? 'In Sideboard' : board === 'maybe' ? 'In Maybe' : undefined;
  const warn = card && !qty ? budgetWarning(card, deck, price) : null;
  return { qty, board, note: [where, warn].filter(Boolean).join(' · ') || undefined, canAdd };
}

/** Enter adds a card only when there's no doubt which one: its full name (or front face) is typed, or it's the only match. */
export function enterPick(q: string, hits: string[]): string | undefined {
  const f = fold(q);
  if (!f) return undefined;
  return hits.find((h) => fold(h) === f || fold(frontFace(h)) === f) ?? (hits.length === 1 ? hits[0] : undefined);
}
