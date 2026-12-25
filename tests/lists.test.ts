import { beforeEach, describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { carrySaved, newerPackage, SAVED_ID, bringable, bundlesOf, HOLD, holdRows, holdSpots, spotAt, listsOf, pairs, withCards } from '../src/engine/lists';
import { ideaSearch, ideasLeft, LIST_IDEAS } from '../src/config/listIdeas';
import { plainToScryfall } from '../src/engine/freeSwipe';
import { mergeSnapshot, type Snap } from '../src/state/sync';
import { card } from './fixtures';

const cmdr = (n: string, over = {}) => card(n, { typeLine: 'Legendary Creature — Elf', identity: ['G'], ...over });

const [rocks, gems, cmdrs] = ['template-mana-rocks', 'template-hidden-treasures', 'template-commanders'].map((id, i) => ({ id, name: ['Mana Rocks', 'Hidden Treasures', 'Commanders to Try'][i], cards: ['Sol Ring'], updatedAt: 0, list: true }));
describe('List ideas', () => {
  const snap = (over: object) => ({ version: 1, savedAt: 5, decks: [], favorites: [], packages: [], settings: {}, ...over }) as unknown as Snap;
  it('are only names: a new builder starts with no lists, and each idea goes once you have it', () => {
    expect(useStore.getInitialState().packages).toEqual([]);
    expect(ideasLeft([]).map((i) => i.name)).toEqual(['Mana Rocks', 'Card Draw', 'Removal', 'Commanders to Try', 'Hidden Treasures', 'Interesting Cards']);
    expect(ideasLeft(['mana rocks', 'Hidden Treasures']).map((i) => i.name)).not.toContain('Mana Rocks');
  });
  it('start on a search that knows what they mean', () => {
    expect(LIST_IDEAS.filter((i) => i.q).map((i) => plainToScryfall(i.q!))).toEqual(['otag:mana-rock', 'otag:draw', 'otag:removal', 'is:commander']);
    expect(ideaSearch('Hidden Treasures')).toBeUndefined();
  });
  it('filled lists handed out before stay out of an account with its own, but a changed one is kept', () => {
    useStore.setState({ packages: [rocks, { ...gems, updatedAt: 9 }] });
    mergeSnapshot(snap({ packages: [{ id: 'own', name: 'Mine', cards: [], updatedAt: 1, list: true }] }));
    expect(useStore.getState().packages.map((p) => p.id).sort()).toEqual(['own', gems.id]);
    useStore.setState({ packages: [rocks] });
    mergeSnapshot(snap({ savedAt: 0 })); // no account copy yet
    expect(useStore.getState().packages.map((p) => p.id)).toEqual([rocks.id]);
  });
  it('those filled lists wait behind More Lists while swiping until you use one', () => {
    expect(holdRows([rocks, gems, cmdrs], cmdr('Lead')).map((r) => [r.name, r.id])).toEqual([['Commanders to Try', 'template-commanders'], ['Interesting Cards', undefined], ['More Lists', undefined]]);
  });
});

describe("Free Swipe's Saved becomes a list", () => {
  const at = (cards: string[], updatedAt: number) => ({ id: SAVED_ID, name: 'Saved', cards, updatedAt, list: true });
  const snap = (over: object) => ({ version: 1, savedAt: Date.now(), decks: [], favorites: [], packages: [], settings: {}, ...over }) as unknown as Snap;
  const saved = () => useStore.getState().packages.find((p) => p.id === SAVED_ID)?.cards;
  beforeEach(() => useStore.setState({ packages: [], settings: { ...useStore.getState().settings, freeSaved: undefined } }));

  it('carries every card over once, in order', () => {
    const once = carrySaved([], ['B', 'A', 'B']);
    expect(once).toMatchObject([{ id: SAVED_ID, name: 'Saved', cards: ['B', 'A'], list: true }]);
    expect(carrySaved(once, ['A', 'C'])[0].cards).toEqual(['B', 'A', 'C']);
    expect(carrySaved(once, undefined)).toBe(once);
    expect(carrySaved([], [])).toEqual([]);
  });
  it('a device that carries over late loses nothing and overwrites nothing', () => {
    const edited = at(['D', 'A'], 500), late = at(['A', 'B'], 1);
    for (const m of [newerPackage(edited, late), newerPackage(late, edited)]) expect(m.cards).toEqual(['D', 'A', 'B']);
    expect(newerPackage(at(['A'], 1), at(['B'], 1)).cards.sort()).toEqual(['A', 'B']);
    expect(newerPackage(at(['A'], 500), at(['A', 'B'], 400)).cards).toEqual(['A']); // a removal still sticks
  });
  it('picks up cards from a device still on the old version, and asks for a push', () => {
    useStore.setState({ packages: [at(['A'], 500)] });
    expect(mergeSnapshot(snap({ settings: { freeSaved: ['Z'] } }), { settingsNewer: true, stamp: false })).toBe(true);
    expect(saved()).toEqual(['A', 'Z']);
    expect(useStore.getState().settings.freeSaved).toBeUndefined();
  });
  it('does not push when both copies already match', () => {
    useStore.setState({ packages: [at(['A'], 500)] });
    expect(mergeSnapshot(snap({ packages: [at(['A'], 500)] }), { settingsNewer: true, stamp: false })).toBe(false);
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
