import { describe, it, expect } from 'vitest';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { swipeDeck } from '../src/engine/swipe';
import { bumpOtagVersion, momentum } from '../src/engine/steer';
import { contrast } from '../src/engine/contrast';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';
import type { Deck } from '../src/data/types';

/** Hydras with {X}, Hydras without, {X} cards that aren't Hydras, and filler. */
function pool() {
  const cards = [];
  for (let i = 0; i < 12; i++) cards.push(card(`X Hydra ${i}`, { typeLine: 'Creature — Hydra', manaCost: '{X}{G}{G}', mv: 2, oracle: 'Trample\nThis creature enters with X +1/+1 counters on it.' }));
  for (let i = 0; i < 6; i++) cards.push(card(`Plain Hydra ${i}`, { typeLine: 'Creature — Hydra', manaCost: '{3}{G}{G}', mv: 5, oracle: 'Trample\nWhenever this creature attacks, put a +1/+1 counter on it.' }));
  for (let i = 0; i < 12; i++) cards.push(card(`X Burn ${i}`, { typeLine: 'Sorcery', manaCost: '{X}{R}', mv: 1, oracle: 'This spell deals X damage to any target.' }));
  for (let i = 0; i < 12; i++) cards.push(card(`X Beast ${i}`, { typeLine: 'Creature — Beast', manaCost: '{X}{G}', mv: 1, oracle: 'This creature enters with X +1/+1 counters on it.' }));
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

  it('a skip that matched one part of your picks and missed another is blamed on fit, not quality', () => {
    pool();
    let d = go(deck({ spice: 2 }), [['X Hydra 0', 'right'], ['X Hydra 1', 'right']]);
    ({ deck: d } = swipeDeck(d, settings, 'X Beast 0', 'left'));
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
});
