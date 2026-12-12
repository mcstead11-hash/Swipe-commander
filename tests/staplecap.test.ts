import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { planFinish, applyAdds, isOffThemeStaple, chooseSpell, stapleOptions, feedStaplesCapped } from '../src/engine/finish';
import { deckStats, targets } from '../src/engine/stats';
import { scoreCard, deckFeatureCounts, rank, type Scored } from '../src/engine/score';
import { cached } from '../src/data/cards';
import type { Card } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { tuning } from '../src/config/tuning';
import { freeAllowance, rampFits } from '../src/engine/staples';
import { card, deck, settings, baseline } from './fixtures';

// A green elves deck: popular generic staples vs less-played cards that fit the elf theme.
const G = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}' };
const RAMP = 'Search your library for a basic land card, put it onto the battlefield tapped.';
const DRAW = 'Draw two cards.';
const KILL = 'Destroy target creature.';
const cmdr = card('Elf Lord', { typeLine: 'Legendary Creature — Elf', ...G, mv: 3 });
const pool: Card[] = [];
const signals = new Map<string, Candidate>();
// Signals roughly like EDHREC gives them: staples show up in lots of this commander's decks,
// the elf cards less often but on the commander's theme page.
const sig = (c: Card, s: Record<string, number>) => { signals.set(c.name, { name: c.name, signals: s, reasons: [] }); return c; };
const onTheme = (c: Card, inclusion = 0.1) => sig(c, { 'edhrec.theme': 0.2, 'edhrec.inclusion': inclusion });
const jobs = [['Ramp', RAMP, 'Sorcery'], ['Draw', DRAW, 'Sorcery'], ['Kill', KILL, 'Instant']] as const;
for (const [job, oracle, typeLine] of jobs) {
  for (let i = 0; i < 12; i++) pool.push(sig(card(`Staple ${job} ${i}`, { ...G, typeLine, oracle, mv: 2, edhrecRank: 10 + i * 5 }), { 'edhrec.inclusion': 0.6 - i * 0.02 }));
  // On-theme and fairly well played (clears the bar at every spice)
  for (let i = 0; i < 6; i++) pool.push(onTheme(card(`Elf ${job} ${i}`, { ...G, typeLine: 'Creature — Elf', oracle, mv: 3, edhrecRank: 300 + i * 20 })));
  // On-theme deep cuts (only clear the bar at spice 4-5)
  for (let i = 0; i < 6; i++) pool.push(onTheme(card(`Deep Elf ${job} ${i}`, { ...G, typeLine: 'Creature — Elf', oracle, mv: 2, edhrecRank: 4000 + i * 100 }), 0.02));
  // On-theme but clunky: never replaces a 2-mana staple
  pool.push(onTheme(card(`Clunky Elf ${job}`, { ...G, typeLine: 'Creature — Elf', oracle, mv: 6, edhrecRank: 200 })));
}
for (let i = 0; i < 40; i++) pool.push(onTheme(card(`Elf Body ${i}`, { ...G, typeLine: 'Creature — Elf', oracle: 'Elves you control get +1/+1.', mv: (i % 4) + 1, edhrecRank: 500 + i * 30 })));
for (let i = 0; i < 30; i++) pool.push(sig(card(`Generic Good Stuff ${i}`, { ...G, typeLine: 'Artifact', oracle: 'Whenever you cast a spell, scry 1.', mv: 2, edhrecRank: 20 + i * 3 }), { 'edhrec.inclusion': 0.45 }));
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, manaCost: '' });
seedCards([cmdr, forest, ...pool]);

const start = pool.filter((c) => c.name.startsWith('Elf Body')).slice(0, 10);
const input = (spice: number) => ({
  deck: deck({ commanders: ['Elf Lord'], spice, cards: start.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) }),
  baseline, settings, pool: signals, poolCards: pool.filter((c) => !start.includes(c)), landCards: [forest], identity: ['G'] as Card['identity'],
  combos: { included: [], almost: [] },
});

function run(spice: number) {
  const inp = input(spice);
  const plan = planFinish(inp);
  const done = { ...inp.deck, cards: applyAdds(inp.deck.cards, plan.adds) };
  const stats = deckStats(done);
  const ctx = { deck: done, stats, baseline, settings, deckFeatures: deckFeatureCounts(done, cached) };
  const spells = plan.adds.filter((a) => a.kind === 'spell');
  const offStaples = spells.filter((a) => isOffThemeStaple(scoreCard(cached(a.name)!, signals.get(a.name), ctx)));
  return { plan, stats, spells, offStaples, t: targets(baseline, stats) };
}

describe('staple cap by spice (sample elves deck)', () => {
  const mild = run(1), wild = run(5);
  it('caps off-theme staples at the spice share of the fill', () => {
    const slots = mild.spells.length;
    expect(mild.plan.staples.cap).toBe(Math.round(slots * tuning.finish.staples.capBySpice[1]));
    expect(wild.plan.staples.cap).toBe(Math.round(slots * tuning.finish.staples.capBySpice[5]));
    expect(mild.offStaples.length).toBe(mild.plan.staples.added + mild.plan.staples.free);
    expect(mild.plan.staples.added).toBeLessThanOrEqual(mild.plan.staples.cap);
    expect(wild.plan.staples.added).toBeLessThanOrEqual(wild.plan.staples.cap);
    expect(mild.plan.staples.added).toBeGreaterThan(wild.plan.staples.added);
  });
  it('spice 1 keeps the staples; deep cuts only show up at high spice', () => {
    expect(mild.spells.some((a) => a.reason.startsWith('More on theme than'))).toBe(false);
    expect(mild.spells.some((a) => a.name.startsWith('Deep Elf'))).toBe(false);
    expect(wild.spells.some((a) => a.name.startsWith('Deep Elf'))).toBe(true);
  });
  it('never swaps in a clunky card for a cheap staple', () => {
    for (const r of [mild, wild]) expect(r.spells.filter((a) => a.name.startsWith('Clunky') && a.reason.startsWith('More on theme'))).toEqual([]);
  });
  it('still meets the role targets and fills to 100', () => {
    for (const r of [mild, wild]) {
      expect(r.stats.size).toBe(100);
      for (const role of ['ramp', 'draw', 'removal']) expect(r.stats.roles[role]).toBeGreaterThanOrEqual(r.t.roles[role]);
    }
  });
});

describe('swapping a staple for a more thematic card', () => {
  const sc = (name: string, score: number, p: Partial<Card>, sig: Record<string, number> = {}, roles = ['ramp']): Scored =>
    ({ card: card(name, { ...G, typeLine: 'Sorcery', oracle: RAMP, ...p }), score, signals: sig, reasons: [], roles });
  const staple = sc('Big Staple', 5, { mv: 2, edhrecRank: 5 });
  const pick = (ranked: Scored[], spice: number, capped = false, short: string[] = []) => chooseSpell(ranked, { spice, capped, short });
  it('spice 1 always takes the staple; higher spice takes a close, more thematic card', () => {
    const elf = sc('Elf Ramp', 4.6, { mv: 3, edhrecRank: 300 }, { vision: 1 });
    expect(pick([staple, elf], 1)!.s.card.name).toBe('Big Staple');
    expect(pick([staple, elf], 3)).toMatchObject({ s: elf, staple: false, instead: 'Big Staple' });
    expect(pick([staple, elf], 5)!.s).toBe(elf);
  });
  it('a much worse card never takes the slot, even at spice 5', () => {
    const weak = sc('Weak Elf Ramp', 1, { mv: 2, edhrecRank: 300 }, { vision: 1 });
    expect(pick([staple, weak], 5)).toMatchObject({ s: staple, staple: true });
  });
  it('at most 1 more mana than the staple, and only for the same job', () => {
    const pricey = sc('Pricey Elf Ramp', 4.9, { mv: 4, edhrecRank: 300 }, { vision: 1 });
    const offJob = sc('Elf Draw', 4.9, { mv: 2, edhrecRank: 300, oracle: DRAW }, { vision: 1 }, ['draw']);
    expect(pick([staple, pricey, offJob], 5)!.s).toBe(staple);
  });
  it('the popularity bar loosens with spice, so deep cuts can swap in at 4-5', () => {
    const deep = sc('Deep Elf Ramp', 4.6, { mv: 2, edhrecRank: 5000 }, { vision: 1 });
    expect(pick([staple, deep], 3)!.s).toBe(staple);
    expect(pick([staple, deep], 5)!.s).toBe(deep);
  });
  it('over the cap: skips staples, but still fills a short role', () => {
    const other = sc('Elf Body', 3, { mv: 2, oracle: '' }, { vision: 1 }, []);
    expect(pick([staple, other], 1, true)!.s).toBe(other); // ramp not short: skip the staple
    expect(pick([staple, other], 1, true, ['ramp'])).toMatchObject({ s: staple, staple: true }); // short and no decent alternative
    const okRamp = sc('Fine Ramp', 2, { mv: 2, edhrecRank: 400 }, {});
    expect(pick([staple, other, okRamp], 1, true, ['ramp'])!.s).toBe(okRamp); // a decent non-staple fills it instead
  });
});

describe('pick rounds: popularity bar by spice', () => {
  it('on-theme deep cuts clear the bar at spice 5 but not at spice 1', () => {
    const okay = [0, 1, 2].map((i) => card(`Okay Ramp ${i}`, { ...G, typeLine: 'Sorcery', oracle: RAMP, mv: 3, edhrecRank: 500 }));
    seedCards(okay);
    const deep = pool.filter((c) => c.name.startsWith('Deep Elf Ramp'));
    const sigs = new Map(deep.map((c) => [c.name, { name: c.name, signals: { vision: 1 }, reasons: [] }]));
    const names = (spice: number) => stapleOptions({ ...input(spice), pool: sigs, poolCards: [...okay, ...deep] }, 'ramp').map((s) => s.card.name);
    expect(names(1).every((n) => n.startsWith('Okay Ramp'))).toBe(true);
    expect(names(5).every((n) => n.startsWith('Deep Elf Ramp'))).toBe(true);
  });
});

describe('staple cap in the swipe feed', () => {
  // A deck of 20 spells: 12 off-theme ramp staples and 8 elf cards. The first 4 ramp staples are free
  // (1 at spice 5), so 8 count: 40% of the spells.
  const have = [...pool.filter((c) => c.name.startsWith('Staple Ramp')).slice(0, 12), ...pool.filter((c) => c.name.startsWith('Elf Body')).slice(0, 8)];
  const ctxAt = (spice: number) => {
    const d = deck({ commanders: ['Elf Lord'], spice, cards: have.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) });
    const stats = deckStats(d);
    return { deck: d, stats, baseline, settings, phase: 1, deckFeatures: deckFeatureCounts(d, cached) };
  };
  const candidates = pool.filter((c) => !have.includes(c));
  it('caps by spice: 40% counted staples is under the spice 1 share, over the spice 3 and 5 shares', () => {
    expect(feedStaplesCapped(ctxAt(1), signals)).toBe(false);
    expect(feedStaplesCapped(ctxAt(3), signals)).toBe(true);
    expect(feedStaplesCapped(ctxAt(5), signals)).toBe(true);
  });
  it('over the cap, off-theme staples drop in priority but are never hidden', () => {
    const ctx = ctxAt(3);
    const free = rank(candidates, signals, { ...ctx, stapleCapped: false, momentum: null }, ['G']);
    const capped = rank(candidates, signals, { ...ctx, stapleCapped: true, momentum: null }, ['G']);
    const pos = (r: Scored[], n: string) => r.findIndex((s) => s.card.name === n);
    expect(capped.length).toBe(free.length);
    expect(pos(capped, 'Staple Kill 0')).toBeGreaterThan(pos(free, 'Staple Kill 0'));
    expect(pos(capped, 'Staple Kill 0')).toBeGreaterThanOrEqual(0);
    // Card draw is never capped.
    const score = (r: Scored[], n: string) => r.find((s) => s.card.name === n)!.score;
    expect(score(capped, 'Staple Draw 0')).toBe(score(free, 'Staple Draw 0'));
    // On-theme cards aren't touched.
    const elf = (r: Scored[]) => r.find((s) => s.card.name === 'Elf Draw 0')!.score;
    expect(elf(capped)).toBe(elf(free));
  });
});

describe('role-aware cap (draw free, free staples per role, ramp fit)', () => {
  it('free allowances stay the same at every spice', () => {
    expect(freeAllowance(1)).toMatchObject({ removal: 3, ramp: 4, wipe: 2 });
    expect(freeAllowance(5)).toMatchObject({ removal: 3, ramp: 4, wipe: 2, counter: 2 });
  });
  it('card draw staples never count against the cap in Finish', () => {
    const wild = run(5);
    const drawStaples = wild.offStaples.filter((a) => a.name.startsWith('Staple Draw'));
    expect(wild.plan.staples.free).toBeGreaterThanOrEqual(drawStaples.length);
    expect(wild.plan.staples.added).toBeLessThanOrEqual(wild.plan.staples.cap);
  });
  it('an off-theme staple with a free slot goes in even past the cap', () => {
    const sc = (name: string, roles: string[]): Scored => ({ card: card(name, { ...G, typeLine: 'Instant', oracle: KILL, mv: 2, edhrecRank: 5 }), score: 5, signals: {}, reasons: [], roles });
    const swords = sc('Big Removal Staple', ['removal']);
    const body = { ...sc('Elf Body X', []), signals: { vision: 1 }, score: 3 };
    expect(chooseSpell([swords, body], { spice: 1, capped: true, short: [], free: () => 'removal' })).toMatchObject({ s: swords, free: 'removal' });
    expect(chooseSpell([swords, body], { spice: 1, capped: true, short: [] })!.s).toBe(body);
  });
  it('ramp fits when it costs less than the commander, and Cultivate-style fixing wants 3+ colors or a big top end', () => {
    const cultivate = card('Cultivate', { typeLine: 'Sorcery', mv: 3, oracle: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.' });
    const signet = card('Some Signet', { typeLine: 'Artifact', mv: 2, oracle: '{1}, {T}: Add {G}{U}.' });
    expect(rampFits(signet, 4, 2, 0)).toBe(true);
    expect(rampFits(signet, 2, 2, 0)).toBe(false); // 2-mana ramp into a 2-mana commander
    expect(rampFits(signet, 7, 2, 0)).toBe(true); // big commanders take any ramp
    expect(rampFits(cultivate, 5, 1, 0)).toBe(false); // mono-color: the fixing is wasted
    expect(rampFits(cultivate, 5, 3, 0)).toBe(true);
    expect(rampFits(cultivate, 5, 2, 4)).toBe(true); // big top end
  });
});
