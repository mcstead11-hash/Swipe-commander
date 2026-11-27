import { tuning } from '../config/tuning';
import type { Card, Currency, Deck } from '../data/types';

/**
 * Prices and budget caps.
 *
 * Prices come from Scryfall: `usd` is TCGplayer market price, `eur` is Cardmarket trend price
 * (see trimCard). The app shows and caps in one currency, chosen in Home > Collection & Sync.
 * Caps are entered and stored in that currency. When a card has no price in the chosen
 * currency but has one in the other, it's converted at tuning.budget.eurPerUsd and shown with ≈.
 * Cards with no price at all pass every cap (and say "no price"): budget caps never hide
 * a card because Scryfall is missing data.
 */

let current: Currency = 'usd';
export const setCurrency = (c: Currency | undefined) => { current = c === 'eur' ? 'eur' : 'usd'; };
export const currency = () => current;
export const symbol = (c: Currency = current) => (c === 'eur' ? '€' : '$');

/** The card's price in the chosen currency, converting from the other one when that's all there is. */
export function priceInfo(card: Card, c: Currency = current): { value: number | null; approx: boolean } {
  const usd = card.priceUsd ?? null;
  const eur = card.priceEur ?? null;
  const rate = tuning.budget.eurPerUsd;
  if (c === 'eur') {
    if (eur != null) return { value: eur, approx: false };
    return usd != null ? { value: round2(usd * rate), approx: true } : { value: null, approx: false };
  }
  if (usd != null) return { value: usd, approx: false };
  return eur != null ? { value: round2(eur / rate), approx: true } : { value: null, approx: false };
}

export const priceOf = (card: Card, c: Currency = current): number | null => priceInfo(card, c).value;

const round2 = (x: number) => Math.round(x * 100) / 100;

/** "$1.25", "≈€0.90", or "no price". */
export function priceLabel(card: Card, c: Currency = current): string {
  const p = priceInfo(card, c);
  return p.value == null ? 'no price' : `${p.approx ? '≈' : ''}${money(p.value, c)}`;
}

export function money(x: number, c: Currency = current, digits = 2): string {
  return `${symbol(c)}${x.toFixed(digits)}`;
}

/**
 * Parse a typed amount: "5", "$5", "2.50", "1,000", "2,50" (comma decimal), " €40 ".
 * Empty, zero or nonsense = no cap (undefined).
 */
export function parseMoney(s: string | number | undefined | null): number | undefined {
  if (s == null) return undefined;
  if (typeof s === 'number') return Number.isFinite(s) && s > 0 ? s : undefined;
  let t = s.replace(/[\s$€£]/g, '');
  if (!t) return undefined;
  // "1,000" or "1,000.50" = thousands separators; "2,50" = a comma decimal.
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Total price of a deck's cards (commanders included, maybeboard not). */
export const priceSum = (cards: { card: Card; qty: number }[]) =>
  cards.reduce((sum, { card, qty }) => sum + (priceOf(card) || 0) * qty, 0);

/**
 * The most one card can cost right now under the deck cap. Money is kept back for the slots still
 * empty after this card (tuning.budget.reservePerSlot each, or an even share of what's left when
 * that's less), so a $100 deck can still take a $40 key card early, but not one that would leave
 * nothing for the other 60 slots. Pricier cards that fit are shown, just ranked lower (nearBudget).
 */
export function maxCardPrice(deck: Deck, deckPrice: number, slotsAfter: number, credit = 0): number {
  if (!deck.budgetDeck) return Infinity;
  const left = deck.budgetDeck - deckPrice + credit;
  const after = Math.max(0, slotsAfter);
  const perSlot = Math.max(0, Math.min(tuning.budget.reservePerSlot, left / (after + 1)));
  return left - after * perSlot;
}

/**
 * Why a card breaks the deck's budget caps, or null.
 * `credit` = money freed by a card leaving in the same move (a swap or an upgrade cut),
 * so a deck that's at or over its cap can still swap to cheaper cards.
 * `slotsAfter` = deck slots still empty after this move (money is kept back for them).
 */
export function overBudget(card: Card, deck: Deck, deckPrice: number, credit = 0, slotsAfter = 0): string | null {
  const p = priceOf(card);
  if (p == null) return null;
  if (deck.budgetCard && p > deck.budgetCard + 1e-9) return 'over card budget';
  // A swap that doesn't raise the total is always fine, even in a deck that's already over.
  if (deck.budgetDeck && p > credit && p > maxCardPrice(deck, deckPrice, slotsAfter, credit) + 1e-9) return 'over deck budget';
  return null;
}

/** Slots still empty after adding one card (or swapping, which fills none). */
export const slotsAfter = (deckSize: number, swap = false) => Math.max(0, 100 - deckSize - (swap ? 0 : 1));

/** How a card's price sits in the deck budget, for the swipe screen's price pill. */
export function priceTone(card: Card, deck: Deck, deckPrice: number, deckSize: number): 'pricey' | null {
  const p = priceOf(card);
  if (p == null || !deck.budgetDeck) return null;
  const left = deck.budgetDeck - deckPrice;
  const open = Math.max(1, 100 - deckSize);
  return p > Math.max(tuning.budget.priceyShare * left, (left / open) * tuning.budget.priceyEvenShares) ? 'pricey' : null;
}

/** A short warning for adding a card by hand (search, packages): adds are allowed, just flagged. */
export function budgetWarning(card: Card, deck: Deck, deckPrice: number): string | null {
  const why = overBudget(card, deck, deckPrice);
  if (!why) return null;
  return why === 'over card budget'
    ? `Over your ${money(deck.budgetCard!, current, 0)} per-card cap`
    : `Puts the deck over your ${money(deck.budgetDeck!, current, 0)} budget`;
}

/** Does this deck care about prices (any cap, or the bracket 1 "Under $1" rule)? */
export const hasBudget = (deck: Deck) => !!(deck.budgetCard || deck.budgetDeck || deck.concept?.rules.some((r) => r.key === 'cheap'));
