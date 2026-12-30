import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { bandLabel, cardPrice, facetsOf, groupCards, matchesText, noFilter, passes, priceBand, totalPrice } from '../src/engine/deckPage';
import { cardFacts, loadPrefs, type ViewPrefs } from '../src/ui/DeckTools';
import { cached } from '../src/data/cards';
import { card, deck } from './fixtures';
import type { DeckCard } from '../src/data/types';

seedCards([
  card('Cheap Bolt', { typeLine: 'Instant', mv: 1, manaCost: '{R}', colors: ['R'], priceUsd: 0.5, rarity: 'common', edhrecRank: 50, oracle: 'Destroy target creature.' }),
  card('Pricey Angel', { typeLine: 'Creature — Angel', mv: 5, colors: ['W'], priceUsd: 30, rarity: 'mythic', edhrecRank: 900, oracle: 'Flying. Whenever you sacrifice a permanent, draw a card.', gameChanger: true }),
  card('Gold Bear', { typeLine: 'Creature — Bear', mv: 2, colors: ['W', 'R'], priceUsd: 3, rarity: 'rare', edhrecRank: 5000, oracle: 'When this resolves, nothing.' }),
  card('Odd Rock', { typeLine: 'Artifact', mv: 9, colors: [], priceUsd: null, priceEur: null, rarity: 'uncommon', edhrecRank: null }),
  card('Nice Land', { typeLine: 'Land', mv: 0, manaCost: '', isLand: true, priceUsd: 8, rarity: 'rare' }),
  card('Plains', { typeLine: 'Basic Land — Plains', mv: 0, manaCost: '', isLand: true, priceUsd: 0.1, rarity: 'common' }),
]);
const names = ['Cheap Bolt', 'Pricey Angel', 'Gold Bear', 'Odd Rock', 'Nice Land', 'Plains'];
const cards = names.map((name) => ({ name, qty: name === 'Plains' ? 10 : 1, board: 'main', addedBy: 'swipe' }) as DeckCard);
const d = deck({ commanders: [], cards });
const price = (n: string) => cardPrice(d, n);
const order = (sort: Parameters<typeof groupCards>[2], flip = false) => groupCards(cards, 'none', sort, { flip, price })[0].cards.map((c) => c.name);
const pass = (f: Partial<typeof noFilter>) => names.filter((n) => passes(cached(n), { ...noFilter, ...f }, price(n)));

describe('Deck page sorting', () => {
  it('sorts by price dearest first, and cards with no price stay last both ways', () => {
    expect(order('price')).toEqual(['Pricey Angel', 'Nice Land', 'Gold Bear', 'Cheap Bolt', 'Odd Rock', 'Plains']);
    expect(order('price', true)).toEqual(['Cheap Bolt', 'Gold Bear', 'Nice Land', 'Pricey Angel', 'Odd Rock', 'Plains']);
  });
  it('sorts by rarity, popularity, color and date added', () => {
    expect(order('rarity')[0]).toBe('Pricey Angel');
    expect(order('rank').slice(0, 2)).toEqual(['Cheap Bolt', 'Pricey Angel']);
    expect(order('rank', true).at(-1)).toBe('Odd Rock');
    expect(order('color').slice(0, 4)).toEqual(['Pricey Angel', 'Cheap Bolt', 'Gold Bear', 'Odd Rock']);
    expect(order('added')).toEqual([...names].reverse());
    expect(order('name', true)[0]).toBe('Pricey Angel');
  });
  it('leaves the deck itself in its own order', () => { order('price'); expect(cards.map((c) => c.name)).toEqual(names); });
});

describe('Deck page groups', () => {
  it('groups by price band dearest first, basics apart', () => {
    expect(groupCards(cards, 'price', 'mv', { price }).map((g) => g.key)).toEqual(['$20 and Up', '$5 to $20', '$1 to $5', 'Under $1', 'Basic Lands', 'No Price']);
  });
  it('groups by color and rarity, lands last', () => {
    expect(groupCards(cards, 'color', 'mv').map((g) => g.key)).toEqual(['White', 'Red', 'Multicolor', 'Colorless', 'Lands']);
    expect(groupCards(cards, 'rarity', 'mv').map((g) => g.key)).toEqual(['Mythic', 'Rare', 'Uncommon', 'Common', 'Lands']);
  });
  it('puts edges in the higher band', () => { expect([0.99, 1, 5, 20].map(priceBand)).toEqual([0, 1, 2, 3]); expect(bandLabel(0)).toBe('Under $1'); });
  it('totals count copies and leave basics free', () => expect(totalPrice(cards, price)).toBeCloseTo(41.5));
});

describe('Deck page filters', () => {
  it('widens inside a part and narrows across parts', () => {
    expect(pass({ types: ['Instant', 'Creature'] })).toEqual(['Cheap Bolt', 'Pricey Angel', 'Gold Bear']);
    expect(pass({ types: ['Creature'], prices: [1] })).toEqual(['Gold Bear']);
    expect(pass({ types: ['Land'] })).toEqual(['Nice Land', 'Plains']);
    expect(pass({ gc: true })).toEqual(['Pricey Angel']);
  });
  it('mana value and color never bring in lands', () => {
    expect(pass({ mvs: [0] })).toEqual([]);
    expect(pass({ mvs: [7] })).toEqual(['Odd Rock']);
    expect(pass({ colors: ['C'] })).toEqual(['Odd Rock']);
    expect(pass({ colors: ['W'] })).toEqual(['Pricey Angel', 'Gold Bear']);
  });
  it('offers only what the deck has, and each count is what picking it shows', () => {
    const f = facetsOf(cards, price);
    expect(f.types.map((x) => [x.label, x.count])).toEqual([['Creatures', 2], ['Instants', 1], ['Artifacts', 1], ['Lands', 11]]);
    expect(f.mvs.map((x) => x.label)).toEqual(['1', '2', '5', '7+']);
    expect(f.gc).toBe(1);
  });
  it('finds words in the name, type and text, but not inside other words', () => {
    const hit = (q: string) => cards.filter((c) => matchesText(c, q)).map((c) => c.name);
    expect(hit('sacrifice')).toEqual(['Pricey Angel']);
    expect(hit('angel')).toEqual(['Pricey Angel']);
    expect(hit('solves')).toEqual([]);
    expect(hit('')).toHaveLength(names.length);
    expect(matchesText({ name: 'X', tags: ['Ramp'] }, '#ra')).toBe(true);
  });
});

describe('What shows beside a card', () => {
  const prefs = (p: Partial<ViewPrefs>): ViewPrefs => ({ layout: 'list', group: 'type', sort: 'mv', flip: false, show: [], ...p });
  const facts = (n: string, p: Partial<ViewPrefs>) => cardFacts(n, prefs(p), price(n)).map((x) => x.text);
  it('shows what you ticked, plus whatever the deck is sorted by', () => {
    expect(facts('Gold Bear', { show: ['cost', 'price'] })).toEqual(['$3.00']);
    expect(facts('Gold Bear', { show: ['cost'], sort: 'price' })).toEqual(['$3.00']);
    expect(facts('Gold Bear', { show: ['cost'], sort: 'rank' })).toEqual(['#5,000']);
    expect(facts('Gold Bear', { show: [] })).toEqual(['MV 2']);
    expect(facts('Odd Rock', { show: ['cost', 'price'] })).toEqual(['–']);
  });
  it('starts on price for everyone, saved settings from before included', () => {
    const store: Record<string, string> = { 'sf.deckView': JSON.stringify({ layout: 'grid', group: 'role', sort: 'name' }) };
    const had = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => store[k] ?? null }, configurable: true });
    expect(loadPrefs()).toEqual({ layout: 'grid', group: 'role', sort: 'name', flip: false, show: ['cost', 'price'] });
    Object.defineProperty(globalThis, 'localStorage', { value: had, configurable: true });
  });
});
