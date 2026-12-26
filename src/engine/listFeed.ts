import { tuning } from '../config/tuning';
import type { Card, CardPackage, Deck } from '../data/types';
import { cached, isBasic } from '../data/cards';
import { bringable, listsOf } from './lists';
import { isResurfaced } from './resurface';
import { excluded } from './score';
import type { DeckStats } from './stats';

/**
 * The list a deck's commander came from (Matt 2026-12-26): its other cards that fit come up in the swipe feed now and
 * then, with nothing to turn on. Read live, so cards added to the list later count too. tuning.listFeed.
 */
export const startedFrom = (deck: Deck, packages: CardPackage[]): CardPackage | undefined =>
  deck.fromList ? listsOf(packages).find((l) => l.id === deck.fromList) : undefined;

/**
 * Cards from that list still waiting for a first look, in list order: lands for the Lands tab, everything else for the
 * main feed. Once you've swiped, cut or moved one it's an ordinary card. The deck's rules (colors, budget, your own) apply.
 */
export function listedCards(deck: Deck, packages: CardPackage[], stats: DeckStats, identity: string[], lands = false): Card[] {
  const list = startedFrom(deck, packages);
  if (!list || deck.mode !== 'build') return [];
  const known = (names: string[]) => names.map((n) => cached(n)).filter((c): c is Card => !!c);
  const seen = new Set(deck.history.flatMap((a) => (a.kind === 'swipe' || a.kind === 'cut' || a.kind === 'remove' || a.kind === 'board' ? [a.name] : [])));
  return bringable(known(list.cards), known(deck.commanders)).filter((c) => c.isLand === lands && !isBasic(c.name)
    && !seen.has(c.name) && !isResurfaced(deck, c.name) && !excluded(c, deck, stats, identity));
}

/** Is the card at this swipe position one from the list? Rolled per deck, so two decks from one list don't run alike. */
export function listTurn(deck: Deck, at: number): boolean {
  const L = tuning.listFeed;
  if (at < L.after) return false;
  let h = 2166136261;
  for (const ch of `${deck.id}:${at}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 < L.share;
}
