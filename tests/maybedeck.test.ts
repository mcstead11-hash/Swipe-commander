import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { isStarPick } from '../src/engine/swipe';
import { card } from './fixtures';

describe('Maybe Deck moves', () => {
  it('moves a card in and out of the deck, takes the ★ off on the way to Maybe, and undo puts it all back', () => {
    seedCards([card('MD Cmdr', { identity: ['U'] }), card('Starry', { oracle: 'Create a 1/1 Treasure token.' }), card('Unsure', { oracle: 'Draw a card.' })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['MD Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['U'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const board = (n: string) => get().cards.find((c) => c.name === n)?.board;
    s.swipe('Starry', 'right', true);
    s.swipe('Unsure', 'up');
    expect(board('Unsure')).toBe('maybe');

    s.moveBoard('Unsure', 'main');
    expect(board('Unsure')).toBe('main');
    s.undo();
    expect(board('Unsure')).toBe('maybe');

    const vision = get().vision;
    s.moveBoard('Starry', 'maybe');
    expect(board('Starry')).toBe('maybe');
    expect(isStarPick(get(), 'Starry')).toBe(false);
    s.undo();
    expect(board('Starry')).toBe('main');
    expect(get().vision).toEqual(vision);
    expect(isStarPick(get(), 'Starry')).toBe(true);
  });
});
