import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

describe('Free Swipe straight into a deck', () => {
  it('a right swipe adds to any deck, and undo takes it back out', async () => {
    seedCards([card('Target Cmdr', { identity: ['G'] }), card('Elf Scout', { identity: ['G'] }), card('Red Thing', { identity: ['R'] })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Target Cmdr'] });
    const other = s.createDeck({ commanders: ['Target Cmdr'] });
    useStore.setState({ currentDeckId: other.id }); // the target need not be the open deck
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;

    const r = await s.sendCards(d.id, ['Elf Scout'], 'main');
    expect(r.added).toEqual(['Elf Scout']);
    expect(get().cards.some((c) => c.name === 'Elf Scout' && c.board === 'main')).toBe(true);
    s.takeBack(d.id, 'Elf Scout', 'main');
    expect(get().cards.some((c) => c.name === 'Elf Scout')).toBe(false);

    const off = await s.sendCards(d.id, ['Red Thing'], 'maybe');
    expect(off.offColor).toEqual(['Red Thing']);
  });
});
