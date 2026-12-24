import { describe, it, expect } from 'vitest';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { swipeDeck } from '../src/engine/swipe';
import { bumpOtagVersion, momentum, steerScore, sideTheme } from '../src/engine/steer';
import { tribePlural, wantsTribe, toggleTribe, tribeInGoal, tribeOptions, goalTribes } from '../src/engine/tribes';
import { goalFeatures, challengeChip } from '../src/engine/goal';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';

// Advisors whose text never says "Advisor": picking them used to steer nothing (Matt 2026-12-20, Volo + Street Urchin).
function pool() {
  const cards = [];
  for (let i = 0; i < 20; i++) cards.push(card(`Advisor ${i}`, { typeLine: 'Creature — Human Advisor', oracle: 'When this creature enters, scry 1.', mv: 2 + (i % 4) }));
  for (let i = 0; i < 30; i++) cards.push(card(`Human ${i}`, { typeLine: 'Creature — Human Soldier', oracle: 'Vigilance.', mv: 2 + (i % 4) }));
  for (let i = 0; i < 150; i++) cards.push(card(`Generic ${i}`, { typeLine: 'Creature — Beast', oracle: 'Trample.', mv: 2 + (i % 4) }));
  cards.push(card('Cmdr', { typeLine: 'Legendary Creature — Human Wizard', oracle: 'Draw a card.' }));
  seedCards(cards);
  bumpOtagVersion();
  const cands = new Map<string, Candidate>(cards.map((c, i) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Generic') ? 0.6 - i / 1000 : 0.2 }, reasons: [] }]));
  return { cards, cands };
}

describe('creature type names', () => {
  it('plurals read like people say them', () => {
    expect(tribePlural('advisor')).toBe('Advisors');
    expect(tribePlural('sub:elf')).toBe('Elves');
    expect(tribePlural('sphinx')).toBe('Sphinxes');
    expect(tribePlural('fairy')).toBe('Fairies');
    expect(tribePlural('merfolk')).toBe('Merfolk');
  });
  it('knows when a goal is tribal', () => {
    expect(wantsTribe('Build around Tribal, Aristocrats')).toBe(true);
    expect(wantsTribe('kindred zombies')).toBe(true);
    expect(wantsTribe('Make tokens')).toBe(false);
    expect(challengeChip('One creature type')).toBe('Tribal');
  });
});

describe('picking a creature type', () => {
  it('goes into the goal as its plural and comes back out as a creature type', () => {
    const { cards } = pool();
    const g = toggleTribe('Build around Tribal, Aristocrats', 'sub:advisor');
    expect(g).toBe('Build around Tribal, Aristocrats, Advisors');
    expect(tribeInGoal(g, 'sub:advisor')).toBe(true);
    expect(goalTribes(g, cards)).toEqual(['sub:advisor']);
    expect(goalFeatures(g, cards)).toContain('theme:tribal');
    expect(toggleTribe(g, 'sub:advisor')).toBe('Build around Tribal, Aristocrats');
    expect(toggleTribe('Tribal, advisor', 'sub:advisor')).toBe('Tribal');
  });
  it('offers the commander\'s own types first, then the pool\'s biggest', () => {
    const { cards } = pool();
    const opts = tribeOptions([cards.find((c) => c.name === 'Cmdr')!], cards);
    expect(opts.slice(0, 2).map((o) => o.label).sort()).toEqual(['Humans', 'Wizards']);
    expect(opts.map((o) => o.label).slice(2, 5)).toEqual(['Beasts', 'Soldiers', 'Advisors']);
  });
  it('the picked type leads the feed', () => {
    const { cards, cands } = pool();
    const d = deck({ spice: 2, vision: { picks: [], features: [], goal: 'Tribal, Advisors', goalFeatures: goalFeatures('Tribal, Advisors', cards) } });
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    expect(r.slice(0, 5).every((x) => x.card.name.startsWith('Advisor'))).toBe(true);
  });
});

describe('creature types you keep picking steer the feed', () => {
  it('two Advisor picks pull more Advisors, though no card names the type', () => {
    const { cards, cands } = pool();
    let d = deck({ spice: 2 });
    const before = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    ({ deck: d } = swipeDeck(d, settings, 'Advisor 0', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Advisor 1', 'right'));
    const m = momentum(d, cards)!;
    expect(m.tribes?.has('sub:advisor')).toBe(true);
    expect(steerScore(cards.find((c) => c.name === 'Advisor 7')!, m).value).toBeGreaterThan(0.3);
    expect(steerScore(cards.find((c) => c.name === 'Generic 7')!, m).value).toBe(0);
    const after = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings, momentum: m }, []);
    const pos = (r: typeof before, n: string) => r.findIndex((x) => x.card.name === n);
    expect(pos(after, 'Advisor 7')).toBeLessThan(pos(before, 'Advisor 7'));
    expect(after.slice(0, 5).every((x) => x.card.name.startsWith('Advisor'))).toBe(true);
  });
  it('a common type (Human) needs most of your picks, and one pick is never a tribe', () => {
    const { cards } = pool();
    let d = deck({ spice: 2 });
    ({ deck: d } = swipeDeck(d, settings, 'Advisor 0', 'right'));
    expect(momentum(d, cards)?.tribes?.has('sub:advisor') ?? false).toBe(false);
    ({ deck: d } = swipeDeck(d, settings, 'Generic 0', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Generic 1', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Human 0', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Generic 2', 'right'));
    const m = momentum(d, cards)!;
    expect(m.tribes?.has('sub:human')).toBe(false); // 2 of 5 picks are Human: not enough for a type that's everywhere
    expect(m.tribes?.has('sub:beast')).toBe(true);
  });
  it('offers "You keep picking Advisors" once you pick three', () => {
    const { cards } = pool();
    let d = deck({ spice: 2, vision: { picks: [], features: [], goal: 'Aristocrats', goalFeatures: ['theme:aristocrats'] } });
    for (const n of ['Advisor 0', 'Advisor 1', 'Advisor 2']) ({ deck: d } = swipeDeck(d, settings, n, 'right'));
    expect(sideTheme(d, momentum(d, cards), 3)?.feature).toBe('sub:advisor');
  });
});
