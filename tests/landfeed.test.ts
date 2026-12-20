import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { landShare, pickLandSlot, landThemed, landsNeeded, spellsFull, onThemeLand } from '../src/engine/landFeed';
import { tuning } from '../src/config/tuning';
import { rank } from '../src/engine/score';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const id = ['B', 'R'] as Card['identity'];
const cmdr = card('Rakdos Cmdr', { typeLine: 'Legendary Creature', identity: id, manaCost: '{B}{R}', mv: 2 });
const spells = Array.from({ length: 90 }, (_, i) => card('Spell ' + i, { identity: ['R'], manaCost: '{2}{R}', mv: 3, typeLine: 'Sorcery', oracle: 'Draw a card.' }));
const land = (name: string, produced: string[], rank = 500) => card(name, { typeLine: 'Land', isLand: true, producedMana: produced, identity: produced.filter((c) => c !== 'C') as Card['identity'], manaCost: '', mv: 0, edhrecRank: rank });
const lands = Array.from({ length: 40 }, (_, i) => land('BR Dual ' + i, ['B', 'R'], 100 + i));
const mdfc = card('Spell // Land', { identity: ['R'], manaCost: '{2}{R}', mv: 3, typeLine: 'Sorcery // Land', isMdfcLand: true, producedMana: ['R'], edhrecRank: 300 });
const swamp = card('Swamp', { typeLine: 'Basic Land — Swamp', isLand: true, producedMana: ['B'], manaCost: '', mv: 0 });
seedCards([cmdr, ...spells, ...lands, mdfc, swamp]);

const main = (names: string[]): DeckCard[] => names.map((name) => ({ name, qty: 1, board: 'main', addedBy: 'swipe' }));
const withSpells = (n: number, extra: string[] = []) => deck({ commanders: ['Rakdos Cmdr'], cards: main([...spells.slice(0, n).map((c) => c.name), ...extra]) });

describe('lands in the main swipe feed', () => {
  it('stays off early, then ramps up as the deck fills', () => {
    const early = withSpells(40);
    expect(landShare(early, deckStats(early), id).share).toBe(0);
    const at56 = withSpells(55); // 55 + commander = 56, like Matt's deck
    const at75 = withSpells(74);
    const s56 = landShare(at56, deckStats(at56), id).share;
    const s75 = landShare(at75, deckStats(at75), id).share;
    // Spells still filling: on-theme lands only, and only now and then.
    expect(landShare(at56, deckStats(at56), id).onThemeOnly).toBe(true);
    expect(s56).toBeGreaterThan(0.1);
    expect(s56).toBeLessThanOrEqual(tuning.landFeed.onThemeShare);
    // Spells full (75 cards, no lands): any good land can come up, more often.
    expect(landShare(at75, deckStats(at75), id).onThemeOnly).toBe(false);
    expect(s75).toBeGreaterThan(s56);
  });

  it('stops once the land target is met, and never asks for more lands than open slots need', () => {
    const full = withSpells(61, lands.slice(0, 38).map((c) => c.name));
    expect(landShare(full, deckStats(full), id).share).toBe(0);
    // 60 spells + commander + 36 lands: 2 lands needed in 3 open slots.
    const nearly = withSpells(60, lands.slice(0, 36).map((c) => c.name));
    expect(landShare(nearly, deckStats(nearly), id).share).toBeLessThanOrEqual(2 / 3);
  });

  it('leaves room for basics unless the deck is about lands', () => {
    const many = withSpells(50, lands.slice(0, 29).map((c) => c.name));
    expect(landShare(many, deckStats(many), id).nonbasicRoom).toBe(false); // 29 of 38 is past the 75% multicolor cap
    const landfall = { ...many, vision: { picks: [], features: ['otag:landfall'] } };
    expect(landThemed(landfall)).toBe(true);
    expect(landShare(landfall, deckStats(landfall), id).nonbasicRoom).toBe(true);
  });

  it('a land slot gives a nonbasic land or an MDFC, never a basic', () => {
    const d = withSpells(60);
    const stats = deckStats(d);
    const ctx = { deck: d, stats, baseline, settings };
    const rankedSpells = rank([...spells.slice(60), mdfc], new Map(), ctx, id);
    const rankedLands = rank([...lands, swamp].filter((c) => c.name !== 'Swamp'), new Map(), ctx, id);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      let s = i * 0.37;
      const rng = () => (s = (s + 0.6180339887) % 1);
      const p = pickLandSlot(rankedSpells, rankedLands, stats, id, true, rng, () => true);
      expect(p).toBeDefined();
      expect(p!.card.isLand || p!.card.isMdfcLand).toBe(true);
      expect(p!.card.name).not.toBe('Swamp');
      seen.add(p!.card.isMdfcLand ? 'mdfc' : 'land');
    }
    expect(seen).toEqual(new Set(['mdfc', 'land']));
    // No room for nonbasics: only the MDFC can come up.
    expect(pickLandSlot(rankedSpells, rankedLands, stats, id, false, Math.random, () => true)?.card.name).toBe('Spell // Land');
  });
});

describe('only on-theme lands before spells are full', () => {
  const fetchy = card('Landfall Field', { typeLine: 'Land', isLand: true, producedMana: ['R'], identity: ['R'], manaCost: '', mv: 0,
    oracle: 'Landfall — Whenever a land you control enters, Landfall Field deals 1 damage to each opponent.', edhrecRank: 2000 });
  // A spell // land card on the deck's theme (landfall), and one that isn't.
  const mdfcOn = card('Landfall Spell // Land', { identity: ['R'], manaCost: '{2}{R}', mv: 3, typeLine: 'Sorcery // Land', isMdfcLand: true, producedMana: ['R'], edhrecRank: 300,
    otags: ['landfall'], oracle: 'Landfall — Whenever a land you control enters, this deals 2 damage to any target.' });
  seedCards([fetchy, mdfcOn]);

  it('spells are full at 100 minus the land target', () => {
    expect(spellsFull(deckStats(withSpells(60)))).toBe(false);
    expect(spellsFull(deckStats(withSpells(61)))).toBe(true);
  });

  it('a generic dual is not on theme; a landfall land in a landfall deck is', () => {
    const d = { ...withSpells(50), vision: { picks: [], features: ['otag:landfall'] } };
    expect(onThemeLand(lands[0], d)).toBe(false);
    expect(onThemeLand(fetchy, d)).toBe(true);
    expect(onThemeLand(swamp, d)).toBe(false);
    // Big EDHREC synergy with the commander counts too.
    expect(onThemeLand(lands[1], withSpells(50), { 'edhrec.synergy': 0.4 })).toBe(true);
    expect(onThemeLand(lands[1], withSpells(50), { 'edhrec.synergy': 0.1 })).toBe(false);
  });

  it('a land slot with the on-theme filter skips generic lands; spell // land cards still come up now and then', () => {
    const d = { ...withSpells(55), vision: { picks: [], features: ['otag:landfall'] } };
    const stats = deckStats(d);
    const ctx = { deck: d, stats, baseline, settings };
    const rankedSpells = rank([...spells.slice(60), mdfcOn], new Map(), ctx, id);
    const rankedLands = rank([...lands, fetchy], new Map(), ctx, id);
    const onTheme = (r: { card: Card; signals: Record<string, number> }) => onThemeLand(r.card, d, r.signals);
    const seen = new Map<string, number>();
    for (let i = 0; i < 200; i++) {
      let s = i * 0.37;
      const rng = () => (s = (s + 0.6180339887) % 1);
      const p = pickLandSlot(rankedSpells, rankedLands, stats, id, true, rng, () => true, onTheme);
      seen.set(p!.card.name, (seen.get(p!.card.name) ?? 0) + 1);
    }
    expect([...seen.keys()].sort()).toEqual(['Landfall Field', 'Landfall Spell // Land']);
    expect(seen.get('Landfall Spell // Land')!).toBeLessThan(seen.get('Landfall Field')!);
    // An off-theme spell // land card (Fit under tuning.landFeed.mdfcMinFit) never takes the land slot.
    const offTheme = rank([...spells.slice(60), mdfc], new Map(), ctx, id);
    expect(offTheme.find((r) => r.card.name === 'Spell // Land')!.grades!.fit!).toBeLessThan(tuning.landFeed.mdfcMinFit);
    for (let i = 0; i < 50; i++) expect(pickLandSlot(offTheme, rankedLands, stats, id, true, Math.random, () => true, onTheme)?.card.name).toBe('Landfall Field');
    // Nothing on theme and no MDFC: no land at all (the slot goes back to spells).
    const plain = rank(lands, new Map(), ctx, id);
    const noMdfc = rank(spells.slice(60), new Map(), ctx, id);
    expect(pickLandSlot(noMdfc, plain, stats, id, true, Math.random, () => true, onTheme)).toBeUndefined();
  });
});

describe('deck needs lands nudge', () => {
  it('shows once spells fill every non-land slot, with how many lands are missing', () => {
    const before = withSpells(60); // 61 cards with the commander: 39 open, 38 lands needed
    expect(landsNeeded(deckStats(before))).toBeUndefined();
    const full = withSpells(61); // 62 cards: 38 open, 38 needed
    expect(landsNeeded(deckStats(full))).toBe(38);
    const some = withSpells(61, lands.slice(0, 10).map((c) => c.name));
    expect(landsNeeded(deckStats(some))).toBe(28);
    const done = withSpells(61, lands.slice(0, 38).map((c) => c.name));
    expect(landsNeeded(deckStats(done))).toBeUndefined();
  });
});

describe('spell // land cards get a nudge (Matt 2026-12-08: show more of them)', () => {
  it('an MDFC ranks above the same spell without a land back', () => {
    const plainTwin = card('Plain Twin', { identity: ['R'], manaCost: '{2}{R}', mv: 3, typeLine: 'Sorcery', edhrecRank: 300 });
    seedCards([plainTwin]);
    const d = withSpells(30);
    const r = rank([plainTwin, mdfc], new Map(), { deck: d, stats: deckStats(d), baseline, settings }, id);
    const s = Object.fromEntries(r.map((x) => [x.card.name, x]));
    expect(s['Spell // Land'].signals.mdfcLand).toBe(1);
    expect(s['Spell // Land'].score - s['Plain Twin'].score).toBeGreaterThan(tuning.landFeed.mdfcBonus - 2 * tuning.weights.jitter);
  });
});
