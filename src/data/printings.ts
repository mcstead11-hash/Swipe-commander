import type { Deck, Printing } from './types';

/**
 * Chosen printings (Matt 2026-12-24): a deck can hold the exact version of a card you want to see or own
 * (deck.printings, by card name). It sets that card's picture, price and export line in that deck only.
 * Cards you never chose a printing for keep Scryfall's default picture and their cheapest paper price.
 *
 * This file is only the lookup, with no imports from the card database, so cards.ts can read it.
 * Searching for printings is in printSearch.ts.
 */

type PrintDeck = Pick<Deck, 'commanders' | 'cards' | 'companion' | 'printings'>;

/** The deck on screen: its choices are what shown() and priceOf() use. Unset on screens that aren't about one deck. */
let onScreen: PrintDeck | undefined;
export const setPrintDeck = (d: PrintDeck | undefined) => { onScreen = d; };

/** Same card, also when a pasted list named a double-faced card by its front only. */
const front = (n: string) => n.split(' // ')[0];
const same = (a: string | undefined, b: string) => a === b || (!!a && front(a) === front(b));

export const inDeck = (d: PrintDeck, name: string) =>
  d.commanders.some((n) => same(n, name)) || same(d.companion, name) || d.cards.some((c) => same(c.name, name));

/**
 * The printing chosen for a card in a deck, or null. A choice for a card that has since left the deck is
 * kept (undo, or adding it again, brings it back) but does nothing meanwhile, so feeds and budget checks
 * see the card at its normal price.
 */
export function pickFor(d: PrintDeck | undefined, name: string): Printing | null {
  if (!d?.printings) return null;
  const p = d.printings[name] ?? Object.entries(d.printings).find(([n]) => same(n, name))?.[1];
  return p && inDeck(d, name) ? p : null;
}

/** The printing chosen for a card in the deck on screen. */
export const shownPick = (name: string) => pickFor(onScreen, name);
/** Is this card in the deck on screen (so a printing can be chosen for it)? */
export const canPick = (name: string) => !!onScreen && inDeck(onScreen, name);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isPrintId = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);

/** Scryfall's picture addresses for a printing, from its id alone (shared decks carry only ids). */
export const imagesOf = (id: string, faces = 1) =>
  (faces > 1 ? ['front', 'back'] : ['front']).map((f) => `https://cards.scryfall.io/normal/${f}/${id[0]}/${id[1]}/${id}.jpg`);

/** "Commander 2021 #263" */
export const printLabel = (p: Pick<Printing, 'set' | 'setName' | 'number'>) =>
  `${p.setName || p.set.toUpperCase()}${p.number ? ` #${p.number}` : ''}`;
