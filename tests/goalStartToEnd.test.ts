import { describe, it, expect } from 'vitest';
import { goalVision } from '../src/engine/goal';
import { defaultThemesOn, nextRound, startVision, themeOptions } from '../src/engine/direction';
import { deckFeatureCounts, goalPartsDue, pickFeed, rank } from '../src/engine/score';
import { goalFeaturesOn } from '../src/engine/goalBodies';
import { momentum } from '../src/engine/steer';
import { staplePhase } from '../src/engine/phase';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { applyAdds, planFinish } from '../src/engine/finish';
import { cached, seedCards } from '../src/data/cards';
import type { Card } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { baseline, card, deck, settings } from './fixtures';

// A goal with four parts, from the goal box to the swipe feed (pressure test, 2026-12-26). Sample cards: 25 for each part
// and 150 that answer none, which the commander's page likes better.
const PARTS: Record<string, (i: number) => Parameters<typeof card>[1]> = {
  'theme:counters': () => ({ oracle: 'Whenever another creature you control enters, put a +1/+1 counter on target creature you control.' }),
  'theme:landfall': () => ({ oracle: 'Landfall \u2014 Whenever a land you control enters, you gain 1 life.', keywords: ['Landfall'] }),
  'theme:theft': () => ({ oracle: 'When this creature enters, gain control of target creature an opponent controls for as long as you control this creature.' }),
  'theme:mill': () => ({ oracle: 'Whenever this creature attacks, each opponent mills three cards.' }),
};
const mk = (n: string, i: number, p: Parameters<typeof card>[1]) => card(`${n} ${i}`, { identity: ['G'], typeLine: 'Creature \u2014 Beast', mv: 2 + (i % 4), edhrecRank: 2000 + i * 40, ...p } as Parameters<typeof card>[1]);
const cards: Card[] = [
  ...Object.entries(PARTS).flatMap(([k, p]) => [...Array(25)].map((_, i) => mk(k.slice(6), i, p(i)))),
  ...[...Array(150)].map((_, i) => mk('other', i, { oracle: 'Vigilance' })),
];
seedCards(cards);
const pool = new Map<string, Candidate>(cards.map((c) => [c.name, { name: c.name, reasons: [], signals: { 'edhrec.inclusion': c.name.startsWith('other') ? 0.3 : 0.1, 'edhrec.synergy': 0.1 } }]));
const seeded = (s: number) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;

function play(goal: string, want: (c: Card) => boolean, swipes: number) {
  const r = seeded(11), gv = goalVision(goal, cards);
  const shown = new Set<string>(), picks: Card[] = [];
  let d = deck({});
  for (let i = 0; i < 3; i++) {
    const opts = nextRound(cards, pool, picks, shown, d, new Set(), r, gv.goalFeatures);
    opts.forEach((c) => shown.add(c.name));
    picks.push(...opts.filter(want));
  }
  const opts = themeOptions(gv.goalFeatures, picks, []), on = defaultThemesOn(opts);
  d = { ...d, vision: startVision(gv, opts, (o) => on.has(o.key), picks) };
  const fed: Card[] = [];
  for (let i = 0; i < swipes; i++) {
    const m = momentum(d, cards) ?? null;
    const ranked = rank(cards, pool, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, pool), deckFeatures: deckFeatureCounts(d, cached), momentum: m }, ['G']);
    const c = pickFeed(ranked, d, m, r)!.card;
    fed.push(c);
    d = swipeDeck(d, settings, c.name, want(c) ? 'right' : 'left').deck;
  }
  return { signposts: [...shown].map((n) => cached(n)!), fed, deck: d };
}
const share = (cs: Card[], f: string) => cs.filter((c) => goalFeaturesOn(c, [f]).includes(f)).length / cs.length;
const GOAL = '+1/+1 counters, landfall, theft and mill';

describe('a goal, start to end', () => {
  it('every part reaches the direction rounds and the feed', () => {
    const { signposts, fed } = play(GOAL, (c) => !c.name.startsWith('other'), 40);
    console.log(Object.keys(PARTS).map((f) => `${f} ${Math.round(100 * share(fed, f))}%`).join(', '), '| none', Math.round(100 * fed.filter((c) => c.name.startsWith('other')).length / fed.length) + '%');
    for (const f of Object.keys(PARTS)) {
      expect(share(signposts, f), 'signposts ' + f).toBeGreaterThan(0);
      expect(share(fed, f), 'feed ' + f).toBeGreaterThanOrEqual(0.08);
    }
    expect(fed.filter((c) => c.name.startsWith('other')).length / fed.length).toBeLessThan(0.4);
  });
  it('Finish My Deck keeps every part, from a few swipes on', () => {
    const d = play(GOAL, (c) => !c.name.startsWith('other'), 12).deck;
    const plan = planFinish({ deck: d, baseline, settings, pool, poolCards: cards, landCards: [], identity: ['G'], combos: { included: [], almost: [] } });
    const done = applyAdds(d.cards, plan.adds).map((c) => cached(c.name)).filter((c): c is Card => !!c && !c.isLand);
    console.log('finished', done.length, Object.keys(PARTS).map((f) => `${f} ${Math.round(100 * share(done, f))}%`).join(', '));
    for (const f of Object.keys(PARTS)) expect(share(done, f), 'deck ' + f).toBeGreaterThanOrEqual(0.08);
  });
  it('a part you keep skipping stops getting its turn', () => {
    const { deck: d, fed } = play(GOAL, (c) => !c.name.startsWith('other') && !c.name.startsWith('landfall'), 40);
    expect(fed.filter((c) => c.name.startsWith('landfall')).length).toBeLessThanOrEqual(3);
    expect(goalPartsDue(d).flatMap((p) => p.features)).not.toContain('theme:landfall');
  });
  it('swipes still steer inside the goal: taking only one part brings more of it', () => {
    const all = play(GOAL, (c) => !c.name.startsWith('other'), 30).fed, one = play(GOAL, (c) => c.name.startsWith('mill'), 30).fed;
    console.log('mill', Math.round(100 * share(all, 'theme:mill')) + '%', '->', Math.round(100 * share(one, 'theme:mill')) + '%');
    expect(share(one, 'theme:mill')).toBeGreaterThan(share(all, 'theme:mill') * 1.4);
  });
});
