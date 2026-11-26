import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { skipState } from '../src/engine/score';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

describe('undo reverses definitely yes / definitely not', () => {
  it('restores deck, vision, skips and taste', () => {
    seedCards([card('Strong Cmdr', { identity: ['U'] }), card('Love Me', { oracle: 'Create a 1/1 Treasure token.' }), card('Hate Me', { oracle: 'Mill three cards.' })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Strong Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['U'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const before = get();

    s.swipe('Hate Me', 'left', true);
    expect(skipState(get(), 'Hate Me')).toBe('blacklisted');
    s.undo();
    expect(skipState(get(), 'Hate Me')).toBeNull();

    s.swipe('Love Me', 'right', true);
    expect(get().cards.some((c) => c.name === 'Love Me')).toBe(true);
    expect(get().vision?.perfect).toContain('Love Me');
    s.undo();
    expect(get().cards.some((c) => c.name === 'Love Me')).toBe(false);
    expect(get().vision).toEqual(before.vision);
  });
});
