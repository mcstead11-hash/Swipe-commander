import { describe, expect, it } from 'vitest';
import { seedCards } from '../src/data/cards';
import type { Card, Deck, DeckCard } from '../src/data/types';
import { buildStyle, loadedDecks, styleDecks, styleHeadline, styleProgress } from '../src/engine/style';
import { tuning } from '../src/config/tuning';
import { card, deck } from './fixtures';

// Your Style: what a player's finished decks have in common, locked until they've built a few (Matt 2026-12-25).
const cmdr = card('Boss', { typeLine: 'Legendary Creature — Human', identity: ['W'] });
const plains = card('Plains', { typeLine: 'Basic Land — Plains', isLand: true, producedMana: ['W'] });
const make = (n: number, name: string, p: Partial<Card>) => Array.from({ length: n }, (_, i) => card(`${name} ${i}`, { mv: 3, edhrecRank: 5000, ...p }));
const wipes = make(9, 'Wipe', { typeLine: 'Sorcery', oracle: 'Destroy all creatures.' });
const draw = make(10, 'Draw', { typeLine: 'Enchantment', oracle: 'At the beginning of your upkeep, draw two cards.' });
const mdfc = make(6, 'Flip', { typeLine: 'Sorcery // Land', oracle: 'You gain 3 life.', isMdfcLand: true, layout: 'modal_dfc' });
const bears = make(70, 'Bear', { typeLine: 'Creature — Bear' });
const ring = card('Sol Ring', { mv: 1, oracle: '{T}: Add {C}{C}.', producedMana: ['C'], edhrecRank: 1 });
seedCards([cmdr, plains, ring, ...wipes, ...draw, ...mdfc, ...bears]);

const build = (id: string, cards: Card[], p: Partial<Deck> = {}): Deck => {
  const main: DeckCard[] = cards.map((c) => ({ name: c.name, qty: 1, board: 'main', addedBy: 'swipe' }) as DeckCard);
  const lands = 38 - cards.filter((c) => c.isMdfcLand).length;
  const pad = bears.slice(0, 99 - lands - main.length).map((c) => ({ name: c.name, qty: 1, board: 'main', addedBy: 'swipe' }) as DeckCard);
  return deck({ id, name: id, commanders: ['Boss'], cards: [...main, ...pad, { name: 'Plains', qty: lands, board: 'main' } as DeckCard], ...p });
};
const need = tuning.style.decks;
const many = (n: number) => Array.from({ length: n }, (_, i) => build('d' + i, [ring, ...wipes, ...draw]));

describe('unlocking', () => {
  it('opens after 3 finished decks', () => {
    expect(need).toBe(3);
    expect(styleProgress(many(2), {})).toEqual({ have: 2, need: 3, left: 1, open: false, fresh: false });
    expect(styleProgress(many(3), {})).toMatchObject({ left: 0, open: true, fresh: true });
    expect(styleProgress(many(3), { styleSeen: 1 })).toMatchObject({ open: true, fresh: false });
  });
  it('stays open once seen, unless no finished deck is left', () => {
    expect(styleProgress(many(1), { styleSeen: 1 }).open).toBe(true);
    expect(styleProgress([], { styleSeen: 1 }).open).toBe(false);
  });
  it('counts only full decks built here', () => {
    const d = many(1)[0];
    const pasted = { ...d, id: 'p', cards: d.cards.map((c) => ({ ...c, addedBy: 'import' as const })) };
    const short = { ...d, id: 's', cards: d.cards.slice(1) };
    expect(styleDecks([d, pasted, short]).map((x) => x.id)).toEqual(['d0']);
  });
});

describe('habits', () => {
  it('says what stands out and nothing that is typical', () => {
    const s = buildStyle(many(3));
    const by = Object.fromEntries(s.traits.map((t) => [t.key, t]));
    expect(by.wipe.label).toBe('Heavy on Mass Interaction');
    expect(by.wipe.mine).toBe(9);
    expect(by.wipe.per).toHaveLength(3);
    expect(by.wipe.say).toBe('Mass interaction pieces per deck');
    expect(by.wipe.cards[0]).toMatchObject({ decks: 3, card: { name: expect.stringMatching(/^Wipe/) } });
    expect(by.ramp.label).toBe('Light on Ramp');
    expect(by.draw).toBeUndefined(); // 10 is typical
    expect(by.lands).toBeUndefined();
    expect(by.counter).toBeUndefined(); // not blue
    expect(by.protection).toBeUndefined(); // the app itself only aims for one
    expect(s.average.some((r) => r.key === 'counter')).toBe(false);
    expect(s.headline).toMatch(/mass interaction/);
  });
  it('spots MDFC lovers', () => {
    const s = buildStyle(['a', 'b', 'c'].map((id) => build(id, [...draw, ...mdfc])));
    expect(s.traits.map((t) => t.label)).toContain('Loves MDFCs');
    expect(s.traits.map((t) => t.key)).not.toContain('lands'); // they count as lands
  });
  it('one odd deck does not make a habit', () => {
    const plain = [...draw, ...wipes.slice(0, 4)];
    const s = buildStyle([build('a', [...draw, ...wipes, ...mdfc]), build('b', plain), build('c', plain)]);
    expect(s.traits.map((t) => t.key)).not.toContain('wipe');
    expect(s.traits.map((t) => t.key)).not.toContain('mdfc');
  });
  it('leaves out staples and lands from the cards you keep picking', () => {
    const names = buildStyle(many(3)).regulars.map((r) => r.card.name);
    expect(names.length).toBe(tuning.style.regulars);
    expect(names).not.toContain('Sol Ring');
    expect(names).not.toContain('Plains');
  });
  it('says what the mana value number is', () => {
    const big = make(50, 'Titan', { typeLine: 'Creature — Giant', mv: 6 });
    seedCards(big);
    const s = buildStyle(['a', 'b', 'c'].map((id) => build(id, big)));
    const t = s.traits.find((x) => x.key === 'mv')!;
    expect(t.label).toBe('Expensive Spells');
    expect(t.say).toMatch(/^Your average spell costs \d\.\d mana\. Typical is 3\.\d\.$/);
    expect(t.cards[0].card.mv).toBe(6);
    expect(s.curve.mine[6]).toBe(50);
  });
  it('points out the deck that breaks the pattern, and stays quiet when none does', () => {
    const same = [...draw, ...wipes.slice(0, 4)];
    const s = buildStyle([build('a', same), build('b', same), build('c', same), build('x', [...draw, ...wipes, ...mdfc])]);
    expect(s.odd).toMatchObject({ id: 'x', why: '15 sorceries, your others average 4.' });
    expect(s.most!.id).not.toBe('x');
    expect(buildStyle(many(3)).odd).toBeUndefined();
  });
  it('writes the headline', () => {
    expect(styleHeadline([])).toMatch(/^Balanced/);
    expect(styleHeadline(['go light on card draw'])).toBe('You go light on card draw.');
    expect(styleHeadline(['love artifacts', 'run heavy on recursion', 'play expensive spells', 'x'])).toBe('You love artifacts, run heavy on recursion and play expensive spells.');
    expect(styleHeadline(['run heavy on ramp', 'go light on card draw', 'run heavy on removal'])).toBe('You run heavy on ramp and removal, go light on card draw.');
  });
});

describe('when some cards don\'t load', () => {
  const gone = (d: Deck, n: number): Deck => ({ ...d, cards: d.cards.map((c, i) => (i < n ? { ...c, name: `Not Loaded ${i}` } : c)) });
  it('keeps a deck missing a card or two, and leaves out a half-loaded one', () => {
    const [a, b, c] = many(3);
    expect(loadedDecks([a, gone(b, tuning.style.missingOk), gone(c, tuning.style.missingOk + 1)]).map((d) => d.id)).toEqual([a.id, b.id]);
  });
  it('leaves out a deck whose commander is missing', () => {
    expect(loadedDecks([{ ...many(1)[0], commanders: ['Nobody'] }])).toEqual([]);
  });
});
