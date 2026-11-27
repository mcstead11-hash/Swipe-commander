import { describe, it, expect } from 'vitest';
import { SCENARIOS, load, scenarioDeck, rankScenario, withQuality, evalSettings, type Loaded } from './qualityFixtures';
import { gradeCard, peerIndex, blameFor, gradeWords } from '../src/engine/quality';
import { swipeDeck } from '../src/engine/swipe';
import { momentum } from '../src/engine/steer';
import { directionScore } from '../src/engine/direction';
import { cached, seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { goalFeatures } from '../src/engine/goal';
import type { Scored } from '../src/engine/score';
import type { Deck } from '../src/data/types';
import { card } from './fixtures';

const at = (ranked: Scored[], name: string) => ranked.findIndex((s) => s.card.name === name);
const names = (L: Loaded, kind: string, ranked: Scored[]) => L.sc.rows.filter((r) => r.kind === kind && at(ranked, r.name) >= 0).map((r) => r.name);
/** Strong on-theme cards that aren't tutors held back on purpose early (Sterling Grove, Elvish Clancaller: tuning.phasing). */
const payoffs = (L: Loaded, ranked: Scored[]) => names(L, 'payoff', ranked).filter((n) => !ranked[at(ranked, n)].signals.staplePhase);
const grade = (L: Loaded, d: Deck, name: string) => gradeCard(cached(name)!, L.pool.get(name), d, undefined, peerIndex(L.cards, L.pool));

describe('Quality and Fit grades', () => {
  const L = load(SCENARIOS[0]);
  const d = scenarioDeck(L);
  it('Captain Michael Burnham: on theme, but a weak card', () => {
    const g = grade(L, d, 'Captain Michael Burnham');
    expect(g.quality).toBeLessThan(3);
    expect(g.fit!).toBeGreaterThanOrEqual(8);
    expect(gradeWords(cached('Captain Michael Burnham')!, g).quality).toMatch(/Rarely played \(EDHREC #20,648\)/);
    expect(gradeWords(cached('Captain Michael Burnham')!, g).fit).toBe('A real Landfall card');
  });
  it('real landfall payoffs grade high on both', () => {
    for (const n of ['Lotus Cobra', 'Avenger of Zendikar', 'Rampaging Baloths', 'Valakut Exploration']) {
      const g = grade(L, d, n);
      expect(g.quality, n).toBeGreaterThanOrEqual(7);
      expect(g.fit!, n).toBeGreaterThanOrEqual(8);
    }
  });
  it('good cards that are off theme: high quality, low fit', () => {
    for (const n of ['Terror of the Peaks', 'Old Gnawbone', 'Inferno Titan']) {
      const g = grade(L, d, n);
      expect(g.quality, n).toBeGreaterThanOrEqual(6.5);
      expect(g.fit!, n).toBeLessThanOrEqual(3);
    }
  });
  it('an Elf that doesn\'t care about Elves fits less than one that does', () => {
    const E = load(SCENARIOS[2]);
    const de = scenarioDeck(E);
    expect(grade(E, de, 'Elvish Ranger').fit!).toBeLessThan(grade(E, de, 'Imperious Perfect').fit!);
    expect(grade(E, de, 'Elvish Ranger').quality).toBeLessThan(3);
  });
});

describe.each(SCENARIOS.map((sc) => [sc.key, sc] as const))('%s feed', (_key, sc) => {
  const L = load(sc);
  for (const spice of [1, 2, 3]) {
    it(`spice ${spice}: every weak on-theme card ranks below every strong on-theme card`, () => {
      const ranked = withQuality(true, () => rankScenario(L, scenarioDeck(L, spice)));
      const worstPayoff = Math.max(...payoffs(L, ranked).map((n) => at(ranked, n)));
      for (const w of names(L, 'weak', ranked)) expect(at(ranked, w), w).toBeGreaterThan(worstPayoff);
    });
  }
  it('spice 2: no weak on-theme card in the top 8', () => {
    const ranked = withQuality(true, () => rankScenario(L, scenarioDeck(L, 2)));
    for (const w of names(L, 'weak', ranked)) expect(at(ranked, w), w).toBeGreaterThanOrEqual(8);
  });
  it('spice 5 (Flaming) still keeps the weak cards behind most strong ones', () => {
    const ranked = withQuality(true, () => rankScenario(L, scenarioDeck(L, 5)));
    const pos = payoffs(L, ranked).map((n) => at(ranked, n)).sort((a, b) => a - b);
    const median = pos[Math.floor(pos.length / 2)];
    for (const w of names(L, 'weak', ranked)) expect(at(ranked, w), w).toBeGreaterThan(median);
  });
  it('weak on-theme cards drop compared with the old scoring', () => {
    const d = scenarioDeck(L, 2);
    const before = withQuality(false, () => rankScenario(L, d));
    const after = withQuality(true, () => rankScenario(L, d));
    const sum = (r: Scored[]) => names(L, 'weak', r).reduce((a, n) => a + at(r, n), 0);
    expect(sum(after)).toBeGreaterThan(sum(before));
  });
  it('good off-theme cards and staples don\'t crowd the theme slots', () => {
    const ranked = withQuality(true, () => rankScenario(L, scenarioDeck(L, 2)));
    const top = ranked.slice(0, 12).map((s) => L.kinds.get(s.card.name));
    expect(top.filter((k) => k === 'staple').length).toBe(0);
    expect(top.filter((k) => k === 'offtheme').length).toBeLessThanOrEqual(2);
  });
});

describe('the old scoring had the problem', () => {
  it('landfall: Burnham-class cards sat among the strong payoffs', () => {
    const L = load(SCENARIOS[0]);
    const before = withQuality(false, () => rankScenario(L, scenarioDeck(L, 2)));
    const worstPayoff = Math.max(...payoffs(L, before).map((n) => at(before, n)));
    expect(names(L, 'weak', before).some((w) => at(before, w) < worstPayoff)).toBe(true);
  });
});

describe('a popular card off theme vs a less popular payoff', () => {
  it('the payoff wins once the deck has a theme', () => {
    const L = load(SCENARIOS[0]);
    const d = scenarioDeck(L, 2);
    const pool = new Map(L.pool);
    // Terror of the Peaks as if it were in 45% of this commander's decks
    pool.set('Terror of the Peaks', { name: 'Terror of the Peaks', signals: { 'edhrec.inclusion': 0.45, 'edhrec.synergy': 0.05 }, reasons: [] });
    const ranked = withQuality(true, () => rankScenario({ ...L, pool }, d));
    expect(at(ranked, 'Terror of the Peaks')).toBeGreaterThan(at(ranked, 'Mina and Denn, Wildborn'));
    expect(at(ranked, 'Terror of the Peaks')).toBeGreaterThan(at(ranked, 'Azusa, Lost but Seeking'));
  });
});

describe('a no is blamed on the weaker grade', () => {
  const L = load(SCENARIOS[0]);
  const d = scenarioDeck(L, 2);
  const no = (deck: Deck, name: string, strong = false) => swipeDeck(deck, evalSettings, name, 'left', strong, grade(L, deck, name)).deck;

  it('no on Burnham: quality is blamed, landfall stays, the landfall bar goes up', () => {
    const old = withQuality(false, () => swipeDeck(d, evalSettings, 'Captain Michael Burnham', 'left').deck);
    const now = no(d, 'Captain Michael Burnham');
    const act = now.history.at(-1) as { blame?: string };
    expect(act.blame).toBe('quality');
    expect(Math.abs(now.affinity['theme:landfall'])).toBeLessThan(Math.abs(old.affinity['theme:landfall']) * 0.15);
    expect(now.qualityBars?.landfall).toBeGreaterThan(0);
    expect(no(d, 'Captain Michael Burnham', true).qualityBars!.landfall).toBeGreaterThan(now.qualityBars!.landfall);
  });

  // Any swipe ages the earlier picks' steering a little, so compare with a neutral swipe (a no on an unrelated card).
  const neutral = () => swipeDeck(d, evalSettings, 'Filler RG 0', 'left', false, grade(L, d, 'Filler RG 0')).deck;
  const score = (r: Scored[], n: string) => r.find((s) => s.card.name === n)!.score;

  it('...so the next weak landfall cards drop and the strong ones hold', () => {
    const r0 = withQuality(true, () => rankScenario(L, neutral()));
    const r1 = withQuality(true, () => rankScenario(L, no(d, 'Captain Michael Burnham')));
    for (const w of ['Akoum Hellhound', 'Grove Rumbler', 'Territorial Baloth']) expect(score(r1, w), w).toBeLessThan(score(r0, w));
    for (const p of ['Avenger of Zendikar', 'Rampaging Baloths', 'Valakut Exploration', 'Scute Swarm']) expect(score(r1, p), p).toBeGreaterThan(score(r0, p) - 0.6); // the old scoring: 2 to 4.5 points
  });

  it('...where the old scoring pushed all of landfall down', () => {
    const r0 = withQuality(false, () => rankScenario(L, withQuality(false, neutral)));
    const r1 = withQuality(false, () => rankScenario(L, withQuality(false, () => swipeDeck(d, evalSettings, 'Captain Michael Burnham', 'left').deck)));
    expect(score(r1, 'Avenger of Zendikar')).toBeLessThan(score(r0, 'Avenger of Zendikar') - 2);
  });

  it('...and steering barely pushes away from landfall', () => {
    const old = withQuality(false, () => swipeDeck(d, evalSettings, 'Captain Michael Burnham', 'left').deck);
    const now = no(d, 'Captain Michael Burnham');
    const pull = (deck: Deck) => momentum(deck, L.cards)!.pull.get('theme:landfall') ?? 0;
    const base = pull(neutral());
    expect(base - pull(now)).toBeLessThan((base - pull(old)) * 0.15);
  });

  it('no on a good card that\'s off theme: fit is blamed, its themes go down as before', () => {
    const now = no(d, 'Terror of the Peaks');
    expect((now.history.at(-1) as { blame?: string }).blame).toBe('fit');
    expect(now.qualityBars).toBeUndefined();
    expect((now.history.at(-1) as { learnScale?: number }).learnScale).toBeUndefined();
  });

  it('nos on good landfall cards: a mild push each, and a few in a row do lower landfall', () => {
    let x = d;
    const one = no(x, 'Avenger of Zendikar');
    expect((one.history.at(-1) as { blame?: string }).blame).toBe('soft');
    for (const n of ['Avenger of Zendikar', 'Rampaging Baloths', 'Scute Swarm', 'Valakut Exploration']) x = no(x, n);
    const weakOnly = no(no(no(no(d, 'Captain Michael Burnham'), 'Akoum Hellhound'), 'Grove Rumbler'), 'Territorial Baloth');
    expect(x.affinity['theme:landfall']).toBeLessThan(-0.1);
    expect(x.affinity['theme:landfall']).toBeLessThan(weakOnly.affinity['theme:landfall'] * 5);
  });

  it('taking a card under the bar lowers the bar for its themes', () => {
    const raised = no(d, 'Captain Michael Burnham');
    const took = swipeDeck(raised, evalSettings, 'Retreat to Kazandu', 'right', false, grade(L, raised, 'Retreat to Kazandu')).deck;
    expect(took.qualityBars!.landfall).toBeLessThan(raised.qualityBars!.landfall);
  });

  it('blame rules', () => {
    expect(blameFor({ quality: 2, fit: 9 })).toBe('quality');
    expect(blameFor({ quality: 9, fit: 2 })).toBe('fit');
    expect(blameFor({ quality: 9, fit: 9 })).toBe('soft');
    expect(blameFor({ quality: 3, fit: undefined })).toBe('quality');
  });
});

describe('undo after a no blamed on quality', () => {
  it('restores the Quality bars and taste', () => {
    seedCards([card('Quality Cmdr', { identity: ['R', 'G'], typeLine: 'Legendary Creature — Elemental' }),
      card('Weak Landfall', { identity: ['R'], oracle: 'Landfall — Whenever a land you control enters, this creature gets +1/+1 until end of turn.', keywords: ['Landfall'], edhrecRank: 22000 })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Quality Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['R', 'G'] });
    s.updateDeck({ vision: { picks: [], features: [], goal: 'Landfall', goalFeatures: goalFeatures('Landfall') } });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const before = get();
    s.swipe('Weak Landfall', 'left');
    expect(get().qualityBars?.landfall).toBeGreaterThan(0);
    s.undo();
    expect(get().qualityBars ?? {}).toEqual(before.qualityBars ?? {});
    for (const v of Object.values(get().affinity)) expect(Math.abs(v)).toBeLessThan(0.01); // learn() drops taste under 0.01 as it decays
  });
});

describe('signposts', () => {
  it('a theme\'s flag-bearer is a well-played card', () => {
    const L = load(SCENARIOS[0]);
    expect(directionScore(cached('Rampaging Baloths')!, { name: '', signals: {}, reasons: [] }))
      .toBeGreaterThan(directionScore(cached('Captain Michael Burnham')!, { name: '', signals: {}, reasons: [] }));
    expect(L.cards.length).toBeGreaterThan(0);
  });
});
