import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { rank } from '../src/engine/score';
import { planFinish } from '../src/engine/finish';
import { varietyLand } from '../src/engine/landFeed';
import { tuning } from '../src/config/tuning';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

// Matt 2026-12-04: "Even at high spice level, good lands should still surface, the spice level should just adjust the variety."
const id = ['U', 'B'] as Card['identity'];
const cmdr = card('Dimir Cmdr', { typeLine: 'Legendary Creature', identity: id, manaCost: '{U}{B}', mv: 2 });
const land = (name: string, rank: number | undefined, oracle = '') => card(name, { typeLine: 'Land', isLand: true, producedMana: ['U', 'B'], identity: id, manaCost: '', mv: 0, edhrecRank: rank, oracle });
const good = [
  land('Polluted Delta', 40, 'Pay 1 life, Sacrifice Polluted Delta: Search your library for an Island or Swamp card.'),
  land('Watery Grave', 90), land('Underground River', 200), land('Drowned Catacomb', 300),
];
const obscure = Array.from({ length: 40 }, (_, i) => land('Odd Land ' + i, i % 2 ? undefined : 8000 + i));
seedCards([cmdr, ...good, ...obscure]);
// Like the store's land load: Scryfall popularity from EDHREC rank.
const pool = new Map([...good, ...obscure].map((c) => [c.name, { name: c.name, reasons: [], signals: { 'scryfall.popularity': c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0 } }]));
const main = (names: string[]): DeckCard[] => names.map((name) => ({ name, qty: 1, board: 'main', addedBy: 'swipe' }));

describe('good lands surface at every spice level', () => {
  for (const spice of [1, 2, 3, 4, 5]) {
    it(`spice ${spice}: fetch and shock lead the land ranking`, () => {
      const d = deck({ commanders: ['Dimir Cmdr'], cards: main([]), spice });
      const ctx = { deck: d, stats: deckStats(d), baseline, settings };
      const ranked = rank([...obscure, ...good], pool, ctx, id).map((s) => s.card.name);
      expect(ranked.slice(0, 4).sort()).toEqual(good.map((c) => c.name).sort());
      expect(ranked[0]).toBe('Polluted Delta');
    });
  }

  it('Finish picks the strong lands at Flaming spice too', () => {
    const d = deck({ commanders: ['Dimir Cmdr'], cards: main([]), spice: 5 });
    const plan = planFinish({ deck: d, baseline, settings, pool, poolCards: [], landCards: [...obscure, ...good], identity: id, combos: { included: [], almost: [] } } as never);
    const names = plan.adds.filter((a) => a.kind === 'land').map((a) => a.name);
    for (const c of good) expect(names).toContain(c.name);
  });
});

describe('spice changes land variety only', () => {
  const list = Array.from({ length: 40 }, (_, i) => i);
  const share = (spice: number) => {
    let deep = 0, s = 12345;
    const rng = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
    for (let i = 0; i < 1000; i++) if (varietyLand(list, spice, rng, 3) !== undefined) deep++;
    return deep / 1000;
  };
  it('spice 1 always takes the best land; higher spice mixes in a few from deeper in the list', () => {
    expect(share(1)).toBe(0);
    expect(share(3)).toBeGreaterThan(share(2));
    expect(share(5)).toBeGreaterThan(share(4));
    expect(share(5)).toBeLessThanOrEqual(tuning.lands.varietyBySpice[5] + 0.05);
  });
  it('variety picks come from past the top few, within the depth', () => {
    let s = 0.5;
    const rng = () => (s = (s + 0.6180339887) % 1);
    for (let i = 0; i < 200; i++) {
      const v = varietyLand(list, 5, rng, 3);
      if (v !== undefined) { expect(v).toBeGreaterThanOrEqual(3); expect(v).toBeLessThan(tuning.lands.varietyDepth); }
    }
  });
});
