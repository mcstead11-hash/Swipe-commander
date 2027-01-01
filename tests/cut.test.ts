import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { canRefine, cutOrder, cutMode, leftBehind, refineOrder } from '../src/engine/cut';
import { deckStats } from '../src/engine/stats';
import { isStarPick } from '../src/engine/swipe';
import type { DeckCard, DeckVersion } from '../src/data/types';
import { card, deck, baseline } from './fixtures';
import { UNREAD, cardsFrom } from './strengthCards';

const main = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });

describe('Cut mode', () => {
  it('turns on over 100, but not for a deck mid-swap', () => {
    expect(cutMode(deck(), { size: 101 })).toBe(true);
    expect(cutMode(deck(), { size: 100 })).toBe(false);
    // An Upgrade deck too (Matt 2027-01-01: paste an oversized list, get to cutting), unless it's being swapped card by card.
    expect(cutMode(deck({ mode: 'upgrade' }), { size: 107 })).toBe(true);
    expect(cutMode(deck({ mode: 'upgrade', upgradeStep: 'swaps' }), { size: 107 })).toBe(false);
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

  it('says a spare ramp spell is spare, not off theme', () => {
    const names = Array.from({ length: 14 }, (_, i) => 'Spare Ramp ' + i);
    seedCards([card('Ramp Cmdr', { identity: ['G'] }), ...names.map((n) => card(n, { typeLine: 'Sorcery', mv: 2, oracle: 'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.' }))]);
    const d = deck({ commanders: ['Ramp Cmdr'], cards: names.map((x) => main(x)), vision: { picks: [], features: ['otag:lifegain'] } });
    expect(cutOrder(d, deckStats(d), baseline, new Map())[0].why).toMatch(/^Ramp: you run 14, and \d+ is typical$/);
  });

  it('never calls a theme the deck runs plenty of off theme', () => {
    const landfall = (i: number) => card('Side Landfall ' + i, { typeLine: 'Creature — Beast', mv: 3, oracle: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature.', keywords: ['Landfall'] });
    const run = (n: number) => {
      const names = Array.from({ length: n }, (_, i) => 'Side Landfall ' + i);
      seedCards([card('Side Cmdr', { identity: ['G'] }), ...names.map((_, i) => landfall(i))]);
      const d = deck({ commanders: ['Side Cmdr'], cards: names.map((x) => main(x)), vision: { picks: [], features: ['otag:lifegain'] } });
      return cutOrder(d, deckStats(d), baseline, new Map());
    };
    expect(run(3).every((p) => /not one of your main themes/.test(p.why))).toBe(true);
    const many = run(6);
    expect(many.some((p) => /not one of|Off your themes/.test(p.why))).toBe(false);
    expect(many[0].grades!.fit).toBeGreaterThanOrEqual(5);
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

describe('Refine', () => {
  const cmdr = card('Rf Cmdr', { identity: ['B'], typeLine: 'Legendary Creature — Human', oracle: 'Menace' });
  const life = (n: string) => card(n, { typeLine: 'Enchantment', mv: 3, edhrecRank: 1500, oracle: 'Whenever you gain life, each opponent loses that much life.' });
  const tok = Array.from({ length: 32 }, (_, i) => card(`Rf Token ${i}`, { typeLine: 'Enchantment', mv: 3, edhrecRank: 1500, oracle: 'Whenever a creature you control dies, create two 1/1 black Rat creature tokens.' }));
  const names = (xs: ReturnType<typeof refineOrder>) => xs.map((p) => p.card.name);
  const run = (p: Parameters<typeof deck>[0]) => { const d = deck({ commanders: ['Rf Cmdr'], ...p }); return refineOrder(d, deckStats(d), baseline, new Map()); };
  seedCards([cmdr, life('Rf Life'), ...tok, card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, mv: 0 })]);

  it('is offered from 25 cards, and not while Cut mode is on', () => {
    expect(canRefine(deck(), { size: 24 })).toBe(false);
    expect(canRefine(deck(), { size: 25 })).toBe(true);
    expect(canRefine(deck(), { size: 100 })).toBe(true);
    expect(canRefine(deck(), { size: 101 })).toBe(false);
    expect(canRefine(deck({ mode: 'upgrade', upgradeStep: 'swaps' }), { size: 101 })).toBe(true);
  });

  it('goes oldest first, and a replacement counts as new wherever it sits in the list', () => {
    const [a, b, c, e] = tok.map((x) => x.name);
    expect(names(run({ cards: [main(b), main(a), main(c)] }))).toEqual([b, a, c]);
    const versions = [{ at: 1, end: 2, lines: [[b, 'main', 1], [a, 'main', 1], [e, 'main', 1]] }, { at: 9, end: 9, lines: [[e, 'main', -1], [c, 'main', 1]] }] as DeckVersion[];
    expect(names(run({ cards: [main(c), main(b), main(a)], versions }))).toEqual([b, a, c]);
  });

  it('says so when the deck moved on from a card\'s theme', () => {
    const cards = [...tok.map((c) => main(c.name)), main('Rf Life')];
    const vision = { picks: [], features: ['theme:lifegain', 'theme:tokens'] };
    const out = run({ cards, vision });
    expect(out.find((p) => p.card.name === 'Rf Life')!.why).toMatch(/^Nothing else in the deck does .+ now$/);
    // Asked for in the goal: the deck is short on it, so it isn't left behind.
    const goal = run({ cards, vision: { ...vision, goalFeatures: ['theme:lifegain'] } });
    expect(goal.find((p) => p.card.name === 'Rf Life')!.why).not.toMatch(/Nothing else/);
    // A small deck has no shape yet.
    expect(leftBehind(deck({ commanders: ['Rf Cmdr'], cards: cards.slice(-10), vision }), new Map()).size).toBe(0);
  });

  it('skips basics unless there are too many lands, and what this pass kept', () => {
    const cards = [main(tok[0].name), main(tok[1].name), main('Forest', 30)];
    expect(names(run({ cards })).sort()).toEqual([tok[0].name, tok[1].name]);
    expect(names(run({ cards, refineKept: [tok[0].name], cutKept: [tok[1].name] }))).toEqual([tok[1].name]);
    expect(names(run({ cards: [...cards.slice(0, 2), main('Forest', 45)] }))).toEqual([tok[0].name, tok[1].name, 'Forest']);
  });

  it('starts with flagged cards, lands included, and a keep or cut takes the flag off until undone', () => {
    const [a, b, c] = tok.map((x) => x.name);
    const cards = [main(a), main(b), main(c), main('Forest', 30)];
    const out = run({ cards, flagged: ['Forest', c, 'Not In The Deck'] });
    expect(names(out).slice(0, 2).sort()).toEqual(['Forest', c].sort());
    expect(names(out).slice(2)).toEqual([a, b]);
    expect(out.map((p) => !!p.flagged)).toEqual([true, true, false, false]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Rf Cmdr'] });
    useStore.setState({ currentDeckId: d.id });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    s.updateDeck({ cards, refineKept: [b] });
    s.flagCard(b); s.flagCard(c);
    expect(get()).toMatchObject({ flagged: [b, c], refineKept: [] }); // flagged after a keep: it comes up again
    s.keepCard(b, true); s.cutCard(c);
    expect(get().flagged).toEqual([]);
    s.undo(); s.undo();
    expect([...get().flagged!].sort()).toEqual([b, c].sort());
    s.flagCard(b);
    expect(get().flagged).toEqual([c]);
  });

  it("a star pick's weakness still shows, and undo gives a keep back", () => {
    const starred = run({ cards: [...tok.map((c) => main(c.name)), main('Rf Life')], vision: { picks: ['Rf Life'], features: ['theme:lifegain', 'theme:tokens'], perfect: ['Rf Life'] } });
    expect(starred.find((p) => p.card.name === 'Rf Life')!.why).toMatch(/^Nothing else/);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Rf Cmdr'] });
    useStore.setState({ currentDeckId: d.id });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    s.updateDeck({ cards: [main('Rf Life')] });
    s.keepCard('Rf Life', true);
    expect(get().refineKept).toEqual(['Rf Life']);
    expect(get().cutKept).toBeUndefined();
    s.undo();
    expect(get().refineKept).toEqual([]);
  });
});
