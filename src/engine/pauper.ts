import type { Card, Deck } from '../data/types';
import { pickFor } from '../data/printings';
import { cached, frontFace, isBasic, isJunk, norm, pdhPrintOf, search } from '../data/cards';

/**
 * Pauper Commander (PDH), by the PDH Home Base rules (pdhhomebase.com/rules):
 * - Commander: any creature, Vehicle or Spacecraft printed at uncommon (legendary or not);
 *   uncommon Backgrounds pair with a creature that chooses one; partner rules apply as printed.
 * - The 99: any card ever printed at common (paper or MTGO, not Arena), color identity as usual.
 * - Banned: Mystic Remora, Rhystic Study, cards banned in every format, Conspiracies, ante.
 * - 30 life, 16 commander damage. No Game Changers or brackets.
 *
 * Scryfall tracks all of it: `f:paupercommander` (legalities.paupercommander === 'legal') is the 99,
 * banlist included, and `is:paupercommander` is the commanders. Its legal value only covers the 99:
 * an uncommon-only commander reads "not_legal", so commanders are checked with the search.
 */

export const isPauper = (deck?: Pick<Deck, 'format'> | null) => deck?.format === 'pauper';

/** Scryfall filter for cards a deck may run. */
export const formatQuery = (deck?: Pick<Deck, 'format'> | null) => (isPauper(deck) ? 'f:paupercommander' : 'f:commander');

/** Scryfall filter for who can be the commander. */
export const commanderQueryFor = (pauper: boolean) => (pauper ? 'is:paupercommander' : 'is:commander');

/**
 * Legal in a PDH 99 (printed at common, not banned). Cards cached before the app stored PDH
 * legality fall back to their rarity (refreshed with the next price refresh).
 */
export function legalInPauper(c: Card): boolean {
  if (isJunk(c)) return false;
  if (isBasic(c.name)) return true;
  if (c.legalPauper !== undefined) return c.legalPauper;
  return c.rarity === 'common' && c.legalCommander;
}

/** Why a card can't go in this deck's 99 by format, or null. */
export function formatBlock(c: Card, deck?: Pick<Deck, 'format'> | null): string | null {
  if (!isPauper(deck)) return null;
  return legalInPauper(c) ? null : 'Not printed at common, so not legal in Pauper Commander';
}

/** Can this card lead a Pauper Commander deck? Asks Scryfall (cached a day); null when it couldn't be checked. */
export async function isPauperCommander(name: string): Promise<boolean | null> {
  try {
    const hits = await search(`${commanderQueryFor(true)} !"${frontFace(name).replace(/"/g, '')}"`, 1);
    return hits.some((c) => norm(c.name) === norm(name) || norm(frontFace(c.name)) === norm(frontFace(name)));
  } catch {
    return null;
  }
}

/**
 * For exports: the printing you chose for each card, else its PDH printing in Pauper decks (common, uncommon
 * for commanders). Undefined when there's nothing to say, so the deck site picks its own default.
 */
export function exportPrinting(deck?: Pick<Deck, 'format' | 'commanders' | 'cards' | 'companion' | 'printings'> | null) {
  if (!deck || (!isPauper(deck) && !deck.printings)) return undefined;
  return (name: string, asCommander: boolean) => {
    const pick = pickFor(deck, name);
    if (pick || !isPauper(deck)) return pick;
    const c = cached(name);
    return c ? pdhPrintOf(c, asCommander) : undefined;
  };
}

/** Short label for pills and headers. */
export const PAUPER_LABEL = 'Pauper';

/**
 * Does an imported list read as a Pauper Commander deck? Every nonland-basic card we could look up
 * is PDH-legal, and we found nearly all of them (a few unknown names don't decide it either way).
 */
export function looksPauper(cards: Card[], listed: number): boolean {
  const known = cards.filter((c) => !isBasic(c.name));
  if (!known.length || cards.length < listed * 0.9) return false;
  return known.every(legalInPauper);
}
