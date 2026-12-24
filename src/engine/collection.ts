import type { Currency, Deck } from '../data/types';
import { cached, isBasic, norm } from '../data/cards';
import { missingCards, type BuyLine } from './monetization';
import { priceIn, isBasicLand } from './budget';

/** Owned vs missing for a deck's 100 (commanders in, Sideboard / Maybe / basics out). Copies count once per name. */
export interface Ownership { total: number; owned: number; missing: (BuyLine & { price: number | null })[]; missingCost: number }

export const ownedSet = (collection: string[]) => new Set(collection.map(norm));

export function ownership(deck: Pick<Deck, 'commanders' | 'cards' | 'printings'>, collection: string[], cur?: Currency): Ownership {
  const lines = missingCards(deck, collection);
  let total = 0;
  for (const n of deck.commanders) if (!isBasic(n)) total++;
  for (const dc of deck.cards) if (dc.board === 'main' && !deck.commanders.includes(dc.name) && !isBasic(dc.name)) total += dc.qty;
  const missing = lines.map((l) => {
    const c = cached(l.name);
    return { ...l, price: c ? (isBasicLand(c) ? 0 : priceIn(deck, c, cur)) : null };
  }).sort((a, b) => (b.price ?? 0) - (a.price ?? 0) || a.name.localeCompare(b.name));
  const missQty = missing.reduce((n, l) => n + l.qty, 0);
  return { total, owned: total - missQty, missing, missingCost: missing.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0) };
}

/** Whether a deck card is owned (basics always are). */
export const owns = (owned: Set<string>, name: string) => isBasic(name) || owned.has(norm(name));

/** Plain "1 Card" lines for a shopping list (copy, not a store link: buy links go through engine/monetization). */
export const missingText = (o: Ownership) => o.missing.map((l) => `${l.qty} ${l.name}`).join('\n');

/* ---------- deck value over time ---------- */

export interface PricePoint { d: string; v: number; c: Currency }
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const MAX_POINTS = 180;

/** Adds today's deck value (replacing an earlier one from today). Returns the same log when nothing changed. */
export function notePoint(log: PricePoint[] | undefined, v: number, c: Currency, now = Date.now()): PricePoint[] | undefined {
  if (!(v > 0)) return log;
  const d = dayKey(now);
  const val = Math.round(v * 100) / 100;
  const list = log || [];
  const last = list[list.length - 1];
  if (last && last.d === d && last.c === c && last.v === val) return log;
  // Days where the value didn't move aren't worth a point: keep the first and the latest of a flat run.
  const prev = list[list.length - 2];
  const base = last?.d === d ? list.slice(0, -1) : last && prev && last.c === c && prev.c === c && last.v === val && prev.v === val ? list.slice(0, -1) : list;
  return [...base, { d, v: val, c }].slice(-MAX_POINTS);
}

/** Change since the first point in the same currency (null with under 2 points). */
export function valueChange(log: PricePoint[] | undefined, c: Currency): { from: PricePoint; to: PricePoint; diff: number } | null {
  const pts = (log || []).filter((p) => p.c === c);
  if (pts.length < 2) return null;
  const from = pts[0], to = pts[pts.length - 1];
  return { from, to, diff: Math.round((to.v - from.v) * 100) / 100 };
}

