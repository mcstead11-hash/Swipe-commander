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
