import { describe, it, expect } from 'vitest';
import { goalFeatures, goalAvoid, goalVision, phraseRead } from '../src/engine/goal';
import { GOAL_SET, scoreGoals } from '../src/dev/goalset';
import { GOAL_HELDOUT } from '../src/dev/goalheldout';
import { rank, deckFeatureCounts } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached, seedCards } from '../src/data/cards';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';

const read = (t: string) => goalFeatures(t, [], phraseRead(t));

describe('goal phrase lists', () => {
  it('tuning set: reads most plans and every negation', async () => {
    const s = await scoreGoals(read);
    console.log(`tuning set: ${s.full}/${GOAL_SET.length} plans, ${s.stepHits}/${s.steps} steps, negations ${s.negationsOk}/${s.negations}\n` + s.misses.join('\n'));
    expect(s.full).toBeGreaterThanOrEqual(22);
    expect(s.negationsOk).toBe(s.negations);
  });
  it('held-out set (scored only, never tuned against)', async () => {
    const s = await scoreGoals(read, GOAL_HELDOUT);
    console.log(`HELD-OUT: ${s.full}/${GOAL_HELDOUT.length} plans, ${s.stepHits}/${s.steps} steps, negations ${s.negationsOk}/${s.negations}\n` + s.misses.join('\n'));
    expect(s.full).toBeGreaterThanOrEqual(0);
  });
  it('"stop their recursion" asks for graveyard hate and avoids recursion', () => {
    expect(goalFeatures('Stop their recursion')).toContain('otag:graveyard-hate');
    expect(goalFeatures('Stop their recursion')).not.toContain('otag:recursion');
    expect(goalAvoid('Stop their recursion')).toContain('otag:recursion');
    expect(goalAvoid('go wide with tokens but no sacrifice')).toContain('otag:sacrifice-outlet');
    expect(goalVision('go wide with tokens but no sacrifice').goalAvoid).toContain('otag:sacrifice-outlet');
  });
});

describe('goal avoid list in the feed', () => {
  it('pushes down cards with a mechanic the goal says no to', () => {
    const sac = card('Sac Outlet', { identity: ['B'], typeLine: 'Creature — Human', oracle: 'Sacrifice another creature: Scry 1.', mv: 2 });
    const tok = card('Token Maker', { identity: ['B'], typeLine: 'Creature — Human', oracle: 'When this enters, create two 1/1 black Zombie creature tokens.', mv: 2 });
    seedCards([sac, tok]);
    const cands = new Map<string, Candidate>([[sac.name, { name: sac.name, signals: {}, reasons: [] }], [tok.name, { name: tok.name, signals: {}, reasons: [] }]]);
    const score = (goalAvoidList?: string[]) => {
      const d = deck({ vision: { picks: [], features: [], goalAvoid: goalAvoidList } });
      const r = rank([sac, tok], cands, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, cands), deckFeatures: deckFeatureCounts(d, cached) }, ['B']);
      return r.find((x) => x.card.name === sac.name)!.score;
    };
    expect(score(['theme:sacrifice', 'otag:sacrifice-outlet'])).toBeLessThan(score());
  });
});

describe('blind held-out set', async () => {
  const { GOAL_BLIND } = await import('../src/dev/goalblind');
  it('totals only (misses are not printed, so nobody tunes against them)', async () => {
    const s = await scoreGoals(read, GOAL_BLIND);
    console.log(`BLIND: ${s.full}/${GOAL_BLIND.length} plans, ${s.stepHits}/${s.steps} steps, negations ${s.negationsOk}/${s.negations}`);
    expect(s.full).toBeGreaterThanOrEqual(0);
  });
});
