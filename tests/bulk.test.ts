import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { applyBulk, bulkLabel, type BulkAction } from '../src/engine/bulk';
import { isStarPick } from '../src/engine/swipe';
import type { DeckCard } from '../src/data/types';
import { card } from './fixtures';

seedCards([card('BK Cmdr', { identity: ['U'] }), card('One'), card('Two'), card('Three'),
  card('Island', { typeLine: 'Basic Land — Island', isLand: true })]);
const dc = (name: string, board: DeckCard['board'] = 'main', more: Partial<DeckCard> = {}): DeckCard => ({ name, qty: 1, board, addedBy: 'search', ...more });

function setup(cards: DeckCard[]) {
  const s = useStore.getState();
  const d = s.createDeck({ commanders: ['BK Cmdr'] });
  useStore.setState({ currentDeckId: d.id, identity: ['U'] });
  s.updateDeck({ cards: [dc('BK Cmdr'), ...cards] });
  return { s, get: () => useStore.getState().decks.find((x) => x.id === d.id)! };
}
const sorted = (cards: DeckCard[]) => [...cards].sort((a, b) => (a.board + a.name).localeCompare(b.board + b.name));

describe('Editing several cards at once', () => {
  it('removes them in one step, and one undo brings them all back', () => {
    const { s, get } = setup([dc('One', 'main', { tags: ['Draw'] }), dc('Two', 'maybe', { passed: true }), dc('Island', 'main', { qty: 9 })]);
    const before = get().cards;
    s.bulkEdit([{ name: 'One', board: 'main' }, { name: 'Two', board: 'maybe' }, { name: 'Island', board: 'main' }], { what: 'remove' });
    expect(get().cards.map((c) => c.name)).toEqual(['BK Cmdr']);
    expect(bulkLabel(get().history.at(-1) as BulkAction)).toBe('Removed 11 cards');
    s.undo();
    expect(sorted(get().cards)).toEqual(sorted(before));
  });
  it('moves to Maybe, folding into a copy already there and taking stars off; undo restores both', () => {
    const { s, get } = setup([dc('Two'), dc('Two', 'maybe'), dc('Island', 'main', { qty: 5 }), dc('Island', 'maybe', { qty: 2 })]);
    s.swipe('One', 'right', true);
    const before = get().cards;
    expect(isStarPick(get(), 'One')).toBe(true);
    s.bulkEdit(['One', 'Two', 'Island'].map((name) => ({ name, board: 'main' as const })), { what: 'move', to: 'maybe' });
    expect(get().cards.filter((c) => c.board === 'main').map((c) => c.name)).toEqual(['BK Cmdr']);
    expect(get().cards.find((c) => c.name === 'Two')!.qty).toBe(1); // singleton stays singleton
    expect(get().cards.find((c) => c.name === 'Island')!.qty).toBe(7);
    expect(isStarPick(get(), 'One')).toBe(false);
    s.undo();
    expect(sorted(get().cards)).toEqual(sorted(before));
    expect(isStarPick(get(), 'One')).toBe(true);
  });
  it('moves the same card from Sideboard and Maybe into the deck without doubling it', () => {
    const { s, get } = setup([dc('One', 'side'), dc('One', 'maybe')]);
    const before = get().cards;
    s.bulkEdit([{ name: 'One', board: 'side' }, { name: 'One', board: 'maybe' }], { what: 'move', to: 'main' });
    expect(get().cards.filter((c) => c.name === 'One')).toMatchObject([{ board: 'main', qty: 1 }]);
    s.undo();
    expect(sorted(get().cards)).toEqual(sorted(before));
  });
  it('tags without repeating a tag or going past six, and undo puts the old tags back', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { s, get } = setup([dc('One', 'main', { tags: ['ramp'] }), dc('Two'), dc('Three', 'main', { tags: six })]);
    const refs = ['One', 'Two', 'Three'].map((name) => ({ name, board: 'main' as const }));
    const tags = (n: string) => get().cards.find((c) => c.name === n)!.tags;
    s.bulkEdit(refs, { what: 'tag', tag: '  Ramp ' });
    expect([tags('One'), tags('Two'), tags('Three')]).toEqual([['ramp'], ['Ramp'], six]);
    s.undo();
    expect(tags('Two')).toBeUndefined();
    s.bulkEdit(refs, { what: 'untag', tag: 'RAMP' });
    expect(tags('One')).toBeUndefined();
  });
  it('never touches the commander, and does nothing when nothing changes', () => {
    const { get } = setup([dc('One', 'maybe')]);
    const d = get();
    expect(applyBulk(d, [{ name: 'BK Cmdr', board: 'main' }], { what: 'remove' })).toBe(d);
    expect(applyBulk(d, [{ name: 'One', board: 'maybe' }], { what: 'move', to: 'maybe' })).toBe(d);
  });
});
