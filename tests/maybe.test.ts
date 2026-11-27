import { describe, it, expect } from 'vitest';
import { buttonAction } from '../src/ui/SwipeStack';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

describe('Maybe button', () => {
  it('is a plain maybe, never the swipe-up "definitely yes"', () => {
    expect(buttonAction('up')).toEqual({ dir: 'up', strong: false });
    expect(buttonAction({ dir: 'up', strong: true })).toEqual({ dir: 'up', strong: false });
    // hold Add / hold Skip keep their meaning
    expect(buttonAction({ dir: 'right', strong: true })).toEqual({ dir: 'right', strong: true });
    expect(buttonAction({ dir: 'left', strong: true })).toEqual({ dir: 'left', strong: true });
    expect(buttonAction('right')).toEqual({ dir: 'right', strong: false });
  });
  it('puts the card in the maybe pile without adding it or starring it', () => {
    seedCards([card('Maybe Cmdr', { identity: ['U'] }), card('Perhaps', { oracle: 'Create a 1/1 Treasure token.' })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Maybe Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['U'] });
    s.swipe('Perhaps', 'up');
    const deck = useStore.getState().decks.find((x) => x.id === d.id)!;
    expect(deck.cards.find((c) => c.name === 'Perhaps')?.board).toBe('maybe');
    expect(deck.cards.some((c) => c.name === 'Perhaps' && c.board === 'main')).toBe(false);
    expect(deck.vision?.perfect ?? []).not.toContain('Perhaps');
  });
});
