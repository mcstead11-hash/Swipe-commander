import type { Card, Currency } from './types';
import { kvGet, kvGetMany, kvSetMany } from './cache';
import { norm } from './cards';

/**
 * Card price history: each time a card's cheapest paper price is looked up (about weekly, see
 * refreshLowPrices) the price is saved on this device, so the card sheet can show how it moved.
 * Scryfall has no history of its own, so this starts from the first lookup.
 */
export type PriceRow = [day: string, usd: number | null, eur: number | null];
const KEY = (name: string) => 'ph:' + norm(name);
const MAX = 60;

/** Adds today's prices to each card's history (same-day rows are replaced, unchanged prices skipped). */
export function addRow(rows: PriceRow[] | undefined, row: PriceRow): PriceRow[] {
  const list = rows ? [...rows] : [];
  const last = list[list.length - 1];
  if (last && last[0] === row[0]) list.pop();
  else if (last && last[1] === row[1] && last[2] === row[2]) return list;
  return [...list, row].slice(-MAX);
}

export async function recordPrices(cards: Card[], now = Date.now()): Promise<void> {
  const day = new Date(now).toISOString().slice(0, 10);
  const list = cards.filter((c) => c.priceUsd != null || c.priceEur != null);
  if (!list.length) return;
  try {
    const old = await kvGetMany<PriceRow[]>('meta', list.map((c) => KEY(c.name)));
    await kvSetMany('meta', list.map((c, i) => [KEY(c.name), addRow(old[i], [day, c.priceUsd ?? null, c.priceEur ?? null])] as [string, unknown]));
  } catch { /* private mode / storage full: history is a nice-to-have */ }
}

export async function priceHistory(name: string): Promise<PriceRow[]> {
  try { return (await kvGet<PriceRow[]>('meta', KEY(name))) || []; } catch { return []; }
}

/** The earliest saved price in this currency, if it differs from `now` (the price shown): "was $X on <day>". No price now, no move. */
export function priceMove(rows: PriceRow[], cur: Currency, now: number | null): { was: number; day: string; now: number } | null {
  const i = cur === 'eur' ? 2 : 1;
  const pts = rows.filter((r) => r[i] != null);
  if (now == null || !pts.length) return null;
  const first = pts[0];
  if (first[i] === now) return null;
  return { was: first[i] as number, day: first[0], now };
}
