import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { maxCopies } from '../src/engine/copies';
import { card } from './fixtures';

const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true, oracle: '({T}: Add {U}.)' });
const rats = card('Relentless Rats', { oracle: 'Relentless Rats gets +1/+1 for each other creature on the battlefield named Relentless Rats.\nA deck can have any number of cards named Relentless Rats.' });
const dwarves = card('Seven Dwarves', { oracle: 'Seven Dwarves gets +1/+1 for each other creature named Seven Dwarves you control.\nA deck can have up to seven cards named Seven Dwarves.' });
const nazgul = card('Nazgûl', { oracle: 'Deathtouch\nA deck can have up to nine cards named Nazgûl.' });
const bolt = card('Lightning Bolt', { oracle: 'Lightning Bolt deals 3 damage to any target.' });

describe('copies of one card', () => {
  it('knows each card\'s legal count', () => {
    expect(maxCopies(island)).toBe(Infinity);
    expect(maxCopies(rats)).toBe(Infinity);
    expect(maxCopies(dwarves)).toBe(7);
    expect(maxCopies(nazgul)).toBe(9);
    expect(maxCopies(bolt)).toBe(1);
  });

  it('takes one copy at a time, stops at the cap, and undo puts each step back', async () => {
    seedCards([card('Copy Cmdr', { identity: ['U', 'B'] }), island, rats, dwarves, bolt]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Copy Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['U', 'B'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const qty = (n: string) => get().cards.find((c) => c.name === n && c.board === 'main')?.qty || 0;
    s.setQty('Island', 3);

    s.changeCount('Island', -1);
    expect(qty('Island')).toBe(2);
    s.undo();
    expect(qty('Island')).toBe(3);

    await s.addCard('Seven Dwarves', 'search');
    s.changeCount('Seven Dwarves', 10);
    expect(qty('Seven Dwarves')).toBe(7);
    await s.addCard('Seven Dwarves', 'search');
    expect(qty('Seven Dwarves')).toBe(7);

    await s.addCard('Lightning Bolt', 'search');
    s.changeCount('Lightning Bolt', 1);
    await s.addCard('Lightning Bolt', 'search');
    expect(qty('Lightning Bolt')).toBe(1);

    await s.addCard('Relentless Rats', 'search');
    s.changeCount('Relentless Rats', 29);
    expect(qty('Relentless Rats')).toBe(30);
    s.changeCount('Relentless Rats', -1);
    expect(qty('Relentless Rats')).toBe(29);

    s.removeCard('Relentless Rats');
    expect(qty('Relentless Rats')).toBe(0);
    s.undo();
    expect(qty('Relentless Rats')).toBe(29);

    s.changeCount('Island', -3);
    expect(get().cards.some((c) => c.name === 'Island')).toBe(false);
    s.undo();
    expect(qty('Island')).toBe(3);
  });
});
