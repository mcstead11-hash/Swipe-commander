import { LATEST_CHANGE } from '../content/changes';

/**
 * Dot on the Profile button when What's New has an entry this person hasn't opened.
 * Brand-new visitors (no decks yet) get no dot: everything is new to them.
 */
export function hasNews(newsSeen: string | undefined, deckCount: number, latest = LATEST_CHANGE): boolean {
  if (deckCount === 0) return false;
  return (newsSeen ?? '') < latest;
}
