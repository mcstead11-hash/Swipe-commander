import { describe, it, expect, vi, afterEach } from 'vitest';
import { goalFeatures, goalPlan, goalAvoid, goalVision, phraseRead } from '../src/engine/goal';
import { readGoalAI, goalVocab, setGoalAI } from '../src/engine/goalAI';
import { GOAL_SET, scoreGoals } from '../src/dev/goalset';
import { rank, deckFeatureCounts } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached, seedCards } from '../src/data/cards';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';

afterEach(() => { vi.unstubAllGlobals(); setGoalAI(true); });

describe('phrase list on fresh win plans', () => {
  it('reads most plans and every negation', async () => {
    const s = await scoreGoals((t) => goalFeatures(t, [], phraseRead(t)));
    console.log(`phrase list: ${s.full}/${GOAL_SET.length} plans, ${s.stepHits}/${s.steps} steps, negations ${s.negationsOk}/${s.negations}\n` + s.misses.join('\n'));
    expect(s.full).toBeGreaterThanOrEqual(22);
    expect(s.negationsOk).toBe(s.negations);
  });
  it('"stop their recursion" asks for graveyard hate and avoids recursion', () => {
    expect(goalFeatures('Stop their recursion')).toContain('otag:graveyard-hate');
    expect(goalFeatures('Stop their recursion')).not.toContain('otag:recursion');
    expect(goalAvoid('Stop their recursion')).toContain('otag:recursion');
    expect(goalAvoid('go wide with tokens but no sacrifice')).toContain('otag:sacrifice-outlet');
  });
});

describe('Claude goal reader', () => {
  it('sends the vocabulary and uses the answer once it arrives', async () => {
    const text = 'Hand my opponents cursed permanents that hurt them';
    expect(goalFeatures(text)).toEqual([]); // the phrase list misses this one
    const fetchMock = vi.fn(async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.goal).toBe(text);
      expect(body.vocab.map((v: string[]) => v[0])).toEqual(expect.arrayContaining(['otag:donate', 'otag:punisher', 'theme:tokens']));
      return new Response(JSON.stringify({ steps: [{ text: 'hand them curses', role: 'engine', features: ['otag:donate'] }, { text: 'hurt them', role: 'finisher', features: ['otag:punisher'] }], avoid: ['otag:lifegain'], tribes: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await readGoalAI(text, ['Zedruu the Greathearted']);
    expect(r?.by).toBe('ai');
    expect(goalFeatures(text)).toEqual(['otag:donate', 'otag:punisher']);
    expect(goalPlan(text).map((s) => s.role)).toEqual(['engine', 'finisher']);
    expect(goalVision(text).goalAvoid).toEqual(['otag:lifegain']);
    await readGoalAI(text); // cached: no second request
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setGoalAI(false);
    expect(goalFeatures(text)).toEqual([]); // off = phrase list only
  });

  it('falls back to the phrase list when the worker is not set up', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"not configured"}', { status: 503 })));
    expect(await readGoalAI('Make tons of tokens and pump them')).toBeNull();
    expect(goalFeatures('Make tons of tokens and pump them')).toContain('otag:synergy-token');
  });

  it('vocabulary only holds mechanics the app can find', () => {
    const v = goalVocab();
    expect(v.length).toBeGreaterThan(60);
    expect(v.length).toBeLessThanOrEqual(400); // worker limit
    for (const [k, label] of v) { expect(k).toMatch(/^(otag|theme|role|kw):[a-z0-9+/-]{1,40}$/); expect(label.length).toBeLessThanOrEqual(60); }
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
