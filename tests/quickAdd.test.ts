import { beforeEach, describe, expect, it } from 'vitest';
import { addBlock, addRow, enterPick } from '../src/engine/quickAdd';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import type { Deck, DeckCard } from '../src/data/types';
import { card } from './fixtures';

const s = () => useStore.getState();
const bolt = card('Lightning Bolt', { identity: ['R'] });
const elf = card('Llanowar Elves', { identity: ['G'] });
const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true });
const banned = card('Black Lotus', { legalCommander: false });
const row = (c: ReturnType<typeof card>, cards: Partial<DeckCard>[] = [], more: Partial<Deck> = {}) =>
  addRow(c.name, c, { commanders: ['Krenko, Mob Boss'], cards, ...more } as Deck);
const block = (c: ReturnType<typeof card>, more: Partial<Deck> = {}) => addBlock(c, { commanders: ['Krenko, Mob Boss'], cards: [], ...more } as unknown as Deck, ['R']);

describe('Add a Card rows', () => {
  it('one tap adds a card that fits, with nothing to say about it', () => expect(row(bolt)).toMatchObject({ canAdd: true, note: undefined }));
  it('stops at one copy, but not for basics', () => {
    expect(row(bolt, [{ name: 'Lightning Bolt', qty: 1, board: 'main' }])).toMatchObject({ canAdd: false, note: 'In deck' });
    expect(row(island, [{ name: 'Island', qty: 9, board: 'main' }])).toMatchObject({ canAdd: true, note: '9 in deck' });
  });
  it('a Maybe card can still go in the deck', () => expect(row(bolt, [{ name: 'Lightning Bolt', qty: 1, board: 'maybe' }])).toMatchObject({ canAdd: true, note: 'In Maybe' }));
  it('leaves out cards the deck cannot legally run, and says why', () => {
    expect(block(bolt)).toBeNull();
    expect(block(elf)).toBe('outside your colors');
    expect(block(banned)).toBe('not legal in Commander');
    expect(block(card('Big Red', { identity: ['R'], typeLine: 'Creature — Giant', mv: 5 }), { companion: 'Lurrus of the Dream-Den' })).toBe('not allowed by Lurrus of the Dream-Den');
  });
  it('never adds the commander', () => {
    expect(row(bolt, [], { commanders: ['Lightning Bolt'] }).canAdd).toBe(false);
  });
});

describe('Enter in Add a Card', () => {
  it('adds only when it is clear which card', () => {
    expect(enterPick('sol ring', ['Sol Ring', 'Soul Ring'])).toBe('Sol Ring');
    expect(enterPick('smothering ti', ['Smothering Tithe'])).toBe('Smothering Tithe');
    expect(enterPick('delver of secrets', ['Delver of Secrets // Insectile Aberration', 'Delver X'])).toBe('Delver of Secrets // Insectile Aberration');
    expect(enterPick('sol', ['Sol Ring', 'Sol Talisman'])).toBeUndefined();
    expect(enterPick('', ['Sol Ring'])).toBeUndefined();
  });
});

describe('undo an added card', () => {
  beforeEach(() => { useStore.setState({ decks: [] }); seedCards([bolt]); });
  const start = (cards: Partial<DeckCard>[]) => { const d = s().createDeck({ name: 'K', commanders: ['Krenko, Mob Boss'] }); useStore.setState({ currentDeckId: d.id }); s().updateDeck({ cards: cards as DeckCard[] }, d.id); return () => s().decks.find((x) => x.id === d.id)!.cards; };
  it('goes back to Maybe if it came from there', async () => {
    const cards = start([{ name: 'Lightning Bolt', qty: 1, board: 'maybe', addedBy: 'swipe' }]);
    await s().addCard('Lightning Bolt', 'search');
    expect(cards()).toMatchObject([{ board: 'main' }]);
    s().undo();
    expect(cards()).toEqual([{ name: 'Lightning Bolt', qty: 1, board: 'maybe', addedBy: 'swipe' }]);
  });
  it('takes back the copy it added, not one on another board', async () => {
    const cards = start([{ name: 'Lightning Bolt', qty: 1, board: 'side', addedBy: 'search' }]);
    await s().addCard('Lightning Bolt', 'search');
    s().undo();
    expect(cards()).toMatchObject([{ board: 'side' }]);
  });
});
