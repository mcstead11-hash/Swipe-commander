import { describe, expect, it } from 'vitest';
import { deckFeatureCounts, pickFeed, rank, type PickWhy } from '../src/engine/score';
import { planFinish } from '../src/engine/finish';
import { isSignature, signatureCards, signatureEvery } from '../src/engine/signature';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached, seedCards } from '../src/data/cards';
import type { Card, Deck } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { baseline, card, deck, settings } from './fixtures';

// Cards this commander's decks lean on, whatever their text says (Matt 2027-01-01): like Wall of Omens in a blink deck.
const U = { identity: ['U'] as Card['identity'], manaCost: '{1}{U}' };
const cmdr = card('Sig Cmdr', { ...U, typeLine: 'Legendary Creature — Wizard', mv: 3 });
const goal = [...Array(80)].map((_, i) => card(`Cast ${i}`, { ...U, typeLine: 'Creature — Wizard', mv: 1 + (i % 5), edhrecRank: 900 + i * 40, oracle: 'Whenever you cast an instant or sorcery spell, draw a card.' }));
const key = [...Array(12)].map((_, i) => card(`Key ${i}`, { ...U, typeLine: 'Creature — Wall', mv: 2, edhrecRank: 1500 + i * 40, oracle: 'Defender\nWhen this creature enters, draw a card.' }));
const tutor = card('Key Tutor', { ...U, typeLine: 'Creature — Wizard', mv: 2, edhrecRank: 1200, oracle: 'When this creature enters, search your library for a creature card, reveal it, put it into your hand, then shuffle.' });
const popular = card('Popular Card', { ...U, typeLine: 'Creature — Wall', mv: 2, edhrecRank: 500, oracle: 'Defender\nWhen this creature enters, draw a card.' });
const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true, producedMana: ['U'], mv: 0, manaCost: '' });
const cards = [...goal, ...key, tutor, popular];
seedCards([cmdr, ...cards, island]);
const sig = (n: string, synergy: number, inclusion: number): [string, Candidate] => [n, { name: n, reasons: [`In ${Math.round(inclusion * 100)}% of EDHREC decks`], signals: { 'edhrec.synergy': synergy, 'edhrec.inclusion': inclusion } }];
const pool = new Map<string, Candidate>([...goal.map((c) => sig(c.name, 0.05, 0.2)), ...key.map((c, i) => sig(c.name, 0.6 - i * 0.02, 0.65)), sig('Key Tutor', 0.7, 0.7), sig('Popular Card', 0.02, 0.9)]);
const start = (p: Partial<Deck> = {}) => deck({ commanders: ['Sig Cmdr'], bracket: 2, spice: 1, cards: [], vision: { picks: [], features: ['theme:spells'], goalFeatures: ['theme:spells'] }, ...p });
const ranked = (d: Deck) => rank(cards, pool, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, pool), deckFeatures: deckFeatureCounts(d, cached), momentum: null }, ['U']);
const pick = (d: Deck, r = () => 0.5) => { const why: PickWhy = {}; return { card: pickFeed(ranked(d), d, null, r, 0, 1, undefined, 0, why)!.card.name, why: why.reason }; };
const isKey = (n: string) => n.startsWith('Key');

describe('signature cards', () => {
  it('get every 4th card on Plain and every 6th on Medium, fading out at the top', () => {
    const turns = (spice: number, p: Partial<Deck> = {}) => [...Array(24)].map((_, n) => pick(start({ spice, swipeCount: n, ...p }))).filter((x) => x.why === 'signature');
    expect(turns(1)).toHaveLength(6);
    expect(turns(3)).toHaveLength(4);
    expect(turns(5)).toHaveLength(0);
    expect(turns(1, { bracket: 1 })).toHaveLength(0); // the idea leads there
    expect(turns(1).every((x) => isKey(x.card))).toBe(true);
  });
  it('leave the off-goal turns alone', () => {
    for (const spice of [1, 2, 3, 4]) for (let n = 3; n < 60; n += 4) expect(pick(start({ spice, swipeCount: n })).why).not.toBe('signature');
  });
  it('go by synergy, not play rate, and count tutors until the deck has its share', () => {
    const r = ranked(start());
    expect(isSignature(r.find((s) => s.card.name === 'Popular Card')!)).toBe(false);
    expect(signatureCards(r, start())[0].card.name).toBe('Key Tutor');
    expect(r.findIndex((s) => s.card.name === 'Key Tutor')).toBeGreaterThan(80); // where it used to stay
  });
  it('vary from deck to deck', () => {
    const seen = new Set([0.05, 0.3, 0.5, 0.7, 0.95].map((x) => pick(start({ swipeCount: 2 }), () => x).card));
    expect(seen.size).toBeGreaterThan(2);
  });
  it('never come back once you passed on them', () => {
    const d = start({ skipped: ['Key Tutor'], vision: { ...start().vision!, passed: ['Key 0'], passedAt: -500 } });
    const names = signatureCards(ranked(start()), d).map((s) => s.card.name);
    expect(names).not.toContain('Key Tutor');
    expect(names).not.toContain('Key 0');
  });
  it('get the same share of what Finish adds', () => {
    const plan = (spice: number) => planFinish({ deck: start({ spice }), baseline, settings, pool, poolCards: cards, landCards: [island], identity: ['U'], combos: { included: [], almost: [] } });
    const p = plan(3), added = p.adds.filter((a) => isKey(a.name));
    expect(added.length).toBeGreaterThanOrEqual(Math.floor(p.spellsWanted / signatureEvery(start({ spice: 3 }))));
    expect(added[0].reason).toBeTruthy();
    expect(new Set(p.adds.map((a) => a.name)).size).toBe(p.adds.length);
  });
});
