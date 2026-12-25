import { beforeEach, describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { bringable, bundlesOf, HOLD, holdRows, holdSpots, spotAt, listsOf, pairs, withCards } from '../src/engine/lists';
import { isNewBuilder, TEMPLATE_LISTS } from '../src/config/templates';
import { gameChangerGroups } from '../src/config/gameChangers';
import { mergeSnapshot, type Snap } from '../src/state/sync';
import { card } from './fixtures';

const cmdr = (n: string, over = {}) => card(n, { typeLine: 'Legendary Creature — Elf', identity: ['G'], ...over });

describe('Ready-made lists', () => {
  const snap = (over: object) => ({ version: 1, savedAt: 5, decks: [], favorites: [], packages: [], settings: {}, ...over }) as unknown as Snap;
  it('start a new builder off, have no repeats, and never move a bracket', () => {
    expect(listsOf(useStore.getInitialState().packages).map((l) => l.name)).toEqual(['Mana Rocks', 'Hidden Treasures', 'Card Draw', 'Removal', 'Commanders to Try']);
    for (const t of TEMPLATE_LISTS) {
      expect(new Set(t.cards).size).toBe(t.cards.length);
      expect(t.cards.filter((c) => Object.values(gameChangerGroups).flat().includes(c))).toEqual([]);
    }
  });
  it('go only to people who have not started', () => {
    const old = [{ id: 'starter-rocks', name: 'Mana rocks', cards: [], updatedAt: 0 }];
    expect(isNewBuilder(0, undefined, old)).toBe(true);
    expect(isNewBuilder(1, undefined, old)).toBe(false);
    expect(isNewBuilder(0, 123, old)).toBe(false);
    expect(isNewBuilder(0, undefined, [])).toBe(false); // deleted them all
    expect(isNewBuilder(0, undefined, [{ ...old[0], updatedAt: 9 }])).toBe(false);
  });
  it('stay out of an account that already has its own, but a changed one is kept', () => {
    const [rocks, gems] = TEMPLATE_LISTS;
    useStore.setState({ packages: [rocks, { ...gems, updatedAt: 9 }] });
    mergeSnapshot(snap({ packages: [{ id: 'own', name: 'Mine', cards: [], updatedAt: 1, list: true }] }));
    expect(useStore.getState().packages.map((p) => p.id).sort()).toEqual(['own', gems.id]);
    useStore.setState({ packages: [rocks] });
    mergeSnapshot(snap({ savedAt: 0 })); // no account copy yet
    expect(useStore.getState().packages.map((p) => p.id)).toEqual([rocks.id]);
  });
  it('wait behind More Lists while swiping until you use one', () => {
    expect(holdRows(TEMPLATE_LISTS, cmdr('Lead')).map((r) => [r.name, r.id])).toEqual([['Commanders to Try', 'template-commanders'], ['Interesting Cards', undefined], ['More Lists', undefined]]);
  });
});

describe('Lists', () => {
  beforeEach(() => useStore.setState({ packages: [] }));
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

  it('copy to a package and back without either one changing', () => {
    const s = useStore.getState();
    s.savePackage({ name: 'Ideas', cards: ['X', 'Y'], list: true });
    s.savePackage({ name: 'Ideas', cards: ['X', 'Y'], list: false });
    const { packages } = useStore.getState();
    expect(listsOf(packages).find((l) => l.name === 'Ideas')?.cards).toEqual(['X', 'Y']);
    expect(bundlesOf(packages).find((l) => l.name === 'Ideas')?.cards).toEqual(['X', 'Y']);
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
  it('keeps each list in the same place after a save moves it to the front', () => {
    const c = card('Bolt'), l = (id: string) => ({ id, name: id, cards: [], updatedAt: 0, list: true });
    const names = (ids: string[]) => holdRows(ids.map(l), c).map((r) => r.name);
    expect(names(['b', 'a', 'c'])).toEqual(names(['c', 'b', 'a']));
    expect(names(['f', 'e', 'd', 'c', 'b', 'a'])).toEqual(['b', 'c', 'd', 'e', 'f', 'More Lists']); // the 5 used last
  });
  it('bubbles never start under the finger, overlap, or leave the screen, and there is room for all of them on a phone', () => {
    for (const [vw, vh] of [[320, 548], [375, 548], [390, 664], [430, 844]]) for (let y = 100; y < vh - 100; y += 30) for (let x = 30; x < vw; x += 30) for (const n of [2, 3, 6]) {
      const spots = holdSpots(x, y, n, vw, vh);
      if (vw >= 375) expect(spots).toHaveLength(n); else expect(spots.length).toBeGreaterThanOrEqual(Math.min(n, 4));
      expect(spotAt(spots, x, y)).toBe(-1);
      spots.forEach((s, i) => {
        expect(Math.min(s.x, s.y, vw - s.x, vh - s.y)).toBeGreaterThanOrEqual(HOLD.r);
        expect(spotAt(spots, s.x, s.y)).toBe(i);
        for (const o of spots.slice(i + 1)) expect(Math.hypot(o.x - s.x, o.y - s.y)).toBeGreaterThan(HOLD.r * 2);
      });
    }
  });
  it('fans up and to the sides, clear of your hand, when there is room', () => {
    for (const s of holdSpots(195, 420, 3, 390, 664)) expect(s.y).toBeLessThan(420);
  });
});
