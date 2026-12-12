import { describe, it, expect } from 'vitest';
import { homeLists } from '../src/ui/Home';
import type { Deck } from '../src/data/types';

const deck = (id: string, updatedAt: number, size: number): Deck => ({
  id, name: id, commanders: ['C'], bracket: 3, createdAt: 1, updatedAt,
  cards: size > 1 ? [{ name: 'Forest', qty: size - 1, board: 'main' }] : [],
} as unknown as Deck);

describe('Home deck lists', () => {
  it('puts the latest-changed unfinished deck in the resume card and lists the rest once, newest first', () => {
    const decks = [deck('a', 10, 100), deck('b', 70, 40), deck('c', 30, 100), deck('d', 60, 20), deck('e', 80, 100), deck('f', 40, 5)];
    const { resume, building, finished } = homeLists(decks);
    expect(resume?.d.id).toBe('b');
    expect(building.map((x) => x.d.id)).toEqual(['d', 'f']);
    expect(finished.map((x) => x.d.id)).toEqual(['e', 'c', 'a']);
  });
  it('has no resume card when every deck is finished', () => {
    const { resume, building, finished } = homeLists([deck('a', 1, 100), deck('b', 2, 101)]);
    expect(resume).toBeUndefined();
    expect(building).toEqual([]);
    expect(finished.map((x) => x.d.id)).toEqual(['b', 'a']);
  });
});
