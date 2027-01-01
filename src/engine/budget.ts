import { cached, pauperView, pdhPrintOf } from '../data/cards';
import { tuning } from '../config/tuning';
import type { Card, Currency, Deck, Printing } from '../data/types';
import { pickFor, shownPick } from '../data/printings';

/**
 * Prices and budget caps.
 *
 * Prices come from Scryfall: `usd` is TCGplayer market price, `eur` is Cardmarket trend price
 * (see trimCard). The app shows and caps in one currency, chosen in Home > Collection & Sync.
 * Caps are entered and stored in that currency. When a card has no price in the chosen
 * currency but has one in the other, it's converted at tuning.budget.eurPerUsd and shown with ≈.
 * Cards with no price at all pass every cap (and say "no price"): budget caps never hide
 * a card because Scryfall is missing data.
 *
 * Every card is priced at its cheapest paper printing (refreshLowPrices in data/cards), not the
 * printing Scryfall returns by name, which can be a pricier reprint or a digital-only one with no
 * price at all. Those prices live in an overlay keyed by exact card name, so card objects that
 * were picked up before the lookup finished (pool, deck, open sheets) still read the cheap price.
 * The one exception: a printing you chose yourself for a deck shows that printing's own price there.
 */

let current: Currency = 'usd';
export const setCurrency = (c: Currency | undefined) => { current = c === 'eur' ? 'eur' : 'usd'; };
export const currency = () => current;
export const symbol = (c: Currency = current) => (c === 'eur' ? '€' : '$');

/** Cheapest paper printing prices by exact card name (filled by refreshLowPrices and the card cache). */
const lowPrices = new Map<string, { usd: number | null; eur: number | null }>();
export function noteLowPrice(card: Card) {
  lowPrices.set(card.name, { usd: card.priceUsd ?? null, eur: card.priceEur ?? null });
}

type PrintPrice = Pick<Printing, 'priceUsd' | 'priceEur'> | null;

/**
 * The card's price in the chosen currency, converting from the other one when that's all there is.
 * `pick`: the printing to price; left out = the one chosen in the deck on screen, null = none (cheapest).
 */
export function priceInfo(card: Card, c: Currency = current, pick: PrintPrice = shownPick(card.name)): { value: number | null; approx: boolean } {
  // Pauper Commander decks price the printing they show: the cheapest paper common (uncommon for commanders).
  const print = pick ?? (pauperView() ? pdhPrintOf(cached(card.name) || card) : null);
  let low = print ? { usd: print.priceUsd, eur: print.priceEur ?? null } : lowPrices.get(card.name);
  if (!low && card.priceUsd == null && card.priceEur == null) { // an older copy of the card; a newer one may have a price
    const c2 = cached(card.name);
    if (c2) low = { usd: c2.priceUsd, eur: c2.priceEur ?? null };
  }
  const usd = low ? low.usd : card.priceUsd ?? null;
  const eur = low ? low.eur : card.priceEur ?? null;
  const rate = tuning.budget.eurPerUsd;
  if (c === 'eur') {
    if (eur != null) return { value: eur, approx: false };
    return usd != null ? { value: round2(usd * rate), approx: true } : { value: null, approx: false };
  }
  if (usd != null) return { value: usd, approx: false };
  return eur != null ? { value: round2(eur / rate), approx: true } : { value: null, approx: false };
}

export const priceOf = (card: Card, c: Currency = current, pick?: PrintPrice): number | null => priceInfo(card, c, pick).value;

/** The price of a card in a given deck, on screen or not: its chosen printing there, else the cheapest. */
export const priceIn = (deck: Pick<Deck, 'commanders' | 'cards' | 'companion' | 'printings'>, card: Card, c: Currency = current): number | null =>
  priceOf(card, c, pickFor(deck, card.name));

const round2 = (x: number) => Math.round(x * 100) / 100;

/** "$1.25", "≈€0.90", or "no price". */
export function priceLabel(card: Card, c: Currency = current, pick?: PrintPrice): string {
  const p = priceInfo(card, c, pick);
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

/** What the budget rules need from deck stats (DeckStats has all of it). */
export interface BudgetView { price: number; size: number; lands: number; pickedLands?: number }

/**
 * Nonland slots still empty. The lands still to come (up to the land target) are mostly basics,
 * which count as free, so no money is kept back for them.
 */
export const openSpellSlots = (st: BudgetView) => Math.max(0, 100 - st.size - Math.max(0, (st.pickedLands ?? tuning.lands.target) - st.lands));

/** Lands still to come that will likely cost money: nonbasics, tuning.budget.landBuyShare of the lands missing. */
export const openLandBuys = (st: BudgetView) =>
  Math.round(Math.max(0, (st.pickedLands ?? tuning.lands.target) - st.lands) * tuning.budget.landBuyShare);

/**
 * What's left of the deck budget for each slot still to buy. A spell shares it with the other open nonland
 * slots; a land (or spell // land card) also with the nonbasics still to come. Without those, the money left
 * once spells are full looked like it was all for one land, so no land ever counted as pricey.
 */
export const evenShare = (deck: Deck, st: BudgetView, card?: Pick<Card, 'isLand' | 'isMdfcLand'>) =>
  deck.budgetDeck
    ? Math.max(0, deck.budgetDeck - st.price) / Math.max(1, openSpellSlots(st) + (card?.isLand || card?.isMdfcLand ? openLandBuys(st) : 0))
    : Infinity;

/**
 * The most one card can cost right now under the deck cap (feeds, Finish, Upgrade):
 * - a single-card ceiling: tuning.budget.ceilingShare of the money left, so it tightens as you spend
 *   ($15 on a fresh $100, $4.50 once $30 is left). Over the last few slots that share would be less than
 *   a fair split, so it never drops under ceilingEvenShares of one. Never over the same share of the whole
 *   budget, and your own per-card cap wins over all of it;
 * - and enough kept back for every other open nonland slot (tuning.budget.reservePerSlot each,
 *   or an even share of what's left once money is tight).
 * `credit` = money freed by a card leaving in the same move (swap, upgrade cut).
 */
export function maxCardPrice(deck: Deck, st: BudgetView, opts: { credit?: number; swap?: boolean; isLand?: boolean } = {}): number {
  if (!deck.budgetDeck) return Infinity;
  const B = tuning.budget;
  const left = deck.budgetDeck - st.price + (opts.credit ?? 0);
  const after = Math.max(0, openSpellSlots(st) - (opts.swap || opts.isLand ? 0 : 1));
  // Kept back per open slot: $0.75 when there's plenty; on small budgets 80% of an even share
  // (never under reserveFloor, the price of bulk commons), so a $15 deck can still take a $2-3 key
  // card while the feed leans hard on cheap cards (nearBudget + pacing). Never more than an even share.
  const even = Math.max(0, left / (after + 1));
  const perSlot = Math.min(even, B.reservePerSlot, Math.max(B.reserveFloor, even * B.reserveTightShare));
  const room = left - after * perSlot;
  if (deck.budgetCard) return room;
  // Lands split what's left with the other nonbasics still to come, as in evenShare.
  const split = Math.max(0, left) / (after + Math.max(1, opts.isLand ? openLandBuys(st) : 0));
  const ceiling = Math.max(B.ceilingShare * left, B.ceilingEvenShares * split);
  return Math.min(room, ceiling, B.ceilingShare * deck.budgetDeck);
}

/**
 * Why a card breaks the deck's budget caps, or null (what suggestion feeds hide).
 * A swap that doesn't raise the total is always fine, even in a deck that's already over.
 */
export function overBudget(card: Card, deck: Deck, st: BudgetView, credit = 0, swap = false): string | null {
  const p = priceOf(card);
  if (p == null || isBasicLand(card)) return null;
  if (deck.budgetCard && p > deck.budgetCard + 1e-9) return 'over card budget';
  if (deck.budgetDeck && p > credit && p > maxCardPrice(deck, st, { credit, swap, isLand: card.isLand }) + 1e-9) return 'over deck budget';
  return null;
}

/**
 * Soft pacing: 0..1, how much to push a pricey card down because spending is running ahead of
 * filling (e.g. 60% of the budget gone with 30% of the deck built). Cheap cards are never pushed.
 */
export function budgetPace(card: Card, deck: Deck, st: BudgetView): number {
  const p = priceOf(card);
  if (!deck.budgetDeck || !p) return 0;
  const B = tuning.budget;
  const ahead = st.price / deck.budgetDeck - st.size / 100;
  const even = evenShare(deck, st, card);
  if (ahead <= 0 || p <= even * B.paceFreeShares) return 0;
  return Math.min(1, ahead / B.paceFullAhead) * Math.min(1, p / (even * B.paceFullShares));
}

/** How a card's price sits in the deck budget, for the swipe screen's price tag (same bar as nearBudget). */
export function priceTone(card: Card, deck: Deck, st: BudgetView): 'pricey' | null {
  const p = priceOf(card);
  if (p == null || !deck.budgetDeck) return null;
  return p > evenShare(deck, st, card) * tuning.budget.priceyEvenShares || budgetPace(card, deck, st) > 0 ? 'pricey' : null;
}

/** The price tag on a swipe card (Swipe and Lands tabs). Budget decks only: undefined for the rest. */
export const priceTag = (card: Card, deck: Deck, st: BudgetView): { text: string; pricey: boolean } | undefined =>
  hasBudget(deck) ? { text: priceLabel(card), pricey: priceTone(card, deck, st) === 'pricey' } : undefined;

/** A short warning for adding a card by hand (search): only your actual caps; adds are allowed, just flagged. */
export function budgetWarning(card: Card, deck: Deck, deckPrice: number): string | null {
  const p = priceOf(card);
  if (p == null || isBasicLand(card)) return null;
  if (deck.budgetCard && p > deck.budgetCard + 1e-9) return `Over your ${money(deck.budgetCard, current, 0)} per-card cap`;
  if (deck.budgetDeck && deckPrice + p > deck.budgetDeck + 1e-9) return `Puts the deck over your ${money(deck.budgetDeck, current, 0)} budget`;
  return null;
}

/** Basic lands count as free toward the deck budget. */
export const isBasicLand = (card: Card) => /^Basic\b/.test(card.typeLine) || /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(card.name);

/** Total price of a deck's cards for the budget: commanders included, basics and maybeboard not. */
export const priceSum = (cards: { card: Card; qty: number }[]) =>
  cards.reduce((sum, { card, qty }) => sum + (isBasicLand(card) ? 0 : priceOf(card) || 0) * qty, 0);

/** Does this deck care about prices (any cap, or the bracket 1 "Under $1" rule)? */
export const hasBudget = (deck: Deck) => !!(deck.budgetCard || deck.budgetDeck || deck.concept?.rules.some((r) => r.key === 'cheap'));

export type BudgetPace = 'over' | 'ahead' | 'on' | 'room';

/** Where a deck with a deck budget stands: spend vs target, and spend share vs how much of the deck is built. */
export interface BudgetTrack {
  target: number;
  spent: number;
  left: number; // negative when over
  spentShare: number; // spent / target (can pass 1)
  filledShare: number; // cards in the deck / 100
  pace: BudgetPace;
  openSlots: number; // nonland slots still empty
  perSlot: number; // what's left per open nonland slot
}

export function budgetTrack(deck: Deck, st: BudgetView): BudgetTrack | null {
  if (!deck.budgetDeck) return null;
  const T = tuning.budget;
  const target = deck.budgetDeck;
  const spentShare = st.price / target;
  const filledShare = Math.min(1, st.size / 100);
  const gap = spentShare - filledShare;
  const pace: BudgetPace = st.price > target + 1e-9 ? 'over' : gap > T.trackAheadBy ? 'ahead' : gap < -T.trackRoomBy ? 'room' : 'on';
  const openSlots = openSpellSlots(st);
  return { target, spent: st.price, left: target - st.price, spentShare, filledShare, pace, openSlots, perSlot: openSlots ? Math.max(0, target - st.price) / openSlots : 0 };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** One plain line on the pace, for the tracker. */
export function budgetPaceLine(t: BudgetTrack, c: Currency = current): string {
  const share = `${pct(t.spentShare)} of the budget for ${pct(t.filledShare)} of the deck`;
  switch (t.pace) {
    case 'over': return `Over by ${money(-t.left, c)}.`;
    case 'ahead': return `Running ahead: ${share}. Leaning cheaper.`;
    case 'room': return `Plenty of room: ${share}.`;
    default: return `On pace: ${share}.`;
  }
}

/** The priciest cards counting toward the budget (basics and a skipped commander left out). */
export function priciest(deck: Deck, cards: Card[], n = 3): { card: Card; price: number }[] {
  const skip = deck.budgetSkipCommander ? new Set(deck.commanders) : null;
  return cards
    .filter((c) => !isBasicLand(c) && !skip?.has(c.name))
    .map((card) => ({ card, price: priceIn(deck, card) ?? 0 }))
    .filter((x) => x.price > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, n);
}
