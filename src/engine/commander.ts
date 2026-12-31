import { deckFits } from './rulebreaker';
import type { Card, Color, Deck, DeckCard } from '../data/types';
import { cached, fitsIdentity, knownJunk } from '../data/cards';
import { commanderName, nicknameOf } from './deckName';
import { goalVision } from './goal';
import { formatBlock } from './pauper';

/** Changing the commander of a deck that's already started (Matt 2026-12-25), and the cards that stop fitting when you do. */

export const identityOf = (commanders: Card[]) => [...new Set(commanders.flatMap((c) => c.identity))] as Color[];

/**
 * Cards in the deck or Sideboard outside the commanders' colors. Maybe cards aren't counted: the feed already skips those.
 * Leave `commanders` out for the deck's own; nothing is flagged until those have loaded.
 */
export function offColor(deck: Pick<Deck, 'cards' | 'commanders' | 'ruleColor'>, commanders?: Card[]): DeckCard[] {
  const lead = commanders ?? deck.commanders.map((n) => cached(n));
  if (!lead.length || lead.some((c) => !c)) return [];
  const identity = identityOf(lead as Card[]);
  const names = new Set((lead as Card[]).map((c) => c.name));
  const asked = { ...deck, commanders: [...names] };
  return deck.cards.filter((dc) => {
    const c = dc.board !== 'maybe' && !names.has(dc.name) ? cached(dc.name) : undefined;
    return !!c && !deckFits(c, asked, identity);
  });
}

/** Entries on any board that aren't cards you can put in a deck (a meld pair's combined back, a sticker sheet), from an import or before they were filtered. */
export const notReal = (deck: Pick<Deck, 'cards' | 'commanders'>): DeckCard[] =>
  deck.cards.filter((dc) => !deck.commanders.includes(dc.name) && knownJunk(dc.name));

/** Does the deck's companion fit under these commanders? */
export function companionFits(deck: Pick<Deck, 'companion'>, commanders: Card[]): boolean {
  if (!deck.companion) return true;
  const c = cached(deck.companion);
  return !commanders.some((x) => x.name === deck.companion) && (!c || fitsIdentity(c, identityOf(commanders)));
}

/**
 * The deck under new commanders. Its cards stay, off-color ones included (they get flagged). A new commander leaves the
 * 99, an old one waits in Maybe if it still fits, and a companion that can't come along is taken off.
 */
export function withCommanders(d: Deck, next: Card[], pool: Card[] = []): Deck {
  const names = next.map((c) => c.name);
  const identity = identityOf(next);
  const cards = d.cards.filter((c) => !names.includes(c.name));
  for (const n of d.commanders) {
    const c = cached(n);
    if (!c || names.includes(n) || cards.some((x) => x.name === n) || !deckFits(c, { commanders: names, cards }, identity) || formatBlock(c, d)) continue;
    cards.push({ name: n, qty: 1, board: 'maybe', addedBy: 'swap' });
  }
  // A goal can lean on the commander ("copy my commander"). Only a changed reading is saved, so themes you turned off stay off.
  let vision = d.vision;
  if (vision?.goal) {
    const was = goalVision(vision.goal, pool, d.commanders), now = goalVision(vision.goal, pool, names);
    if (JSON.stringify(was) !== JSON.stringify(now)) vision = { ...vision, ...now };
  }
  return {
    ...d, commanders: names, name: nicknameOf(d) || commanderName(names), cards, vision,
    companion: companionFits(d, next) ? d.companion : undefined, ruleColor: undefined,
    challenge: d.challenge && { ...d.challenge, cheated: true }, // no longer what the wheels gave you
    pinned: undefined, directionDraft: undefined,
  };
}

/** Puts back what withCommanders changed, keeping anything else done to the deck since. */
export function undoCommanders(d: Deck, before: Deck, after: Deck): Deck {
  const key = (c: DeckCard) => c.board + ':' + c.name;
  const had = new Set(before.cards.map(key)), has = new Set(after.cards.map(key));
  const added = new Set(after.cards.map(key).filter((k) => !had.has(k)));
  const taken = before.cards.filter((c) => !has.has(key(c)));
  const cards = d.cards.filter((c) => !added.has(key(c)) && !before.commanders.includes(c.name));
  return {
    ...d, commanders: before.commanders, companion: before.companion, ruleColor: before.ruleColor, challenge: before.challenge,
    name: d.name === after.name ? before.name : d.name,
    vision: d.vision === after.vision ? before.vision : d.vision,
    cards: [...cards, ...taken.filter((t) => !cards.some((c) => key(c) === key(t)))],
    pinned: undefined, directionDraft: undefined,
  };
}
