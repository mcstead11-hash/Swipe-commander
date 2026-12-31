import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { buildReveal, curveAvg, headline, interactionLine, paceLine, revealDue, shortName } from '../src/engine/reveal';
import { readAverage } from '../src/sources/edhrec';
import { deckStats, landTarget } from '../src/engine/stats';
import { shareCounts, shareThemes } from '../src/engine/share';
import type { Candidate } from '../src/sources/types';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck, baseline } from './fixtures';

// Finished-deck reveal: the payoff screen when a deck reaches 100.
const LF = (i: number) => card('Landfall ' + i, { typeLine: 'Creature — Beast', oracle: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature.', keywords: ['Landfall'], mv: 3 });
const filler = (i: number) => card('Filler ' + i, { typeLine: 'Artifact', oracle: '{T}: Add {C}.', producedMana: ['C'], mv: 2 });
const cmdr = card("Omnath, Locus of Rage", { typeLine: 'Legendary Creature — Elemental', oracle: 'Landfall — Whenever a land you control enters, create a 5/5 red and green Elemental creature token.', identity: ['R', 'G'] });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'] });
const all: Card[] = [cmdr, forest, ...Array.from({ length: 20 }, (_, i) => LF(i)), ...Array.from({ length: 41 }, (_, i) => filler(i))];
seedCards(all);
const main = (names: [string, number][]): DeckCard[] => names.map(([name, qty]) => ({ name, qty, board: 'main' }));
const full = () => deck({
  commanders: [cmdr.name],
  cards: main([...Array.from({ length: 20 }, (_, i) => ['Landfall ' + i, 1] as [string, number]), ...Array.from({ length: 41 }, (_, i) => ['Filler ' + i, 1] as [string, number]), ['Forest', 38]]),
});

describe('when the reveal shows', () => {
  it('only on the change to exactly 100, build decks, once', () => {
    const d = full();
    const s = deckStats(d);
    expect(s.size).toBe(100);
    expect(revealDue(d, s, 99)).toBe(true);
    expect(revealDue(d, s, 101)).toBe(true); // cut back down to 100
    expect(revealDue(d, s, 100)).toBe(false);
    expect(revealDue(d, s, undefined)).toBe(false); // opening a deck that's already done
    expect(revealDue({ ...d, revealSeen: 1 }, s, 99)).toBe(false);
    expect(revealDue({ ...d, mode: 'upgrade' }, s, 99)).toBe(false);
    expect(revealDue(d, { size: 99 }, 98)).toBe(false);
  });
});

describe('plain-words plan', () => {
  it('names the commander and themes without AI', () => {
    expect(shortName(["Atraxa, Praetors' Voice"])).toBe('Atraxa');
    expect(shortName(['Ishai, Ojutai Dragonspeaker', 'Kraum, Ludevic\'s Opus'])).toBe('Ishai & Kraum');
    expect(headline([], ['Atraxa, Praetors\' Voice'])).toBe('Strong cards that back up Atraxa.');
    expect(headline(['Landfall'], ['Omnath, Locus of Rage'])).toBe('Landfall through and through, led by Omnath.');
    expect(headline(['Tokens', 'Sacrifice', 'Aristocrats', 'Lifegain'], ['X'])).toBe('Tokens first, backed by Sacrifice and Aristocrats.');
    expect(paceLine(2.2)).toMatch(/early/);
    expect(paceLine(3)).toBe(''); // true of most decks: says nothing
    expect(paceLine(4.2)).toBe('');
    expect(interactionLine(11, 12)).toBe('');
    expect(interactionLine(5, 12)).toMatch(/^Light/);
    expect(interactionLine(14, 12)).toMatch(/^Plenty/);
  });
  it('builds the whole reveal from the deck', () => {
    const d = { ...full(), vision: { picks: [], features: [], goal: 'make lands enter and swing with big elementals' } };
    const pool = new Map<string, Candidate>([
      ['Landfall 3', { name: 'Landfall 3', signals: { 'edhrec.inclusion': 0.6, 'edhrec.synergy': 0.5 }, reasons: [] }],
      ['Filler 1', { name: 'Filler 1', signals: { 'edhrec.inclusion': 0.4 }, reasons: [] }],
    ]);
    const avg = readAverage({ land: 37, creature: 30, instant: 8, panels: { mana_curve: { 0: 0, 1: 8, 2: 16, 3: 16, 4: 10, 5: 5, 6: 3, 7: 1 } }, container: { json_dict: { card: { num_decks: 1234 } } } })!;
    const r = buildReveal({ deck: d, stats: deckStats(d), baseline, identity: ['R', 'G'], combos: [], pool, avg });
    expect(r.headline).toMatch(/^Landfall/);
    expect(r.themes[0].label).toBe('Landfall');
    expect(r.plan.length).toBeGreaterThan(0);
    expect(r.stars).toHaveLength(5);
    expect(r.stars[0].card.name).toBe('Landfall 3'); // high synergy on the commander's page
    expect(r.stars[0].why).toMatch(/Signature card for Omnath/);
    const lands = r.compare.find((c) => c.label === 'Lands')!;
    expect(lands).toMatchObject({ yours: '38', typical: '37', diff: 'par' });
    const creatures = r.compare.find((c) => c.label === 'Creatures')!;
    expect(creatures).toMatchObject({ yours: '20', typical: '30', diff: 'fewer' });
    expect(r.compare.some((c) => c.label === 'Ramp')).toBe(true);
    expect(r.compareFrom.edhrecDecks).toBe(1234);
    expect(r.edhrec).toEqual({ regulars: 2, own: 59, total: 61 });
  });
  it('falls back to typical counts without EDHREC', () => {
    const d = full();
    const r = buildReveal({ deck: d, stats: deckStats(d), baseline, identity: ['R', 'G'], combos: [] });
    expect(r.compare.find((c) => c.label === 'Creatures')).toBeUndefined();
    expect(r.compare.find((c) => c.label === 'Lands')!.typical).toBe(String(landTarget(deckStats(d))));
    expect(r.edhrec).toBeUndefined();
    expect(r.stars.length).toBe(5);
  });
});

// Matt 2026-12-31: a deck must never show two different numbers. The share picture used to round 8.5 ramp to 9.
describe('the share picture agrees with the finished-deck screen', () => {
  it('shows the same numbers and themes for one deck, half counts included', () => {
    const d = full();
    const real = deckStats(d);
    for (const half of [0, 0.5]) {
      const stats = { ...real, avgMv: 3.304, roles: { ...real.roles, ramp: 8 + half, draw: 16 + half, removal: 10 + half } };
      const r = buildReveal({ deck: d, stats, baseline, identity: ['R', 'G'], combos: [] });
      const yours = (label: string) => r.compare.find((c) => c.label === label)!.yours;
      expect(shareCounts(stats)).toEqual([
        ['Avg MV', yours('Avg Mana Value')], ['Ramp', yours('Ramp')], ['Card Draw', yours('Card Draw')], ['Removal', yours('Removal')],
      ]);
      expect(yours('Ramp')).toBe(half ? '8.5' : '8');
      expect(shareThemes(d)).toEqual(r.themes.map((t) => t.label));
    }
    expect(shareThemes(d).length).toBeGreaterThan(0);
  });
});

describe('EDHREC average deck', () => {
  it('reads lands, types and curve off a commander page', () => {
    const a = readAverage({ creature: 24, instant: 10, land: 36, panels: { mana_curve: { 0: 1, 1: 8, 2: 18, 3: 16, 4: 10, 5: 5, 6: 3, 7: 1 } }, container: { json_dict: { card: { num_decks: 47289 } } } })!;
    expect(a.lands).toBe(36);
    expect(a.types.creature).toBe(24);
    expect(a.decks).toBe(47289);
    expect(curveAvg(a.curve)).toBeCloseTo(2.97, 1);
    expect(readAverage({})).toBeUndefined();
  });
});
