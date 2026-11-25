import { describe, it, expect } from 'vitest';
import { rank, pickNext, deckFeatureCounts, spiceOf } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached } from '../src/data/cards';
import { goalFeatures } from '../src/engine/goal';
import { featuresOf } from '../src/engine/roles';
import { goalQueries } from '../src/sources/goal';
import { card, deck, settings, baseline } from './fixtures';
import { seedCards } from '../src/data/cards';
import type { Candidate } from '../src/sources/types';
import type { Deck } from '../src/data/types';

/** A Gruul pool like EDHREC + Scryfall popularity would give: lots of popular generic cards, landfall cards less popular. */
function pool() {
  const cards = [];
  const cands = new Map<string, Candidate>();
  for (let i = 0; i < 220; i++) {
    const c = card(`Popular ${i}`, { identity: ['G'], typeLine: i % 2 ? 'Creature — Beast' : 'Sorcery', oracle: i % 3 ? 'Trample, haste.' : 'Whenever this attacks, it gets +1/+0.', edhrecRank: 200 + i * 20, mv: 2 + (i % 5) });
    cards.push(c);
    cands.set(c.name, { name: c.name, signals: { 'edhrec.inclusion': 0.5 + (i % 10) / 25, 'edhrec.synergy': 0.35, 'scryfall.popularity': 0.7 }, reasons: [] });
  }
  for (let i = 0; i < 70; i++) {
    const c = card(`Landfall ${i}`, { identity: ['G'], typeLine: 'Creature — Elemental', oracle: i % 2 ? 'Landfall — Whenever a land you control enters, put a +1/+1 counter on this creature.' : 'Whenever a land you control enters, create a 0/1 Plant creature token.', edhrecRank: 3000 + i * 50, mv: 2 + (i % 4) });
    cards.push(c);
    if (i < 15) cands.set(c.name, { name: c.name, signals: { 'edhrec.inclusion': 0.12, 'edhrec.synergy': 0.1 }, reasons: [] });
  }
  seedCards(cards);
  return { cards, cands };
}

describe('goal feed', () => {
  it('modern landfall oracle text reads as landfall', () => {
    expect(featuresOf(card('X', { oracle: 'Whenever a land you control enters, draw a card.' }))).toContain('theme:landfall');
    expect(goalQueries(['theme:landfall'])[0]).toContain('land you control enters');
  });

  it('a landfall goal fills most of the first 30 swipes', () => {
    const { cards, cands } = pool();
    const gf = goalFeatures('Landfall');
    expect(gf).toContain('theme:landfall');
    let d: Deck = deck({ spice: 2, vision: { picks: [], features: [], goal: 'Landfall', goalFeatures: gf } });
    let seed = 7;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let landfall = 0;
    for (let i = 0; i < 30; i++) {
      const stats = deckStats(d);
      const ranked = rank(cards, cands, { deck: d, stats, baseline, settings, phase: staplePhase(d, cands), deckFeatures: deckFeatureCounts(d, cached) }, ['G']);
      const sp = spiceOf(d);
      const next = pickNext(ranked, rng, sp.explore, sp.exploreDepth)!;
      if (next.card.name.startsWith('Landfall')) landfall++;
      // Add every other card, skip the rest.
      d = i % 2
        ? { ...d, cards: [...d.cards, { name: next.card.name, qty: 1, board: 'main', addedBy: 'swipe' }] }
        : { ...d, skipped: [...d.skipped, next.card.name], skips: { ...d.skips, [next.card.name]: { n: 1, at: 0 } }, swipeCount: i };
    }
    console.log(`landfall cards in the first 30: ${landfall}`);
    expect(landfall).toBeGreaterThanOrEqual(18);
  });
});
