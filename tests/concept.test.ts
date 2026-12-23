import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { conceptFit, breaksConcept, conceptQueries, conceptWords, tutorTarget } from '../src/engine/concept';
import { scoreCard, rank, deckFeatureCounts, excluded } from '../src/engine/score';
import { planFinish, applyAdds, stapleOptions } from '../src/engine/finish';
import { nextRound } from '../src/engine/direction';
import { deckStats } from '../src/engine/stats';
import type { Card, DeckConcept } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck, settings, baseline } from './fixtures';

// A blue-red pirate deck at bracket 1.
const UR = { identity: ['U', 'R'] as Card['identity'] };
const KILL = 'Deal 3 damage to target creature.';
const DRAW = 'Draw two cards.';
const RAMP = '{T}: Add {C}.';
const pirate = (name: string, p: Partial<Card> = {}) => card(name, { ...UR, typeLine: 'Creature — Human Pirate', oracle: 'Whenever this attacks, create a Treasure token.', mv: 3, edhrecRank: 2000, rarity: 'common', ...p });
const pirates = Array.from({ length: 30 }, (_, i) => pirate(`Pirate Crew ${i}`, { mv: (i % 4) + 1, edhrecRank: 1500 + i * 50 }));
const seaKill = card('Broadside Volley', { ...UR, typeLine: 'Instant', oracle: 'Destroy target creature.', mv: 2, edhrecRank: 3000, rarity: 'common', flavorText: 'The pirates fired every cannon at once.' });
const seaDraw = card('Plunder the Hold', { ...UR, typeLine: 'Sorcery', oracle: 'Draw three cards.', mv: 3, edhrecRank: 2500, rarity: 'uncommon', flavorText: 'Every pirate dreams of a full hold.' });
const staples = [
  ...Array.from({ length: 8 }, (_, i) => card(`Staple Bolt ${i}`, { ...UR, typeLine: 'Instant', oracle: KILL, mv: 1, edhrecRank: 20 + i, rarity: 'uncommon' })),
  ...Array.from({ length: 8 }, (_, i) => card(`Staple Draw ${i}`, { ...UR, typeLine: 'Sorcery', oracle: DRAW, mv: 2, edhrecRank: 40 + i, rarity: 'common' })),
  ...Array.from({ length: 8 }, (_, i) => card(`Staple Rock ${i}`, { ...UR, typeLine: 'Artifact', oracle: RAMP, mv: 2, edhrecRank: 60 + i, rarity: 'uncommon' })),
];
const rareDragon = card('Shiny Dragon', { ...UR, typeLine: 'Creature — Dragon', oracle: 'Flying', mv: 5, edhrecRank: 100, rarity: 'mythic' });
const pirateTutor = card('Call the Crew', { ...UR, typeLine: 'Sorcery', oracle: 'Search your library for a Pirate card, reveal it, put it into your hand, then shuffle.', mv: 2, edhrecRank: 4000, rarity: 'uncommon' });
const anyTutor = card('Mystical Lookup', { ...UR, typeLine: 'Instant', oracle: 'Search your library for an instant or sorcery card, reveal it, put it into your hand, then shuffle.', mv: 2, edhrecRank: 300, rarity: 'rare' });
const fullTutor = card('Grand Lookup', { ...UR, typeLine: 'Sorcery', oracle: 'Search your library for a card, put it into your hand, then shuffle.', mv: 2, edhrecRank: 200, rarity: 'rare' });
const cmdr = card('Pirate Captain', { ...UR, typeLine: 'Legendary Creature — Human Pirate', oracle: 'Pirates you control get +1/+0.', mv: 4 });
const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true, producedMana: ['U'], mv: 0, manaCost: '' });
// Lots of popular off-concept goodstuff, so Finish has a real choice.
const gadgets = Array.from({ length: 40 }, (_, i) => card(`Popular Gadget ${i}`, { ...UR, typeLine: 'Artifact', oracle: 'Whenever you cast a spell, scry 1.', mv: 2, edhrecRank: 30 + i, rarity: 'uncommon' }));
const morePirates = Array.from({ length: 40 }, (_, i) => pirate(`Deckhand ${i}`, { mv: (i % 4) + 2, edhrecRank: 2500 + i * 40 }));
const all = [...pirates, ...morePirates, seaKill, seaDraw, ...staples, ...gadgets, rareDragon, pirateTutor, anyTutor, fullTutor];
const mountain = card('Mountain', { typeLine: 'Basic Land — Mountain', isLand: true, producedMana: ['R'], mv: 0, manaCost: '' });
seedCards([cmdr, island, mountain, ...all]);
const pool = new Map<string, Candidate>(all.map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': /^(Staple|Popular)/.test(c.name) ? 0.5 : 0.1 }, reasons: [] }]));
const concept: DeckConcept = { text: 'Pirates on the high seas', rules: [] };
const have = pirates.slice(0, 10);
const mkDeck = (p: Parameters<typeof deck>[0] = {}) => deck({ commanders: ['Pirate Captain'], bracket: 1, concept, cards: have.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), ...p });
const ctx = (d = mkDeck()) => ({ deck: d, stats: deckStats(d), baseline, settings, deckFeatures: deckFeatureCounts(d, cached), phase: 1 });

describe('concept matching', () => {
  it('turns the idea into words', () => {
    expect(conceptWords(concept)).toEqual(['pirate', 'high', 'sea']);
  });
  it('matches names, types, text and flavor text', () => {
    expect(conceptFit(pirates[0], concept).value).toBe(1);
    expect(conceptFit(seaKill, concept).hits).toContain('pirate'); // flavor text
    expect(conceptFit(staples[0], concept).value).toBe(0);
    expect(conceptFit(card('X', { artist: 'Rebecca Guay' }), { text: 'Rebecca Guay art', rules: [] }).value).toBe(1);
  });
  it('spots tutors for a specific kind of card', () => {
    expect(tutorTarget(pirateTutor)).toBe('pirate');
    expect(tutorTarget(fullTutor)).toBeUndefined();
    expect(tutorTarget(anyTutor)).toBeUndefined();
  });
});

describe('concept rules', () => {
  const c = (rules: DeckConcept['rules']): DeckConcept => ({ text: '', rules });
  it('no rares / commons only / under $1 / one set / one creature type', () => {
    expect(breaksConcept(rareDragon, c([{ key: 'noRares' }]))).toBe('No rares');
    expect(breaksConcept(seaDraw, c([{ key: 'noRares' }]))).toBeNull();
    expect(breaksConcept(seaDraw, c([{ key: 'commonsOnly' }]))).toBe('Commons only');
    expect(breaksConcept(card('Pricey', { priceUsd: 5 }), c([{ key: 'cheap' }]))).toMatch(/Over/);
    expect(breaksConcept(card('S', { set: 'dmu', setName: 'Dominaria United' }), c([{ key: 'oneSet', value: 'Dominaria United' }]))).toBeNull();
    expect(breaksConcept(card('S', { set: 'xln', setName: 'Ixalan' }), c([{ key: 'oneSet', value: 'DMU' }]))).toMatch(/Not from/);
    expect(breaksConcept(rareDragon, c([{ key: 'oneType', value: 'Pirates' }]))).toMatch(/Not a/);
    expect(breaksConcept(pirates[0], c([{ key: 'oneType', value: 'Pirates' }]))).toBeNull();
    expect(breaksConcept(seaKill, c([{ key: 'oneType', value: 'Pirate' }]))).toBeNull(); // noncreatures are fine
  });
  it('unknown printing details never count against a card, and basics always pass', () => {
    expect(breaksConcept(card('Old Cache', {}), c([{ key: 'noRares' }, { key: 'oneSet', value: 'dmu' }]))).toBeNull();
    expect(breaksConcept(island, c([{ key: 'oneSet', value: 'dmu' }]))).toBeNull();
  });
  it('rule breakers leave the feed (they are your own rules)', () => {
    const d = mkDeck({ concept: { ...concept, rules: [{ key: 'noRares' }] } });
    expect(excluded(rareDragon, d, deckStats(d), ['U', 'R'])).toBe('concept rule');
    expect(rank(all, pool, ctx(d), ['U', 'R']).some((s) => s.card === rareDragon)).toBe(false);
  });
  it('becomes Scryfall searches with the rules applied', () => {
    const qs = conceptQueries({ text: 'pirates', rules: [{ key: 'commonsOnly' }, { key: 'oneSet', value: 'xln' }] });
    expect(qs).toEqual(['(name:pirate OR t:pirate OR o:pirate OR ft:pirate OR a:pirate) r:c e:xln']);
    expect(conceptQueries({ text: '', rules: [{ key: 'noRares' }] })).toEqual(['r<=u']);
  });
});

describe('bracket 1 feed', () => {
  it('on-concept cards outrank popular staples', () => {
    const top = rank(all, pool, ctx(), ['U', 'R']).slice(0, 8).map((s) => s.card.name);
    expect(top.filter((n) => /Pirate|Deckhand|Broadside|Plunder/.test(n)).length).toBeGreaterThanOrEqual(6);
  });
  it('a tutor for the theme is fine; a generic tutor is pushed way down', () => {
    const s = (c: Card) => scoreCard(c, pool.get(c.name), ctx());
    expect(s(pirateTutor).signals.bracketPower ?? 0).toBe(0);
    expect(s(fullTutor).signals.bracketPower).toBeLessThan(-3);
    expect(s(anyTutor).signals.bracketPower).toBeLessThan(-3);
  });
  it('explains concept picks', () => {
    expect(scoreCard(seaKill, pool.get(seaKill.name), ctx()).reasons[0]).toMatch(/Fits your concept: pirate/);
  });
  it('signpost rounds lead with the concept and skip rule breakers', () => {
    const d = mkDeck({ cards: [], concept: { text: 'high seas', rules: [{ key: 'noRares' }] } });
    const opts = nextRound(all, pool, [], new Set(), d, new Set(), () => 0.5);
    expect(opts.every((c) => c.rarity !== 'rare' && c.rarity !== 'mythic')).toBe(true);
  });
});

describe('bracket 1 Finish', () => {
  // Bracket 1 with the pirate concept vs the same deck at bracket 3 with no concept.
  const input = (bracket: number) => ({
    deck: mkDeck({ bracket, spice: 1, concept: bracket === 1 ? concept : undefined }), baseline, settings, pool, poolCards: all.filter((c) => !have.includes(c)), landCards: [island, mountain],
    identity: ['U', 'R'] as Card['identity'], combos: { included: [], almost: [] },
  });
  it('fills roles with on-concept cards even when staples are more popular', () => {
    const plan1 = planFinish(input(1)), plan3 = planFinish(input(3));
    const names1 = plan1.adds.map((a) => a.name), names3 = plan3.adds.map((a) => a.name);
    expect(names1).toEqual(expect.arrayContaining(['Broadside Volley', 'Plunder the Hold']));
    const off = (ns: string[]) => ns.filter((n) => /^(Staple|Popular)/.test(n)).length;
    const staples1 = off(names1), staples3 = off(names3);
    expect(staples1).toBeLessThan(staples3);
    const done = deckStats({ ...input(1).deck, cards: applyAdds(input(1).deck.cards, plan1.adds) });
    expect(done.size).toBe(100);
  });
  it('the removal round offers the on-concept card first at bracket 1', () => {
    expect(stapleOptions(input(1), 'removal')[0].card.name).toBe('Broadside Volley');
  });
});
