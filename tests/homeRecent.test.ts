import { describe, it, expect } from 'vitest';
import { homeGroups } from '../src/ui/Home';
import type { Deck } from '../src/data/types';

const deck = (id: string, updatedAt: number, size: number): Deck => ({
  id, name: id, commanders: ['C'], bracket: 3, createdAt: 1, updatedAt,
  cards: size > 1 ? [{ name: 'Forest', qty: size - 1, board: 'main' }] : [],
} as unknown as Deck);

describe('Home recent decks', () => {
  it('pins the 5 latest-changed decks on top and keeps them out of the groups', () => {
    const decks = [deck('a', 10, 100), deck('b', 70, 40), deck('c', 30, 100), deck('d', 60, 20), deck('e', 50, 100), deck('f', 40, 5), deck('g', 20, 60)];
    const { recent, active, finished } = homeGroups(decks);
    expect(recent.map((x) => x.d.id)).toEqual(['b', 'd', 'e', 'f', 'c']);
    expect(active.map((x) => x.d.id)).toEqual(['g']);
    expect(finished.map((x) => x.d.id)).toEqual(['a']);
  });
  it('shows every deck in Recent when there are 5 or fewer', () => {
    const { recent, active, finished } = homeGroups([deck('a', 1, 100), deck('b', 2, 10)]);
    expect(recent.map((x) => x.d.id)).toEqual(['b', 'a']);
    expect(active).toEqual([]); expect(finished).toEqual([]);
  });
});
