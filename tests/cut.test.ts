import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { cutOrder, cutMode } from '../src/engine/cut';
import { deckStats } from '../src/engine/stats';
import { isStarPick } from '../src/engine/swipe';
import type { DeckCard } from '../src/data/types';
import { card, deck, baseline } from './fixtures';
import { UNREAD, cardsFrom } from './strengthCards';

const main = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });

describe('Cut mode', () => {
  it('turns on only for a build deck over 100', () => {
    expect(cutMode(deck(), { size: 101 })).toBe(true);
    expect(cutMode(deck(), { size: 100 })).toBe(false);
    expect(cutMode(deck({ mode: 'upgrade' }), { size: 107 })).toBe(false);
  });

  it('puts star picks last, leaves out commanders, kept cards and the Maybe Deck', () => {
    seedCards([card('Cut Cmdr', { identity: ['G'] }), card('Plain Bear', { typeLine: 'Creature — Bear', mv: 2 }), card('Starred One', { mv: 2 }), card('Kept One', { mv: 2 }), card('Maybe One', { mv: 2 })]);
    const d = deck({
      commanders: ['Cut Cmdr'],
      cards: [main('Starred One'), main('Plain Bear'), main('Kept One'), { ...main('Maybe One'), board: 'maybe' }],
      vision: { picks: ['Starred One'], features: [], perfect: ['Starred One'] },
      cutKept: ['Kept One'],
    });
    const order = cutOrder(d, deckStats(d), baseline, new Map()).map((p) => p.card.name);
    expect(order).toEqual(['Plain Bear', 'Starred One']);
  });

  it('offers basics first when the deck has extra lands, and lands last when it does not', () => {
    const forests = (n: number) => main('Forest', n);
    seedCards([card('Land Cmdr', { identity: ['G'] }), card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, mv: 0 }), card('Some Spell', { mv: 3 })]);
    const many = deck({ commanders: ['Land Cmdr'], cards: [forests(45), main('Some Spell')] });
    expect(cutOrder(many, deckStats(many), baseline, new Map())[0].card.name).toBe('Forest');
    const few = deck({ commanders: ['Land Cmdr'], cards: [forests(30), main('Some Spell')] });
    expect(cutOrder(few, deckStats(few), baseline, new Map())[0].card.name).toBe('Some Spell');
  });

  it("never calls a card weak because its text can't be read", () => {
    const [balan] = cardsFrom(UNREAD);
    const eq = (n: string, text: string, p = {}) => card(n, { typeLine: 'Artifact — Equipment', oracle: text + '\nEquip {2}', mv: 3, edhrecRank: 5000, ...p });
    const good = Array.from({ length: 12 }, (_, i) => eq(`Good Blade ${i}`, 'Whenever equipped creature attacks, draw two cards.', { edhrecRank: 900 }));
    const weak = Array.from({ length: 8 }, (_, i) => eq(`Dull Blade ${i}`, 'Equipped creature gets +1/+1.'));
    seedCards([card('Eq Cmdr', { typeLine: 'Legendary Creature — Human', oracle: 'Whenever an Equipment you control enters, draw a card.' }), balan, ...good, ...weak]);
    const order = (b: typeof balan) => {
      seedCards([b]);
      const d = deck({ commanders: ['Eq Cmdr'], cards: [b, ...good, ...weak].map((c) => main(c.name)), vision: { picks: [], features: ['theme:equipment'] } });
      return cutOrder(d, deckStats(d), baseline, new Map());
    };
    for (const rank of [4000, 7000, 25000]) {
      const o = order({ ...balan, edhrecRank: rank }), at = o.findIndex((p) => p.card.name === balan.name);
      expect(at, `rank ${rank}`).toBeGreaterThanOrEqual(weak.length);
      expect(o[at].why).not.toMatch(/judge|read|Not much|weaker/);
      expect(o[0].why).toMatch(/^Not much for 3 mana/);
    }
  });

  it('cuts to the Maybe Deck (one copy of a basic), keeps for the round, and undo reverses each', () => {
    seedCards([card('CM Cmdr', { identity: ['G'] }), card('Starry Cut', { mv: 2 }), card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, mv: 0 }), card('Keeper', { mv: 2 })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['CM Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['G'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    s.updateDeck({ cards: [main('Starry Cut'), main('Forest', 3), main('Keeper')], vision: { picks: ['Starry Cut'], features: [], perfect: ['Starry Cut'] } });
    const before = get().cards;

    s.cutCard('Starry Cut');
    expect(get().cards.find((c) => c.name === 'Starry Cut')?.board).toBe('maybe');
    expect(isStarPick(get(), 'Starry Cut')).toBe(false);
    s.undo();
    expect(get().cards).toEqual(before);
    expect(isStarPick(get(), 'Starry Cut')).toBe(true);

    s.cutCard('Forest');
    expect(get().cards.find((c) => c.name === 'Forest')?.qty).toBe(2);
    s.undo();
    expect(get().cards).toEqual(before);

    s.keepCard('Keeper');
    expect(get().cutKept).toEqual(['Keeper']);
    s.undo();
    expect(get().cutKept).toEqual([]);
  });
});
