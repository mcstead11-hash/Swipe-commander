import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { planFinish, landColors, applyAdds } from '../src/engine/finish';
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
    expect(nonbasics.filter((n) => n.startsWith('Utility')).length).toBeLessThanOrEqual(3);
    const after = deckStats({ ...d, cards: applyAdds(d.cards, plan.adds) });
    expect(after.size).toBe(100);
    expect(after.sources.U).toBeGreaterThan(after.sources.R);
    const q = (n: string) => plan.adds.find((a) => a.name === n)?.qty || 0;
    expect(q('Island')).toBeGreaterThan(q('Mountain'));
    expect(after.sources.R).toBeGreaterThan(0);
  });
});
