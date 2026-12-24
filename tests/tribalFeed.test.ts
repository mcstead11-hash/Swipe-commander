import { it, expect } from 'vitest';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { bumpOtagVersion } from '../src/engine/steer';
import { goalFeatures } from '../src/engine/goal';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';
// Matt 2026-12-20: with Advisors in the goal, popular non-Advisors (Life of the Party) still led. Advisors are rarely
// played cards, so the Quality gate muted their goal boost. Now a picked type has its own boost and is judged among its own type.
it('a picked creature type leads the feed even when its cards are rarely played', () => {
  const cards = [];
  for (let i = 0; i < 30; i++) cards.push(card(`Advisor ${i}`, { typeLine: 'Creature — Human Advisor', oracle: 'When this creature enters, scry 1.', mv: 2 + (i % 4), edhrecRank: 6000 + i * 600 }));
  for (let i = 0; i < 150; i++) cards.push(card(`Good ${i}`, { typeLine: i % 2 ? 'Creature — Elemental' : 'Instant', oracle: i % 3 ? 'Sacrifice a creature: Each opponent loses 1 life.' : 'Goad target creature.', mv: 2 + (i % 4), edhrecRank: 200 + i * 40 }));
  seedCards(cards); bumpOtagVersion();
  const cands = new Map<string, Candidate>(cards.map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Good') ? 0.25 : 0.02, 'edhrec.synergy': c.name.startsWith('Good') ? 0.2 : 0.05 }, reasons: [] }]));
  const g = 'Build around Tribal, Aristocrats, Advisors';
  const d = deck({ spice: 3, vision: { picks: [], features: [], goal: g, goalFeatures: goalFeatures(g, cards) } });
  const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
  expect(r.slice(0, 10).filter((x) => x.card.name.startsWith('Advisor')).length).toBeGreaterThanOrEqual(8);
  expect(r.slice(0, 40).filter((x) => x.card.name.startsWith('Advisor')).length).toBeLessThan(30); // the weakest still wait
  const a = r.find((x) => x.card.name === 'Advisor 3')!;
  expect(a.grades?.peerJob).toBe('sub:advisor');
  expect(a.reasons[0]).toBe('Your tribe: Advisors');
});
