import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { planFinish, landColors, applyAdds, splitBasics, resplitBasics } from '../src/engine/finish';
import { tuning } from '../src/config/tuning';
import { deckStats } from '../src/engine/stats';
import type { Card } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const id = ['U', 'B', 'R'] as Card['identity'];
const cmdr = card('Grixis Cmdr', { typeLine: 'Legendary Creature', identity: id, manaCost: '{U}{B}{R}', mv: 3 });
// Pips: heavy blue, some black, a little red.
const blue = Array.from({ length: 40 }, (_, i) => card('Blue ' + i, { identity: ['U'], manaCost: '{1}{U}{U}', mv: 3, typeLine: 'Sorcery', oracle: 'Draw two cards.' }));
const black = Array.from({ length: 15 }, (_, i) => card('Black ' + i, { identity: ['B'], manaCost: '{1}{B}', mv: 2, typeLine: 'Instant', oracle: 'Destroy target creature.' }));
const red = Array.from({ length: 6 }, (_, i) => card('Red ' + i, { identity: ['R'], manaCost: '{2}{R}', mv: 3, typeLine: 'Sorcery' }));
const land = (name: string, produced: string[], oracle = '', rank = 500) => card(name, { typeLine: 'Land', isLand: true, producedMana: produced, identity: produced.filter((c) => c !== 'C') as Card['identity'], manaCost: '', mv: 0, oracle, edhrecRank: rank });
// Popular colorless and red-only lands rank first; the blue duals rank lower.
const utility = Array.from({ length: 8 }, (_, i) => land('Utility ' + i, ['C'], '', 10 + i));
const redOnly = Array.from({ length: 6 }, (_, i) => land('Red Land ' + i, ['R'], '', 30 + i));
const duals = Array.from({ length: 10 }, (_, i) => land('UB Dual ' + i, ['U', 'B'], '', 900 + i));
const fetch = land('Blue Fetch', [], 'Pay 1 life, Sacrifice this land: Search your library for an Island or Swamp card, put it onto the battlefield.', 950);
const basics = ['Island', 'Swamp', 'Mountain'].map((n, i) => card(n, { typeLine: 'Basic Land — ' + n, isLand: true, producedMana: [['U', 'B', 'R'][i]], manaCost: '', mv: 0 }));
seedCards([cmdr, ...blue, ...black, ...red, ...utility, ...redOnly, ...duals, fetch, ...basics]);

describe('finish land fixing', () => {
  it('reads fetch lands by the basic types they find', () => {
    expect(landColors(fetch, id)).toEqual(['U', 'B']);
    expect(landColors(land('Wilds', [], 'Search your library for a basic land card, put it onto the battlefield tapped.'), id)).toEqual(id);
    expect(landColors(utility[0], id)).toEqual([]);
  });
  it('skews nonbasics toward the colors the deck needs and splits basics by need', () => {
    const cards = [...blue, ...black, ...red].map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));
    const d = deck({ commanders: ['Grixis Cmdr'], cards });
    const plan = planFinish({ deck: d, baseline, settings, pool: new Map(), poolCards: [], landCards: [...utility, ...redOnly, ...duals, fetch, ...basics], identity: id, combos: { included: [], almost: [] } });
    const nonbasics = plan.adds.filter((a) => a.kind === 'land').map((a) => a.name);
    const fixers = nonbasics.filter((n) => n.startsWith('UB Dual') || n === 'Blue Fetch').length;
    expect(fixers).toBeGreaterThan(nonbasics.length / 2); // the blue duals beat more popular colorless/red lands
    // Land quality ranks top-10 utility lands high now (spice-proof), so a few more of them make it; duals still lead.
    expect(nonbasics.filter((n) => n.startsWith('Utility')).length).toBeLessThanOrEqual(4);
    const after = deckStats({ ...d, cards: applyAdds(d.cards, plan.adds) });
    expect(after.size).toBe(100);
    expect(after.sources.U).toBeGreaterThan(after.sources.R);
    const q = (n: string) => plan.adds.find((a) => a.name === n)?.qty || 0;
    expect(q('Island')).toBeGreaterThan(q('Mountain'));
    expect(after.sources.R).toBeGreaterThan(0);
  });
});

describe('basics split from the finished deck', () => {
  const gr = ['R', 'G'] as Card['identity'];
  const grCmdr = card('Gruul Cmdr', { typeLine: 'Legendary Creature', identity: gr, manaCost: '{2}{R}{G}', mv: 4 });
  const reds = Array.from({ length: 40 }, (_, i) => card('GR Red ' + i, { identity: ['R'], manaCost: '{1}{R}', mv: 2, typeLine: 'Instant' }));
  const greens = Array.from({ length: 22 }, (_, i) => card('GR Green ' + i, { identity: ['G'], manaCost: '{1}{G}', mv: 2, typeLine: 'Sorcery' }));
  const grDuals = Array.from({ length: 12 }, (_, i) => land('GR Dual ' + i, ['R', 'G'], '', 100 + i));
  const mountain = card('Mountain', { typeLine: 'Basic Land — Mountain', isLand: true, producedMana: ['R'], manaCost: '', mv: 0 });
  const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], manaCost: '', mv: 0 });
  seedCards([grCmdr, ...reds, ...greens, ...grDuals, mountain, forest]);
  const main = (cs: Card[]) => cs.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));

  it('gives green basics when Finish adds green spells to a red-only start', () => {
    const d = deck({ commanders: ['Gruul Cmdr'], cards: main(reds) });
    const plan = planFinish({ deck: d, baseline, settings, pool: new Map(), poolCards: greens, landCards: [...grDuals, mountain, forest], identity: gr, combos: { included: [], almost: [] } });
    expect(plan.adds.filter((a) => a.kind === 'spell').length).toBeGreaterThan(10);
    const q = (n: string) => plan.adds.find((a) => a.name === n)?.qty || 0;
    expect(q('Forest')).toBeGreaterThanOrEqual(4);
    expect(q('Mountain')).toBeGreaterThan(q('Forest'));
    const after = deckStats({ ...d, cards: applyAdds(d.cards, plan.adds) });
    expect(after.sources.G).toBeGreaterThanOrEqual(tuning.finish.basics.minSources);
  });

  it('still gives a couple of basics to the minor color when duals cover it on paper', () => {
    const d = deck({ commanders: ['Gruul Cmdr'], cards: main([...reds, ...greens.slice(0, 3), ...grDuals]) });
    const out = splitBasics(20, gr, deckStats(d), d.commanders);
    expect(out.find((b) => b.name === 'Forest')?.qty).toBeGreaterThanOrEqual(tuning.finish.basics.minEach);
    expect(out.reduce((n, b) => n + b.qty, 0)).toBe(20);
  });

  it('re-splits basics when the review swaps red for green', () => {
    const d = deck({ commanders: ['Gruul Cmdr'], cards: main(reds.slice(0, 20)) });
    const redHeavy = resplitBasics(d, gr, main(reds.slice(20, 40)), 25);
    const greenHeavy = resplitBasics(d, gr, main(greens.slice(0, 20)), 25);
    const f = (l: { name: string; qty: number }[]) => l.find((b) => b.name === 'Forest')?.qty || 0;
    expect(f(greenHeavy)).toBeGreaterThan(f(redHeavy));
    expect(greenHeavy.reduce((n, b) => n + b.qty, 0)).toBe(25);
    expect(resplitBasics(d, gr, [], 25, [], ['Forest']).map((b) => b.name)).toEqual(['Mountain']);
  });
});
