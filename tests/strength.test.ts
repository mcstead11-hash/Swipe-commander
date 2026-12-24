import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { strengthIn, strengthOf, strengthWords, playShareOf } from '../src/engine/strength';
import { gradeCard } from '../src/engine/quality';
import { cutOrder, cutsFor } from '../src/engine/cut';
import { deckStats } from '../src/engine/stats';
import { REAL_SAMPLE, HOLDOUT_STRONG, HOLDOUT_WEAK, GIVES_TYPES, cardsFrom } from './strengthCards';
import { baseline, card, deck } from './fixtures';
import type { Card, DeckCard } from '../src/data/types';

/** Matt 2026-12-23: a card's worth can't just be its EDHREC rank. engine/strength.ts reads what it does. */
const v = (c: Card) => strengthOf(c).v;
const strong = cardsFrom(HOLDOUT_STRONG), weak = cardsFrom(HOLDOUT_WEAK), real = cardsFrom(REAL_SAMPLE);
const named = (n: string) => real.find((c) => c.name === n)!;
const entry = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });

describe('what a card does for its mana, from its text alone', () => {
  it('every format staple beats every bulk card, with no play data', () => {
    expect(Math.min(...strong.map(v))).toBeGreaterThan(Math.max(...weak.map(v)));
  });
  it('sorts a random page of real cards sensibly', () => {
    for (const n of ['Burgeoning', 'Bristly Bill, Spine Sower', 'Evolution Sage', 'Dryad of the Ilysian Grove']) expect(v(named(n)), n).toBeGreaterThan(0.6);
    for (const n of ["Gaea's Might", 'Earth Servant', 'Canopy Baloth', 'Eternal Flame', 'Attercop']) expect(v(named(n)), n).toBeLessThan(0.35);
  });
  it('says why in plain words', () => {
    const c = strong.find((x) => x.name === 'Rhystic Study')!;
    expect(strengthWords(c, strengthOf(c))).toBe('Does a lot for 3 mana: repeatable card draw');
    expect(strengthWords(named('Canopy Baloth'), strengthOf(named('Canopy Baloth')))).toMatch(/^Not much for 4 mana/);
  });
});

describe('Quality', () => {
  const plays = { edhrecRank: 24000 };
  const sleeper = card('Sleeper', { ...plays, typeLine: 'Enchantment', mv: 3, oracle: 'Whenever you cast a creature spell, draw a card.' });
  const popularDud = card('Popular Dud', { edhrecRank: 300, typeLine: 'Creature — Bear', mv: 4, power: '2', toughness: '2', oracle: 'Vigilance' });
  it('a rarely played card that does a lot beats a popular one that does little', () => {
    expect(gradeCard(sleeper, undefined, deck()).quality).toBeGreaterThan(gradeCard(popularDud, undefined, deck()).quality);
  });
  it('play data still counts between cards that do the same thing', () => {
    expect(gradeCard({ ...sleeper, edhrecRank: 200 }, undefined, deck()).quality).toBeGreaterThan(gradeCard(sleeper, undefined, deck()).quality);
  });
  it('a card too new to have been played much leans on its text', () => {
    const now = Date.parse('2026-12-23');
    const share = (released?: string) => playShareOf(card('N', { released }), true, now);
    expect(share('2026-12-01')).toBeLessThan(share('2026-06-01'));
    expect(share('2020-01-01')).toBe(share(undefined));
  });
});

describe('what the deck gives a card to work with', () => {
  const lord = card('Elf Lord', { typeLine: 'Creature — Elf', mv: 3, power: '2', toughness: '2', oracle: 'Other Elves you control get +2/+2.' });
  const elves = Array.from({ length: 25 }, (_, i) => card(`Helper Elf ${i}`, { typeLine: 'Creature — Elf', oracle: 'Trample' }));
  const bears = Array.from({ length: 25 }, (_, i) => card(`Lone Bear ${i}`, { typeLine: 'Creature — Bear', oracle: 'Trample' }));
  seedCards([card('Cmdr', { typeLine: 'Legendary Creature — Human' }), lord, ...elves, ...bears]);
  const of = (cs: Card[]) => deck({ cards: cs.map((c) => entry(c.name)) });
  it('an Elf lord is worth more with Elves than without, and says so', () => {
    expect(strengthIn(lord, of(elves)).v).toBeGreaterThan(strengthIn(lord, of(bears)).v + 0.2);
    expect(strengthWords(lord, strengthIn(lord, of(bears)))).toBe('Needs Elves, and this deck has none');
  });
  it('a type the card gives is not one it needs', () => {
    const [ultron] = cardsFrom(GIVES_TYPES);
    const gear = Array.from({ length: 25 }, (_, i) => card(`Gear ${i}`, { typeLine: 'Artifact — Equipment' }));
    seedCards([ultron, ...gear]);
    const s = strengthIn(ultron, of([ultron, ...gear]));
    expect(s.missing).toBeUndefined();
    expect(s.v).toBeGreaterThan(0.62);
    expect(strengthIn(ultron, of([ultron, ...bears])).missing?.label).toBe('artifact'); // what it does need
    for (const oracle of ['Creatures you control are Elf in addition to their other types.', 'When this creature enters, target land becomes a 3/3 green Elf creature.', "You may have this creature enter as a copy of a creature, except it's an Elf."])
      expect(strengthIn(card(oracle, { typeLine: 'Creature — Elf', oracle }), of(bears)).missing, oracle).toBeUndefined();
    // Asking whether something is the type is still a need.
    expect(strengthIn(card('Asker', { typeLine: 'Creature — Elf', oracle: 'Whenever a creature that is an Elf enters, draw a card.' }), of(bears)).missing?.label).toBe('Elf');
  });
});

describe('swapping a new card into a full deck', () => {
  const engine = card('Card Engine', { typeLine: 'Enchantment', mv: 3, oracle: 'Whenever you cast a creature spell, draw a card.', edhrecRank: 24000 });
  const dud = card('Overplayed Dud', { typeLine: 'Creature — Bear', mv: 4, power: '2', toughness: '2', oracle: 'Vigilance', edhrecRank: 500 });
  const incoming = card('Fresh Engine', { typeLine: 'Enchantment', mv: 3, oracle: 'Whenever a creature you control enters, draw a card.', edhrecRank: null });
  const junk = card('Fresh Junk', { typeLine: 'Creature — Bear', mv: 5, power: '1', toughness: '1', oracle: '', edhrecRank: null });
  seedCards([card('Cmdr', { typeLine: 'Legendary Creature — Human' }), card('Forest', { typeLine: 'Basic Land — Forest', isLand: true }), engine, dud, incoming, junk]);
  const d = deck({ cards: [entry('Card Engine'), entry('Overplayed Dud'), entry('Forest', 97)] });
  const swaps = (c: Card) => cutsFor(c, d, cutOrder(d, deckStats(d), baseline, new Map()), { stats: deckStats(d), baseline });
  it('cuts the popular card that does little, not the rarely played one that does a lot, and says why', () => {
    const s = swaps(incoming)[0];
    expect(s.card.name).toBe('Overplayed Dud');
    expect(s.clear).toBe(true);
    expect(s.why).toMatch(/^Not much for 4 mana/);
  });
  it('says so when the new card is no better than anything in the deck', () => {
    const s = swaps(junk)[0];
    expect(s.clear).toBe(false);
    expect(s.why).toMatch(/close call/);
  });
});
