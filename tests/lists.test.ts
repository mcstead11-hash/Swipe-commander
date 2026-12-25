import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { bringable, bundlesOf, listsOf, pairs, withCards } from '../src/engine/lists';
import { card } from './fixtures';

const cmdr = (n: string, over = {}) => card(n, { typeLine: 'Legendary Creature — Elf', identity: ['G'], ...over });

describe('Lists', () => {
  it('are kept apart from packages and stay lists through edits', () => {
    const s = useStore.getState();
    const before = bundlesOf(s.packages).length;
    s.savePackage({ name: 'To Try', cards: ['A'], list: true });
    const l = listsOf(useStore.getState().packages)[0];
    s.savePackage({ ...l, cards: withCards(l.cards, ['B', 'A']) });
    const after = useStore.getState().packages;
    expect(listsOf(after)).toHaveLength(1);
    expect(listsOf(after)[0]).toMatchObject({ id: l.id, name: 'To Try', cards: ['B', 'A'], list: true });
    expect(bundlesOf(after)).toHaveLength(before);
  });

  it('only pairs commanders that are legal together', () => {
    const p1 = cmdr('P1', { oracle: 'Partner' }), p2 = cmdr('P2', { oracle: 'Partner' });
    const w1 = cmdr('Pir', { oracle: 'Partner with Toothy' }), w2 = cmdr('Toothy', { oracle: 'Partner with Pir' });
    const bg = card('Raised by Giants', { typeLine: 'Legendary Enchantment — Background' }), ch = cmdr('Wilson', { oracle: 'Choose a Background' });
    expect(pairs(p1, p2)).toBe(true);
    expect(pairs(p1, p1)).toBe(false);
    expect(pairs(w1, w2)).toBe(true);
    expect(pairs(p1, w1)).toBe(false);
    expect(pairs(ch, bg)).toBe(true);
    expect(pairs(bg, bg)).toBe(false);
    expect(pairs(p1, cmdr('Plain'))).toBe(false);
  });

  it("brings a list's on-color cards along, not its other commanders", async () => {
    const lead = cmdr('Lead');
    const cards = [cmdr('Other'), card('Elf Scout', { identity: ['G'] }), card('Red Thing', { identity: ['R'] })];
    expect(bringable([lead, ...cards], [lead]).map((c) => c.name)).toEqual(['Elf Scout']);
    seedCards([lead, ...cards]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Lead'] });
    await s.sendCards(d.id, ['Elf Scout'], 'maybe');
    expect(useStore.getState().decks.find((x) => x.id === d.id)!.cards).toMatchObject([{ name: 'Elf Scout', board: 'maybe' }]);
  });
});
