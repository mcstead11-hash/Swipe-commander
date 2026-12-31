import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { momentum } from '../src/engine/steer';
import { justTheCard, chipPickCounts, themeOptions } from '../src/engine/direction';
import { addCardOtags } from '../src/engine/roles';
import { card } from './fixtures';

describe('Deck Vision picks', () => {
  const lands = card('Landfall Guy', { oracle: 'Landfall — Whenever a land you control enters, draw a card.' });
  const blade = card('Blade', { typeLine: 'Legendary Artifact — Equipment', oracle: 'Equipped creature gets +1/+1 for each land you control. Equip legendary creature {3}. Equip {7}' });

  it('a pick is just the card only when you turned its themes off by hand', () => {
    seedCards([lands, blade]);
    const opts = themeOptions([], [lands, blade], []);
    const eq = opts.find((o) => /equip/i.test(o.label))!;
    expect(eq).toBeTruthy();
    const no = () => false, only = (o: { key: string }) => o.key === eq.key;
    expect(justTheCard(blade, opts, no, only)).toBe(true);
    expect(justTheCard(blade, opts, no, no)).toBe(false); // its chips started off: it still steers
    expect(justTheCard(blade, [eq], () => true, no)).toBe(false);
    expect(justTheCard(lands, opts, no, only)).toBe(false); // someone else's theme
    expect(chipPickCounts(opts, [lands, blade]).get(eq.key)).toBe(1);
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
