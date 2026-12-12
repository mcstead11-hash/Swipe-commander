import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { momentum } from '../src/engine/steer';
import { pickMode, chipPickCounts, themeOptions } from '../src/engine/direction';
import { addCardOtags } from '../src/engine/roles';
import { card } from './fixtures';

describe('Deck Vision Just Add', () => {
  it('pickMode reads Steer / Steer + Add / Just Add', () => {
    expect(pickMode('A', new Set(), new Set())).toBe('steer');
    expect(pickMode('A', new Set(['A']), new Set())).toBe('both');
    expect(pickMode('A', new Set(['A']), new Set(['A']))).toBe('add');
  });

  it('a Just Add pick adds no theme chips', () => {
    const lands = card('Landfall Guy', { oracle: 'Landfall — Whenever a land you control enters, draw a card.' });
    const blade = card('Blade', { typeLine: 'Legendary Artifact — Equipment', oracle: 'Equipped creature gets +1/+1 for each land you control. Equip legendary creature {3}. Equip {7}' });
    seedCards([lands, blade]);
    const all = themeOptions([], [lands, blade], []);
    const steerOnly = themeOptions([], [lands], []);
    const eq = all.find((o) => /equip/i.test(o.label));
    expect(eq).toBeTruthy();
    expect(steerOnly.some((o) => o.key === eq!.key)).toBe(false);
    const counts = chipPickCounts(steerOnly, [lands]);
    for (const o of steerOnly) expect(counts.get(o.key)).toBeLessThanOrEqual(1);
  });

  it('a quiet add goes in the deck without learning or steering', () => {
    seedCards([card('JA Cmdr', { identity: ['G'] }), card('Tokeny', { oracle: 'Create a 1/1 green Saproling creature token.' })]);
    addCardOtags('Tokeny', ['token-maker']);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['JA Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['G'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const before = JSON.stringify(get().affinity);
    return s.addCard('Tokeny', 'search', 'main', { quiet: true }).then(() => {
      expect(get().cards.some((c) => c.name === 'Tokeny')).toBe(true);
      expect(JSON.stringify(get().affinity)).toBe(before);
      const m = momentum(get(), []);
      expect(m?.accepts?.length ?? 0).toBe(0);
      useStore.getState().undo();
      expect(get().cards.some((c) => c.name === 'Tokeny')).toBe(false);
      expect(JSON.stringify(get().affinity)).toBe(before);
    });
  });
});
