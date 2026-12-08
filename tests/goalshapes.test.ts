import { describe, it, expect } from 'vitest';
import { rank, pickNext, deckFeatureCounts, spiceOf } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached, seedCards } from '../src/data/cards';
import { goalFeatures, goalPlan, goalVision, normalizeGoal } from '../src/engine/goal';
import { featuresOf } from '../src/engine/roles';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';
import type { Deck } from '../src/data/types';

// Goals where the object is the opposite of what you collect, the commander's name in the text, and adverbs read as typos.
const KAMBAL = ['Kambal, Profiteering Mayor'];
const GOAL = 'I want to give my opponents small tokens, and then cheaply or passively, kill those tokens to fuel kamber for a large board of artifacts';

describe('goal shapes', () => {
  it('adverbs are never "fixed" into deck words', () => {
    const t = normalizeGoal('cheaply or passively');
    expect(t).not.toMatch(/cheat|massive/);
  });

  it('the commander\'s name (misspelt too) is left out', () => {
    expect(normalizeGoal('fuel kamber', KAMBAL)).not.toMatch(/kamb/);
    expect(goalFeatures('Muldrotha brings things back', [], undefined, ['Muldrotha, the Gravetide'])).toEqual(goalFeatures('brings things back'));
    // Only the personal name goes: The Ur-Dragon keeps its dragons.
    expect(goalFeatures('The Ur-Dragon and lots of dragons', [], undefined, ['The Ur-Dragon'])).toContain('sub:dragon');
  });

  it('giving opponents things reads as Donate, not your own token makers', () => {
    for (const g of ['give my opponents small tokens', 'give tokens to my opponents', 'hand my opponents creatures']) {
      const f = goalFeatures(g);
      expect(f[0], g).toBe('theme:gifts');
      expect(f, g).not.toContain('theme:tokens');
    }
    expect(goalFeatures('give everyone cards and mana')[0]).toBe('theme:group-hug');
    expect(goalFeatures('give my creatures flying')).not.toContain('otag:donate');
  });

  it('killing little creatures reads as Pingers', () => {
    for (const g of ['kill those tokens', 'pick off their 1/1s', 'passively kill small creatures', 'wipe their tokens']) {
      const f = goalFeatures(g);
      expect(f[0], g).toBe('theme:pingers');
      expect(f, g).not.toContain('theme:tokens');
    }
    expect(goalFeatures('kill my own tokens for value')).not.toContain('theme:pingers');
  });

  it('naming the commander stands for its own mechanics ("fuel Kamber")', () => {
    seedCards([
      card('Kamber, the Plunderer', { identity: ['B'], typeLine: 'Legendary Creature — Vampire Rogue', oracle: 'Partner with Laurine, the Diversion\nLifelink\nWhenever a creature an opponent controls dies, you gain 1 life and create a Blood token.' }),
      card('Laurine, the Diversion', { identity: ['R'], typeLine: 'Legendary Creature — Human Rogue', oracle: 'Partner with Kamber, the Plunderer\nFirst strike\n{2}, Sacrifice an artifact or creature: Goad target creature.' }),
    ]);
    const pair = ['Kamber, the Plunderer', 'Laurine, the Diversion'];
    const plan = goalPlan(GOAL, pair);
    expect(plan.map((s) => s.features[0]).slice(0, 2)).toEqual(['theme:gifts', 'theme:pingers']);
    const fuel = plan.find((s) => s.text.includes('fuel'))!;
    expect(fuel.features).toEqual(expect.arrayContaining(['theme:aristocrats', 'theme:artifact-tokens']));
    const f = goalVision(GOAL, [], pair).goalFeatures;
    expect(f).toEqual(expect.arrayContaining(['theme:gifts', 'theme:pingers', 'theme:aristocrats', 'theme:artifacts']));
    expect(f).not.toContain('theme:cheat');
  });

  it('reads the full Kambal plan step by step', () => {
    const plan = goalPlan(GOAL, KAMBAL);
    expect(plan.map((s) => s.features[0])).toEqual(['theme:gifts', 'theme:pingers', 'otag:synergy-artifact']);
    const f = goalVision(GOAL, [], KAMBAL).goalFeatures;
    expect(f.slice(0, 3)).toEqual(['theme:gifts', 'theme:pingers', 'otag:synergy-artifact']);
    expect(f).not.toContain('theme:cheat');
  });

  it('pinger and small sweeper text earns the Pingers theme', () => {
    expect(featuresOf(card('P1', { typeLine: 'Creature — Human Wizard', oracle: '{T}: This creature deals 1 damage to any target.' }))).toContain('theme:pingers');
    expect(featuresOf(card('P2', { typeLine: 'Enchantment', oracle: '{B}: Pestilence deals 1 damage to each creature and each player.' }))).toContain('theme:pingers');
    expect(featuresOf(card('P3', { typeLine: 'Creature — Wurm', oracle: 'When this creature enters, creatures your opponents control get -2/-2 until end of turn.' }))).toContain('theme:pingers');
    expect(featuresOf(card('P4', { typeLine: 'Instant', oracle: 'This spell deals 3 damage to any target.' }))).not.toContain('theme:pingers');
  });

  it('the swipe feed leads with the specific parts of the plan, not generic token makers', () => {
    const cards = [], cands = new Map<string, Candidate>();
    const add = (name: string, o: Parameters<typeof card>[1], inc: number) => {
      const c = card(name, { identity: ['W', 'B'], ...o }); cards.push(c);
      cands.set(name, { name, signals: { 'edhrec.inclusion': inc, 'edhrec.synergy': 0.3, 'scryfall.popularity': 0.6 }, reasons: [] });
    };
    for (let i = 0; i < 150; i++) add(`Generic ${i}`, { typeLine: 'Creature — Soldier', oracle: 'Vigilance.', mv: 2 + (i % 5), edhrecRank: 300 + i * 10 }, 0.4 + (i % 10) / 30);
    for (let i = 0; i < 120; i++) add(`Tokens ${i}`, { typeLine: 'Sorcery', oracle: 'Create two 1/1 white Soldier creature tokens.', mv: 2 + (i % 4), edhrecRank: 400 + i * 10 }, 0.45 + (i % 10) / 30);
    for (let i = 0; i < 40; i++) add(`Artifact ${i}`, { typeLine: 'Artifact', oracle: 'Whenever another artifact you control enters, you gain 1 life.', mv: 2 + (i % 3), edhrecRank: 900 + i * 20 }, 0.3);
    for (let i = 0; i < 15; i++) add(`Donate ${i}`, { typeLine: 'Enchantment', oracle: 'At the beginning of your upkeep, target opponent creates a 1/1 white Spirit creature token.', mv: 2 + (i % 3), edhrecRank: 3000 + i * 50 }, 0.12);
    for (let i = 0; i < 15; i++) add(`Pinger ${i}`, { typeLine: 'Creature — Human Wizard', oracle: '{T}: This creature deals 1 damage to any target.', mv: 2 + (i % 3), edhrecRank: 3000 + i * 50 }, 0.12);
    seedCards(cards);
    let d: Deck = deck({ identity: ['W', 'B'], commanders: KAMBAL, spice: 3, vision: { picks: [], features: [], ...goalVision(GOAL, cards, KAMBAL) } } as Partial<Deck>);
    let seed = 11;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      const ranked = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, cands), deckFeatures: deckFeatureCounts(d, cached) }, ['W', 'B']);
      const sp = spiceOf(d);
      const next = pickNext(ranked, rng, sp.explore, sp.exploreDepth)!;
      seen.push(next.card.name);
      d = i % 2
        ? { ...d, cards: [...d.cards, { name: next.card.name, qty: 1, board: 'main', addedBy: 'swipe' }] }
        : { ...d, skipped: [...d.skipped, next.card.name], skips: { ...d.skips, [next.card.name]: { n: 1, at: 0 } }, swipeCount: i };
    }
    const n = (p: string) => seen.filter((s) => s.startsWith(p)).length;
    console.log(`first 30: donate ${n('Donate')}, pinger ${n('Pinger')}, artifact ${n('Artifact')}, tokens ${n('Tokens')}, generic ${n('Generic')}`);
    expect(n('Donate')).toBeGreaterThanOrEqual(5);
    expect(n('Pinger')).toBeGreaterThanOrEqual(5);
    expect(n('Donate') + n('Pinger')).toBeGreaterThan(n('Tokens'));
  });
});
