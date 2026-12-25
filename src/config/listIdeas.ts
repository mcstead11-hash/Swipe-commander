/**
 * List names to tap on the Lists screen (Matt 2026-12-25: suggest the names, let people fill them themselves).
 * Tapping one makes the list, empty, and opens Free Swipe saving to it. `q` is the search it starts on; without
 * one it opens on the search form, for names only you can decide what belongs under.
 */
export interface ListIdea { name: string; q?: string }

export const COMMANDERS_LIST = 'Commanders to Try';
export const CARDS_LIST = 'Interesting Cards';
export const LIST_IDEAS: ListIdea[] = [
  { name: 'Mana Rocks', q: 'Mana rocks' },
  { name: 'Card Draw', q: 'Card draw' },
  { name: 'Removal', q: 'Removal' },
  { name: COMMANDERS_LIST, q: 'is:commander' },
  { name: 'Hidden Treasures' },
  { name: CARDS_LIST },
];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The ideas you don't have a list for yet. */
export const ideasLeft = (names: string[]) => LIST_IDEAS.filter((i) => !names.some((n) => same(n, i.name)));
/** What to swipe for a list with this name. */
export const ideaSearch = (name: string) => LIST_IDEAS.find((i) => same(i.name, name))?.q;
