import type { Card, CardPackage } from '../data/types';
import { canBeCommander, fitsIdentity, partnerKind } from '../data/cards';

/**
 * Lists: loose piles of cards or commanders to come back to, with no size, color or deck rules (Matt 2026-12-25).
 * Stored with packages (`list: true`), so they save, sync and drop into a deck the same way.
 */
export const listsOf = (packages: CardPackage[]) => packages.filter((p) => p.list);
export const bundlesOf = (packages: CardPackage[]) => packages.filter((p) => !p.list);

/** Newest first, no repeats. */
export const withCards = (cards: string[], add: string[]) => [...new Set([...add, ...cards])];
export const withoutCards = (cards: string[], drop: string[]) => cards.filter((n) => !drop.includes(n));

/** Can lead a regular Commander deck. */
export const leads = (c: Card) => c.legalCommander && canBeCommander(c);

/** Can these two be commanders together? Same pairs the partner search offers (data/cards.ts partnerKind). */
export function pairs(a: Card, b: Card): boolean {
  if (a.name === b.name) return false;
  const x = partnerKind(a), y = partnerKind(b);
  if (!x || !y) return false;
  if (x.kind === 'partnerWith' || y.kind === 'partnerWith') return x.name === b.name && y.name === a.name;
  if (x.kind === 'partnerGroup') return y.kind === 'partnerGroup' && x.label === y.label;
  const other: Record<string, string> = { partner: 'partner', friends: 'friends', background: 'chooser', chooser: 'background', doctor: 'companionOfDoctor', companionOfDoctor: 'doctor' };
  return other[x.kind] === y.kind;
}

/** A list's cards that could go in a deck with these commanders. Other commanders on it are ideas for other decks, so they stay out. */
export function bringable(cards: Card[], commanders: Card[]): Card[] {
  const id = [...new Set(commanders.flatMap((c) => c.identity))];
  return cards.filter((c) => c.legalCommander && !canBeCommander(c) && fitsIdentity(c, id));
}

/** One-tap names for a first list. */
export const STARTER_LISTS = { commanders: 'Commanders to Try', cards: 'Interesting Cards' };

/* ---------- Hold a swipe card: the menu of lists (ui/HoldMenu.tsx) ---------- */

export interface HoldRow { kind: 'list' | 'more'; name: string; id?: string; /** The card is already on it. */ on?: boolean }

/** Your lists, latest used first, nearest the finger. No lists yet: ones to start with. Last row makes a new one. */
export function holdRows(packages: CardPackage[], card: Card): HoldRow[] {
  const lists: HoldRow[] = listsOf(packages).map((l) => ({ kind: 'list', name: l.name, id: l.id, on: l.cards.includes(card.name) }));
  if (!lists.length) for (const name of [...(leads(card) ? [STARTER_LISTS.commanders] : []), STARTER_LISTS.cards]) lists.push({ kind: 'list', name });
  return [...lists, { kind: 'more', name: 'New List' }];
}

export const HOLD = { row: 52, title: 30, gap: 40, edge: 8, width: 270, side: 28 };
export interface HoldLayout { left: number; top: number; width: number; above: boolean; rows: number }

/** Where the menu goes: beside the finger (never under it), above unless more of it fits below. Shows only as many rows as fit. */
export function holdLayout(x: number, y: number, count: number, vw: number, vh: number): HoldLayout {
  const fit = (room: number) => Math.min(count, Math.max(2, Math.floor((room - HOLD.gap - HOLD.edge - HOLD.title) / HOLD.row)));
  const up = fit(y), down = fit(vh - y);
  const above = up >= down;
  const rows = above ? up : down;
  const height = rows * HOLD.row + HOLD.title;
  const width = Math.min(HOLD.width, vw - 2 * HOLD.edge);
  const left = Math.max(HOLD.edge, Math.min(vw - width - HOLD.edge, x - width / 2));
  return { left, width, above, rows, top: above ? y - HOLD.gap - height : y + HOLD.gap };
}

/** The row under the finger (0 = nearest where it was held), or -1. A little slack at the sides. */
export function rowAt(l: HoldLayout, x: number, y: number): number {
  if (x < l.left - HOLD.side || x > l.left + l.width + HOLD.side) return -1;
  const from = l.above ? l.top + HOLD.title + l.rows * HOLD.row - y : y - l.top - HOLD.title;
  const i = Math.floor(from / HOLD.row);
  return from >= 0 && i < l.rows ? i : -1;
}
