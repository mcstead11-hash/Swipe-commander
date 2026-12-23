import { describe, it, expect } from 'vitest';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { swipeDeck } from '../src/engine/swipe';
import { bumpOtagVersion, momentum } from '../src/engine/steer';
import { contrast, splitProbe, probeTheme } from '../src/engine/contrast';
import { tuning } from '../src/config/tuning';
import { pickFeed } from '../src/engine/score';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';
import type { Deck } from '../src/data/types';

/** Good enough cards that a no is about the trait, not the card (Quality reads the body too). */
const BIG = { power: '10', toughness: '10' };

/** Hydras with {X}, Hydras without, {X} cards that aren't Hydras, and filler. */
function pool() {
  const cards = [];
  for (let i = 0; i < 12; i++) cards.push(card(`X Hydra ${i}`, { typeLine: 'Creature — Hydra', ...BIG, manaCost: '{X}{G}{G}', mv: 2, oracle: 'Trample\nThis creature enters with X +1/+1 counters on it.' }));
  for (let i = 0; i < 6; i++) cards.push(card(`Plain Hydra ${i}`, { typeLine: 'Creature — Hydra', ...BIG, manaCost: '{3}{G}{G}', mv: 5, oracle: 'Trample\nWhenever this creature attacks, put a +1/+1 counter on it.' }));
  for (let i = 0; i < 12; i++) cards.push(card(`X Burn ${i}`, { typeLine: 'Sorcery', manaCost: '{X}{R}', mv: 1, oracle: 'This spell deals X damage to each creature.' }));
  for (let i = 0; i < 12; i++) cards.push(card(`X Beast ${i}`, { typeLine: 'Creature — Beast', ...BIG, manaCost: '{X}{G}', mv: 1, oracle: 'This creature enters with X +1/+1 counters on it.' }));
  for (let i = 0; i < 80; i++) cards.push(card(`Filler ${i}`, { typeLine: 'Creature — Bear', manaCost: '{1}{G}', mv: 2, oracle: 'Vigilance.' }));
  seedCards(cards);
  bumpOtagVersion();
  const cands = new Map<string, Candidate>(cards.map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': 0.3 }, reasons: [] }]));
  return { cards, cands };
}

const go = (d: Deck, names: [string, 'right' | 'left'][]) => {
  for (const [n, dir] of names) ({ deck: d } = swipeDeck(d, settings, n, dir));
  return d;
};

describe('trait contrast: learning which part of your picks you want', () => {
  it('picking Hydras then skipping {X} non-Hydras steers to Hydras, not {X} costs', () => {
    const { cards, cands } = pool();
    const picked = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Hydra 1', 'right'], ['X Hydra 2', 'right']]);
    const ctx = (d: Deck) => ({ deck: d, stats: deckStats(d), baseline, settings });
    const before = rank(cards, cands, ctx(picked), []);
    const steer = (r: typeof before, n: string) => r.find((x) => x.card.name === n)!.signals.steer ?? 0;

    expect(contrast(picked)).toBeUndefined(); // nothing to contrast yet

    const d = go(picked, [['X Burn 0', 'left'], ['X Beast 0', 'left']]);
    const c = contrast(d)!;
    expect(c.want.get('sub:hydra')).toBeGreaterThan(0.5);
    expect(c.decoy.get('cost:x')).toBeGreaterThan(0.5);

    const after = rank(cards, cands, ctx(d), []);
    // {X} cards that aren't Hydras lose their pull; Hydras without {X} gain.
    expect(steer(after, 'X Beast 5')).toBeLessThan(steer(before, 'X Beast 5'));
    expect(steer(after, 'X Burn 5')).toBeLessThan(0);
    expect(steer(after, 'Plain Hydra 0')).toBeGreaterThan(steer(before, 'Plain Hydra 0'));
    const top = after.slice(0, 10).map((x) => x.card.name);
    expect(top.every((n) => n.includes('Hydra'))).toBe(true);
    expect(top.some((n) => n.startsWith('Plain Hydra'))).toBe(true);
    const hydra = after.find((x) => x.card.name === 'Plain Hydra 0')!;
    expect(hydra.reasons[0]).toMatch(/What your picks have in common: Hydra/);
    // Steer, never hide: the {X} cards are still in the feed.
    expect(after.some((x) => x.card.name === 'X Beast 5')).toBe(true);
  });

  it('works for any trait: picks share an {X} cost across types, skipped Hydras without {X} teach "the {X} part"', () => {
    const { cards, cands } = pool();
    const d = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Beast 0', 'right'], ['X Hydra 1', 'right'], ['X Beast 1', 'right'],
      ['Plain Hydra 0', 'left'], ['Plain Hydra 1', 'left']]);
    const c = contrast(d)!;
    expect(c.want.get('cost:x')).toBeGreaterThan(0.5);
    expect(c.want.has('sub:hydra')).toBe(false);
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    const pos = (n: string) => r.findIndex((x) => x.card.name === n);
    expect(pos('X Beast 5')).toBeLessThan(pos('Plain Hydra 3'));
  });

  it('once the lesson is clear, a skip with only the not-enough part is blamed on fit, not quality', () => {
    pool();
    let d = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Hydra 1', 'right'], ['X Burn 0', 'left'], ['X Beast 0', 'left']]);
    ({ deck: d } = swipeDeck(d, settings, 'X Beast 1', 'left'));
    const last = d.history[d.history.length - 1];
    expect(last.kind === 'swipe' && last.blame).toBe('fit');
  });

  it('picking a card without the wanted trait weakens the lesson', () => {
    pool();
    const d = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Hydra 1', 'right'], ['X Hydra 2', 'right'], ['X Burn 0', 'left'], ['X Beast 0', 'left']]);
    const strong = contrast(d)!.want.get('sub:hydra')!;
    const later = go(d, [['X Beast 1', 'right'], ['X Beast 2', 'right'], ['X Burn 1', 'right']]);
    expect(contrast(later)?.want.get('sub:hydra') ?? 0).toBeLessThan(strong);
  });

  it('momentum carries the contrast so the {X} pull from Hydra picks fades', () => {
    const { cards } = pool();
    const picked = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Hydra 1', 'right'], ['X Hydra 2', 'right']]);
    const d = go(picked, [['X Burn 0', 'left'], ['X Beast 0', 'left']]);
    expect(momentum(d, cards)!.contrast).toBeDefined();
  });

  it('one pick is enough: a two-mechanic card, then skips that only share one mechanic, teach the other fast', () => {
    const cards = [card('Both Card', { typeLine: 'Creature — Elf Druid', oracle: 'Landfall — Whenever a land you control enters, proliferate.', mv: 3 })];
    for (let i = 0; i < 20; i++) cards.push(card(`Land Payoff ${i}`, { typeLine: 'Creature — Elemental', ...BIG, oracle: 'Landfall — Whenever a land you control enters, you gain 1 life.', mv: 3 }));
    for (let i = 0; i < 20; i++) cards.push(card(`Counter Card ${i}`, { typeLine: 'Instant', oracle: 'Proliferate. Draw a card.', mv: 2 }));
    for (let i = 0; i < 60; i++) cards.push(card(`Elf ${i}`, { typeLine: 'Creature — Elf', oracle: 'Vigilance.', mv: 2 }));
    seedCards(cards);
    bumpOtagVersion();
    const cands = new Map<string, Candidate>(cards.map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': 0.3 }, reasons: [] }]));
    // The pick was a while back, with unrelated swipes after it.
    let d = go(deck({ spice: 2 }), [['Both Card', 'right'], ['Elf 0', 'left'], ['Elf 1', 'left'], ['Elf 2', 'left'], ['Elf 3', 'left'], ['Elf 4', 'left']]);
    d = go(d, [['Land Payoff 0', 'left']]);
    expect(contrast(d)).toBeUndefined(); // one skip could be about that card
    d = go(d, [['Land Payoff 1', 'left']]);
    const c1 = contrast(d)!;
    expect([...c1.want.keys()].some((t) => /prolif/.test(t))).toBe(true);
    expect(c1.want.has('sub:elf')).toBe(false); // one Elf pick isn't a vote for Elves
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    const top = r.slice(0, 8).map((x) => x.card.name);
    expect(top.every((n) => n.startsWith('Counter Card'))).toBe(true);
    expect(r.some((x) => x.card.name === 'Land Payoff 5')).toBe(true); // never hidden
  });

  it('split probe (off by default): after a two-theme pick both themes take turns, then the feed leans toward the one you take', () => {
    const cards = [card('Both Card', { typeLine: 'Creature — Elf Druid', oracle: 'Landfall — Whenever a land you control enters, proliferate.', mv: 3 })];
    for (let i = 0; i < 20; i++) cards.push(card(`Land Payoff ${i}`, { typeLine: 'Creature — Elemental', ...BIG, oracle: 'Landfall — Whenever a land you control enters, you gain 1 life.', mv: 3 }));
    for (let i = 0; i < 20; i++) cards.push(card(`Counter Card ${i}`, { typeLine: 'Instant', oracle: 'Proliferate. Draw a card.', mv: 2 }));
    seedCards(cards);
    bumpOtagVersion();
    // Landfall cards rank far above proliferate ones (popularity), as in a landfall-heavy pool.
    const cands = new Map<string, Candidate>(cards.map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Land') ? 0.9 : 0.05 }, reasons: [] }]));
    let d = deck({ spice: 2 });
    ({ deck: d } = swipeDeck(d, settings, 'Both Card', 'right', true)); // swipe up: a strong pick
    expect(splitProbe(d)).toBeUndefined(); // off by default
    tuning.steering.contrast.probe.on = true;
    d = { ...d, history: [...d.history] };
    const p0 = splitProbe(d)!;
    expect(p0.themes).toEqual(expect.arrayContaining(['landfall', 'proliferate']));
    expect(p0.share[0]).toBeCloseTo(0.5);
    const feed = (x: typeof d) => rank(cards, cands, { deck: x, stats: deckStats(x), baseline, settings }, []);
    // The next three cards (current + queued) alternate between the two themes.
    const r = feed(d);
    const next = [0, 1, 2, 3].map((k) => pickFeed(r, d, null, () => 0.5, 0, 1, undefined, k)!.card.name);
    expect(next.filter((n) => n.startsWith('Counter')).length).toBe(2);
    // Say no to landfall cards and yes to a proliferate one: the split leans to proliferate, then settles.
    d = go(d, [['Land Payoff 0', 'left'], ['Counter Card 0', 'right']]);
    const p1 = splitProbe(d)!;
    const prol = p1.themes.indexOf('proliferate');
    expect(p1.share[prol]).toBeGreaterThan(0.6);
    d = go(d, [['Land Payoff 1', 'left'], ['Counter Card 1', 'right']]);
    const r2 = feed(d);
    const lean = [0, 1, 2, 3].map((k) => pickFeed(r2, d, null, () => 0.5, 0, 1, undefined, k)!.card.name);
    expect(lean.filter((n) => n.startsWith('Counter')).length).toBeGreaterThanOrEqual(3); // weighted toward proliferate
    d = go(d, [['Land Payoff 2', 'left']]);
    expect(probeTheme(splitProbe(d)!)).toBeUndefined(); // settled: steering + contrast take over
    const top = feed(d).slice(0, 6).map((x) => x.card.name);
    expect(top.filter((n) => n.startsWith('Counter')).length).toBeGreaterThanOrEqual(4);
    tuning.steering.contrast.probe.on = false;
  });

  it('a normal pick whose themes the deck already has plenty of starts no split', () => {
    const cards = [card('Both Card', { typeLine: 'Creature — Elf Druid', oracle: 'Landfall — Whenever a land you control enters, proliferate.', mv: 3 })];
    for (let i = 0; i < 8; i++) cards.push(card(`Land Prolif ${i}`, { typeLine: 'Creature — Elemental', ...BIG, oracle: 'Landfall — Whenever a land you control enters, proliferate.', mv: 3 }));
    seedCards(cards);
    const d = go(deck({ spice: 2, cards: Array.from({ length: 8 }, (_, i) => ({ name: `Land Prolif ${i}`, qty: 1, board: 'main' as const })) }), [['Both Card', 'right']]);
    expect(splitProbe(d)).toBeUndefined();
  });
});
