import { describe, it, expect } from 'vitest';
import { scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { card, deck, settings, baseline } from './fixtures';

const ctxFor = (d: ReturnType<typeof deck>) => ({ deck: d, stats: deckStats(d), baseline, settings });
const backed = card('Backed Relic');
const stray = card('Stray Relic');
const cand = { name: 'Backed Relic', signals: { 'edhrec.inclusion': 0.15, 'edhrec.synergy': 0.1 }, reasons: [] };

describe('feed with no deck goal', () => {
  it('prefers a card a source vouches for over one that was only pulled in by a tag', () => {
    const d = deck();
    const a = scoreCard(backed, cand, ctxFor(d));
    const b = scoreCard(stray, { name: 'Stray Relic', signals: {}, reasons: [] }, ctxFor(d));
    expect(b.signals.unbacked).toBe(1);
    expect(a.signals.unbacked).toBeUndefined();
    expect(a.score - b.score).toBeGreaterThan(2);
  });

  it('leaves unbacked cards alone once there is a goal, or at high spice', () => {
    const goal = deck({ vision: { picks: [], features: [], goalFeatures: ['otag:landfall'] } });
    expect(scoreCard(stray, undefined, ctxFor(goal)).signals.unbacked).toBeUndefined();
    expect(scoreCard(stray, undefined, ctxFor(deck({ spice: 5 }))).signals.unbacked).toBeUndefined();
  });
});
