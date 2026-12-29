import { basicColors } from './rulebreaker';
import { tuning } from '../config/tuning';
import type { Card, Color, Deck, DeckAction, DeckCard } from '../data/types';
import { cached } from '../data/cards';
import { deckStats, landTarget } from './stats';
import { basicPips } from './finish';
import { isBasicLand } from './budget';

/**
 * Auto-cut a basic (Matt 2026-12-07): when a nonbasic land or a spell // land MDFC goes into a deck that is
 * already at its land target, one basic comes out so the land count holds. Which one is pip weighted: each
 * color's source target is its share of the deck's pips (commander pips weigh more) times the land target,
 * floored like Finish's basics split; the basic whose color has the most sources over its target goes.
 * A color you cast keeps at least tuning.finish.basics.minEach basics. `deck` already holds the new land.
 */
export function basicToCut(deck: Deck, added: Card, identity: Color[]): string | undefined {
  const A = tuning.lands.autoCutBasics;
  if (!A.on || isBasicLand(added) || !(added.isLand || added.isMdfcLand)) return;
  if (!deck.cards.some((c) => c.board === 'main' && c.name === added.name)) return;
  const stats = deckStats(deck);
  const target = landTarget(stats);
  if (stats.lands <= target + 1e-9) return;
  const B = tuning.finish.basics;
  const pips = basicPips(stats, deck.commanders);
  identity = basicColors(deck, identity);
  const colors = (identity.length ? identity : (['W', 'U', 'B', 'R', 'G'] as Color[]).filter((c) => (pips[c] || 0) > 0));
  const totalPips = colors.reduce((s, c) => s + (pips[c] || 0), 0);
  const casts = (c: string) => (totalPips ? (pips[c] || 0) > 0 : colors.includes(c as Color));
  const sourceTarget = (c: string) => {
    if (!colors.includes(c as Color)) return 0;
    if (!totalPips) return target / colors.length;
    return (pips[c] || 0) > 0 ? Math.max(B.minSources, ((pips[c] || 0) / totalPips) * target) : B.minSourcesNoPips;
  };
  const basics = deck.cards
    .filter((c) => c.board === 'main' && c.qty > 0)
    .map((dc) => ({ dc, card: cached(dc.name) }))
    .filter((x): x is { dc: DeckCard; card: Card } => !!x.card && isBasicLand(x.card));
  // Basics per color (Snow-Covered and plain together), for the per-color minimum.
  const colorOf = (card: Card) => card.producedMana.filter((m) => 'WUBRG'.includes(m));
  const perColor: Record<string, number> = {};
  for (const { dc, card } of basics) for (const m of colorOf(card)) perColor[m] = (perColor[m] || 0) + dc.qty;
  let best: { name: string; surplus: number; qty: number } | undefined;
  for (const { dc, card } of basics) {
    const cols = colorOf(card);
    // Wastes (or a basic of a color the deck doesn't cast) goes first.
    const surplus = !cols.length ? (identity.length ? Infinity : 0) : Math.min(...cols.map((m) => (stats.sources[m] || 0) - sourceTarget(m)));
    const keep = cols.some((m) => casts(m) && (perColor[m] || 0) <= B.minEach);
    if (keep) continue;
    if (!best || surplus > best.surplus + 1e-9 || (Math.abs(surplus - best.surplus) <= 1e-9 && dc.qty > best.qty)) best = { name: dc.name, surplus, qty: dc.qty };
  }
  return best?.name;
}

/**
 * Applies the auto-cut to a deck whose last history entry is the add (swipe or search add): takes one copy of
 * the chosen basic out and records it on that entry (`basicCut`) so Undo puts it back.
 */
export function autoCutBasic(deck: Deck, added: Card | undefined, identity: Color[]): { deck: Deck; cut?: string } {
  if (!added) return { deck };
  const name = basicToCut(deck, added, identity);
  const last = deck.history[deck.history.length - 1];
  if (!name || !last || (last.kind !== 'swipe' && last.kind !== 'add')) return { deck };
  const before = deck.cards.find((c) => c.name === name && c.board === 'main')!;
  const cards = before.qty > 1 ? deck.cards.map((c) => (c === before ? { ...c, qty: c.qty - 1 } : c)) : deck.cards.filter((c) => c !== before);
  const action = { ...last, basicCut: before } as DeckAction;
  return { deck: { ...deck, cards, history: [...deck.history.slice(0, -1), action] }, cut: name };
}

/** Undo half: puts the auto-cut basic back as it was. */
export function restoreBasic(cards: DeckCard[], before: DeckCard): DeckCard[] {
  const i = cards.findIndex((c) => c.name === before.name && c.board === 'main');
  return i >= 0 ? cards.map((c, j) => (j === i ? before : c)) : [...cards, before];
}

/** The quiet note shown after an auto-cut. */
export const basicCutNote = (name: string) => `Swapped out ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} to keep your land count`;
