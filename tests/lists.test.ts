import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { bringable, bundlesOf, HOLD, holdLayout, holdRows, rowAt, listsOf, pairs, withCards } from '../src/engine/lists';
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

describe('holding a swipe card', () => {
  it('offers your lists, then a new one; with none yet, ones to start with', () => {
    const c = card('Bolt'), l = (id: string, cards: string[] = []) => ({ id, name: id, cards, updatedAt: 0, list: true });
    expect(holdRows([], c).map((r) => r.name)).toEqual(['Interesting Cards', 'New List']);
    expect(holdRows([], cmdr('Lead')).map((r) => r.name)).toEqual(['Commanders to Try', 'Interesting Cards', 'New List']);
    expect(holdRows([l('a', ['Bolt']), { ...l('pkg'), list: undefined }, l('b')], c).map((r) => [r.name, !!r.on])).toEqual([['a', true], ['b', false], ['New List', false]]);
  });
  it('opens beside the finger, on screen, with no row under it', () => {
    for (const vh of [548, 664, 844]) for (let y = 120; y < vh - 100; y += 40) for (const x of [20, 195, 375]) {
      const m = holdLayout(x, y, 9, 390, vh);
      expect(rowAt(m, x, y)).toBe(-1);
      expect(m.top).toBeGreaterThanOrEqual(0);
      expect(m.top + HOLD.title + m.rows * HOLD.row).toBeLessThanOrEqual(vh);
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.left + m.width).toBeLessThanOrEqual(390);
    }
  });
  it('row 0 is the one nearest the finger, above or below it', () => {
    const up = holdLayout(195, 600, 3, 390, 664), down = holdLayout(195, 80, 3, 390, 664);
    expect(up.above).toBe(true);
    expect(down.above).toBe(false);
    expect(rowAt(up, 195, 600 - HOLD.gap - 5)).toBe(0);
    expect(rowAt(up, 195, 600 - HOLD.gap - HOLD.row * 2 - 5)).toBe(2);
    expect(rowAt(down, 195, 80 + HOLD.gap + HOLD.title + 5)).toBe(0);
    expect(rowAt(up, 195, 100)).toBe(-1);
  });
});
