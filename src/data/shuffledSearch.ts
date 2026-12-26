import { shuffle } from '../engine/playtest';
import { syntaxSearch } from './cards';

type Found = Awaited<ReturnType<typeof syntaxSearch>>;

/** Scryfall's search page size. */
const PAGE = 175;
/** Pages mixed together each time, so a run of cards never comes from one stretch of the alphabet. */
const MIX = 2;

/**
 * A search in random order. Scryfall has no random sort, so this takes its pages in a random order
 * and shuffles the cards. Pages are sorted by name, which says nothing about how good or popular a
 * card is. Every match comes up once. Each call to the returned function gives the next batch.
 */
export function shuffledSearch(q: string, scope: string, rand: () => number = Math.random): () => Promise<Found> {
  let first: Found | undefined; // page 1 tells how many pages there are; its cards wait for their turn
  let left: number[] = [];
  const get = (page: number) => (page === 1 && first ? Promise.resolve(first) : syntaxSearch(q, scope, page, { order: 'name' }));
  return async () => {
    if (!first) {
      const r = await get(1);
      if (r.error || !r.total) return r;
      first = r;
      left = shuffle(Array.from({ length: r.more ? Math.ceil(r.total / PAGE) : 1 }, (_, n) => n + 1), rand);
    }
    const pages = left.splice(0, MIX);
    const got = await Promise.all(pages.map(get));
    const failed = pages.filter((_, n) => got[n].error);
    left.push(...failed); // asked again later
    const { total, warning } = first;
    if (pages.length && failed.length === pages.length) return { cards: [], total, error: got[0].error };
    return { cards: shuffle(got.flatMap((r) => r.cards), rand), total, more: left.length > 0, warning };
  };
}
