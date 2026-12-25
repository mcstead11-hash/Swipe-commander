import type { Deck } from '../data/types';
import { accounts } from '../config/accounts';

/**
 * Finished decks publish themselves (Matt 2026-12-24): a deck built here goes into Browse, under its owner's
 * @username, when it reaches 100 cards, unless it's set to Private. The reveal says so first and nothing is sent
 * until it closes. Decks finished before this existed are never touched. ui/autoPublish.ts does the network part.
 */

/** Mostly the owner's own picks. A pasted, linked or forked list isn't, until most of it has been replaced. */
export function builtHere(deck: Pick<Deck, 'cards'>): boolean {
  let all = 0, brought = 0;
  for (const c of deck.cards) {
    if (c.board !== 'main') continue;
    all += c.qty;
    if (c.addedBy === 'import') brought += c.qty;
  }
  return brought * 2 <= all;
}

/** Would finishing this deck put it in Browse (given an account that can publish)? */
export const publishesOnFinish = (deck: Deck): boolean =>
  accounts.publicDecks && accounts.autoPublish && !deck.private && !deck.published && builtHere(deck);

/** On its way to Browse without its owner doing anything: waiting to be sent, or it will be once finished. */
export const headedToBrowse = (deck: Deck, size: number, waiting = false): boolean =>
  !deck.private && !deck.published && (waiting || (deck.mode === 'build' && !deck.revealSeen && size < 100 && publishesOnFinish(deck)));

/* ---------- waiting list: on this device only, so another device can't act on an old copy ---------- */

/** publish = waiting to go in Browse (shown = its owner has seen the heads-up); unlist = a deleted deck to take out. */
export interface Waiting { uid: string; what: 'publish' | 'unlist'; shown?: boolean }
const KEY = 'sf-publish-waiting';

export function waitingDecks(): Record<string, Waiting> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
export function setWaiting(deckId: string, w: Waiting | undefined) {
  const all = waitingDecks();
  if (w) all[deckId] = w; else delete all[deckId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: stays unpublished */ }
}
export const waitingToPublish = (deckId: string) => waitingDecks()[deckId]?.what === 'publish';
