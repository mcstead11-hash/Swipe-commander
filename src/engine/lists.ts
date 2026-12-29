import { deckFits } from './rulebreaker';
import type { Card, CardPackage } from '../data/types';
import { CARDS_LIST, COMMANDERS_LIST } from '../config/listIdeas';
import { canBeCommander, partnerKind } from '../data/cards';

/**
 * Lists: loose piles of cards or commanders to come back to, with no size, color or deck rules (Matt 2026-12-25).
 * Stored with packages (`list: true`), so they save, sync and drop into a deck the same way.
 */
export const listsOf = (packages: CardPackage[]) => packages.filter((p) => p.list);
export const bundlesOf = (packages: CardPackage[]) => packages.filter((p) => !p.list);

/** "1 card", "7 cards". */
export const cardCount = (n: number) => `${n} card${n === 1 ? '' : 's'}`;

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
  return cards.filter((c) => c.legalCommander && !canBeCommander(c) && deckFits(c, { commanders: commanders.map((x) => x.name) }, id));
}

/* ---------- Free Swipe's Saved, an ordinary list since 2026-12-25 (it was settings.freeSaved) ---------- */

/** The same id on every device, so their copies meet as one list. */
export const SAVED_ID = 'free-saved';
export const SAVED_NAME = 'Saved';
/** updatedAt of a Saved list just carried over: older than any real edit, so carrying over late never beats newer changes. */
const CARRIED = 1;

/** Moves cards from the old Saved pile onto the Saved list, making it if needed. Same array back when there's nothing to move. */
export function carrySaved(packages: CardPackage[], old: string[] | undefined): CardPackage[] {
  if (!old?.length) return packages;
  const list = packages.find((p) => p.id === SAVED_ID);
  if (!list) return [...packages, { id: SAVED_ID, name: SAVED_NAME, cards: [...new Set(old)], updatedAt: CARRIED, list: true }];
  const more = old.filter((n) => !list.cards.includes(n));
  return more.length ? packages.map((p) => (p === list ? { ...list, cards: [...list.cards, ...new Set(more)] } : p)) : packages;
}

/** Two devices' copies of one list or package: the newer wins. Saved piles that were just carried over are joined instead, so no card is lost. */
export function newerPackage(a: CardPackage, b: CardPackage): CardPackage {
  const [top, low] = b.updatedAt > a.updatedAt ? [b, a] : [a, b];
  if (a.id !== SAVED_ID || low.updatedAt !== CARRIED) return top;
  const more = low.cards.filter((n) => !top.cards.includes(n));
  return more.length ? { ...top, cards: [...top.cards, ...more], updatedAt: top.updatedAt === CARRIED ? CARRIED : Date.now() } : top;
}

/** Filled lists and the sample package the app used to hand out, never changed since. Nobody gets new ones (Matt 2026-12-25). */
export const untouched = (p: CardPackage) => !p.updatedAt && (p.id === 'starter-rocks' || p.id.startsWith('template-'));

/* ---------- Hold a swipe card: the menu of lists (ui/HoldMenu.tsx) ---------- */

export interface HoldRow { kind: 'list' | 'more'; name: string; id?: string; /** The card is already on it. */ on?: boolean }

/** How many lists get a bubble; the rest are behind More Lists. */
const HOLD_LISTS = 5;

/**
 * The lists you used last, by name so each keeps its place, then New List (or More Lists). None used yet: ones to start with.
 * Lists the app filled for you that you haven't changed wait behind More Lists.
 */
export function holdRows(packages: CardPackage[], card: Card): HoldRow[] {
  const lists = listsOf(packages);
  const used = lists.filter((l) => !untouched(l));
  const row = (l: CardPackage): HoldRow => ({ kind: 'list', name: l.name, id: l.id, on: l.cards.includes(card.name) });
  if (!used.length) {
    const start = [...(leads(card) ? [COMMANDERS_LIST] : []), CARDS_LIST];
    return [...start.map((name): HoldRow => { const l = lists.find((x) => x.name === name); return l ? row(l) : { kind: 'list', name }; }), { kind: 'more', name: lists.length ? 'More Lists' : 'New List' }];
  }
  const shown = used.slice(0, HOLD_LISTS).sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  return [...shown.map(row), { kind: 'more', name: lists.length > shown.length ? 'More Lists' : 'New List' }];
}

/** Bubble sizes in px: radius, how far out the two rings sit, closest two centers get, screen margin, and how near counts as on it. */
export const HOLD = { r: 44, rings: [124, 218], step: 45, apart: 94, edge: 6, reach: 56 };
export interface Spot { x: number; y: number }

/**
 * Where the bubbles go: an even fan above the finger, leaned away from the screen's edge. When a whole fan won't fit:
 * straight up first, then the sides, then a second ring out, and below (under your hand) last. Always fully on screen,
 * read left to right. A tight corner of a tiny screen can return fewer than asked.
 */
export function holdSpots(x: number, y: number, count: number, vw: number, vh: number): Spot[] {
  const pad = HOLD.r + HOLD.edge;
  const on = (s: Spot) => s.x >= pad && s.x <= vw - pad && s.y >= pad && s.y <= vh - pad;
  const point = (R: number, a: number): Spot => ({ x: x + R * Math.sin((a * Math.PI) / 180), y: y - R * Math.cos((a * Math.PI) / 180) });
  for (let lean = 0; lean <= 90; lean += 5) for (const side of [-1, 1]) {
    const fan = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * HOLD.step + lean * side);
    if (fan.some((a) => Math.abs(a) > 115)) continue;
    const spots = fan.map((a) => point(HOLD.rings[0], a));
    if (spots.every(on)) return spots;
  }
  const tries: (Spot & { a: number; cost: number })[] = [];
  HOLD.rings.forEach((R, ring) => {
    for (let a = -180; a < 180; a += 5) {
      const s = point(R, a);
      if (!on(s)) continue;
      const off = Math.abs(a);
      tries.push({ ...s, a, cost: (off > 110 ? 400 : ring ? 120 : 0) + ring + off });
    }
  });
  tries.sort((p, q) => p.cost - q.cost || p.a - q.a);
  const out: typeof tries = [];
  for (const t of tries) {
    if (out.length >= count) break;
    if (out.every((o) => Math.hypot(o.x - t.x, o.y - t.y) >= HOLD.apart)) out.push(t);
  }
  return out.sort((p, q) => p.x - q.x || p.y - q.y).map((t) => ({ x: t.x, y: t.y }));
}

/** The bubble the finger is on (the nearest one in reach), or -1. */
export function spotAt(spots: Spot[], x: number, y: number): number {
  let best = -1, near = HOLD.reach;
  spots.forEach((s, i) => { const d = Math.hypot(s.x - x, s.y - y); if (d <= near) { near = d; best = i; } });
  return best;
}
