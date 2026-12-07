import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { basicToCut } from '../src/engine/basicCut';
import type { DeckCard } from '../src/data/types';
import { card, deck } from './fixtures';

const main = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });
const spells = (n: number, cost: string, prefix: string) => Array.from({ length: n }, (_, i) => card(`${prefix} ${i}`, { manaCost: cost, mv: 2, typeLine: 'Creature' }));

const lands = [
  card('BG Cmdr', { identity: ['B', 'G'], manaCost: '{B}{G}', typeLine: 'Legendary Creature' }),
  card('Swamp', { typeLine: 'Basic Land — Swamp', isLand: true, mv: 0, manaCost: '', producedMana: ['B'] }),
  card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, mv: 0, manaCost: '', producedMana: ['G'] }),
  card('Llanowar Wastes', { typeLine: 'Land', isLand: true, mv: 0, manaCost: '', producedMana: ['C', 'B', 'G'] }),
  card('Bala Ged Recovery', { typeLine: 'Sorcery // Land', isMdfcLand: true, mv: 3, manaCost: '{2}{G}', producedMana: ['G'] }),
];
const green = spells(24, '{1}{G}{G}', 'Green');
const black = spells(24, '{1}{B}{B}', 'Black');
seedCards([...lands, ...green, ...black, ...Array.from({ length: 34 }, (_, i) => card(`Dual ${i}`, { typeLine: 'Land', isLand: true, mv: 0, manaCost: '', producedMana: ['C'] }))]);

const build = (swamps: number, forests: number, mostly: 'G' | 'B', extra: DeckCard[] = []) => deck({
  commanders: ['BG Cmdr'],
  cards: [main('Swamp', swamps), main('Forest', forests), ...(mostly === 'G' ? green : black).slice(0, 20).map((c) => main(c.name)),
    ...(mostly === 'G' ? black : green).slice(0, 4).map((c) => main(c.name)), ...extra],
});

describe('Auto-cut a basic when a nonbasic land goes in', () => {
  it('cuts the basic of the color with the most sources over its pip share', () => {
    const wastes = lands[3];
    expect(basicToCut(build(13, 25, 'G', [main('Llanowar Wastes')]), wastes, ['B', 'G'])).toBe('Swamp');
    expect(basicToCut(build(25, 13, 'B', [main('Llanowar Wastes')]), wastes, ['B', 'G'])).toBe('Forest');
  });

  it('leaves basics alone while the deck is under its land target', () => {
    expect(basicToCut(build(13, 20, 'G', [main('Llanowar Wastes')]), lands[3], ['B', 'G'])).toBeUndefined();
  });

  it('counts an MDFC as half a land, and never cuts for a basic', () => {
    expect(basicToCut(build(13, 25, 'G', [main('Bala Ged Recovery')]), lands[4], ['B', 'G'])).toBe('Swamp');
    expect(basicToCut(build(13, 26, 'G'), lands[2], ['B', 'G'])).toBeUndefined();
  });

  it('keeps at least two basics of a color you cast', () => {
    expect(basicToCut(build(2, 36, 'G', [main('Llanowar Wastes')]), lands[3], ['B', 'G'])).toBe('Forest');
    expect(basicToCut(build(2, 2, 'G', [main('Llanowar Wastes'), ...Array.from({ length: 34 }, (_, i) => main(`Dual ${i}`))]), lands[3], ['B', 'G'])).toBeUndefined();
  });

  it('works from a swipe and a search add, notes it, and undo puts the basic back', async () => {
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['BG Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['B', 'G'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    s.updateDeck({ cards: build(13, 25, 'G').cards });
    const qty = (n: string) => get().cards.find((c) => c.name === n && c.board === 'main')?.qty;

    s.swipe('Llanowar Wastes', 'right');
    expect(qty('Swamp')).toBe(12);
    expect(qty('Llanowar Wastes')).toBe(1);
    expect(useStore.getState().landNote?.text).toBe('Swapped out a Swamp to keep your land count');
    s.undo();
    expect(qty('Swamp')).toBe(13);
    expect(qty('Llanowar Wastes')).toBeUndefined();

    await s.addCard('Llanowar Wastes', 'search');
    expect(qty('Swamp')).toBe(12);
    s.undo();
    expect(qty('Swamp')).toBe(13);

    // A Maybe add doesn't touch the deck's basics.
    await s.addCard('Llanowar Wastes', 'search', 'maybe');
    expect(qty('Swamp')).toBe(13);
  });
});
