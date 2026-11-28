import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { landShare, pickLandSlot, landThemed, landsNeeded } from '../src/engine/landFeed';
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
    expect(s56).toBeGreaterThan(0.15);
    expect(s56).toBeLessThan(0.4);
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
