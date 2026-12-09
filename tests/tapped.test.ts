import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { rank } from '../src/engine/score';
import { planFinish, pickFixingLands } from '../src/engine/finish';
import { landEntry, tappedSplit, untappedPressure } from '../src/engine/tapped';
import { tuning } from '../src/config/tuning';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

// Matt 2026-12-08: lots of tapped lands = surface untapped ones. Shocks count as untapped, triomes always tapped.
const id = ['U', 'B', 'G'] as Card['identity'];
const L = (name: string, oracle: string, rank: number, produced = ['U', 'B']) =>
  card(name, { typeLine: 'Land', isLand: true, producedMana: produced, identity: produced as Card['identity'], manaCost: '', mv: 0, edhrecRank: rank, oracle });
const triome = L('Zagoti Triome', '({T}: Add {B}, {G}, or {U}.)\nZagoti Triome enters tapped.\nCycling {3}', 60, ['U', 'B', 'G']);
const oldTapped = L('Dimir Guildgate', 'Dimir Guildgate enters the battlefield tapped.\n{T}: Add {U} or {B}.', 80);
const newTapped = L('Gain Land', 'This land enters tapped.\nWhen this land enters, you gain 1 life.\n{T}: Add {U} or {B}.', 90);
const shock = L('Watery Grave', '({T}: Add {U} or {B}.)\nAs Watery Grave enters, you may pay 2 life. If you don\'t, it enters tapped.', 100);
const oldShock = L('Old Shock', 'As Old Shock enters the battlefield, you may pay 2 life. If you don\'t, Old Shock enters the battlefield tapped.', 110);
const check = L('Drowned Catacomb', 'This land enters tapped unless you control an Island or a Swamp.\n{T}: Add {U} or {B}.', 120);
const fast = L('Darkslick Shores', 'Darkslick Shores enters tapped unless you control two or fewer other lands.\n{T}: Add {U} or {B}.', 130);
const pain = L('Underground River', '{T}: Add {C}.\n{T}: Add {U} or {B}. Underground River deals 1 damage to you.', 400);
const fetchLand = L('Polluted Delta', '{T}, Pay 1 life, Sacrifice Polluted Delta: Search your library for an Island or Swamp card, put it onto the battlefield tapped, then shuffle.', 50, []);
const mdfcBack = card('Witch Enchanter // Witch-Blessed Meadow', { typeLine: 'Creature — Human Warlock // Land', isMdfcLand: true, manaCost: '{3}{W}', mv: 4,
  oracle: 'When this creature enters, destroy target artifact or enchantment an opponent controls.\n//\nAs Witch-Blessed Meadow enters, you may pay 3 life. If you don\'t, it enters tapped.\n{T}: Add {W}.' });
const mdfcTapped = card('Spell // Tapped Land', { typeLine: 'Sorcery // Land', isMdfcLand: true, oracle: 'Draw a card.\n//\nTapped Land enters tapped.\n{T}: Add {U}.' });
const cmdr = card('Sultai Cmdr', { typeLine: 'Legendary Creature', identity: id, manaCost: '{U}{B}{G}', mv: 3 });
seedCards([triome, oldTapped, newTapped, shock, oldShock, check, fast, pain, fetchLand, mdfcBack, mdfcTapped, cmdr]);
const main = (names: string[]): DeckCard[] => names.map((name) => ({ name, qty: 1, board: 'main', addedBy: 'swipe' }));

describe('which lands enter tapped', () => {
  it('always tapped: triomes, guildgates, gain lands (old and new wording)', () => {
    for (const c of [triome, oldTapped, newTapped]) expect(landEntry(c)).toBe('tapped');
  });
  it('sometimes tapped (mostly untapped): shocks, check lands, fast lands', () => {
    for (const c of [shock, oldShock, check, fast]) expect(landEntry(c)).toBe('maybe');
  });
  it('untapped: pain lands, fetches (the land they find comes in tapped, not the fetch)', () => {
    expect(landEntry(pain)).toBe('untapped');
    expect(landEntry(fetchLand)).toBe('untapped');
  });
  it('spell // land cards read the land face', () => {
    expect(landEntry(mdfcBack)).toBe('maybe');
    expect(landEntry(mdfcTapped)).toBe('tapped');
    expect(landEntry(card('Plain Spell'))).toBeUndefined();
  });
  it('the Deck tab count: shocks count untapped, triomes tapped', () => {
    const s = tappedSplit(deck({ cards: main(['Zagoti Triome', 'Dimir Guildgate', 'Watery Grave', 'Drowned Catacomb', 'Underground River', 'Witch Enchanter // Witch-Blessed Meadow']) }));
    expect(s).toEqual({ tapped: 2, untapped: 3, mdfc: 1 });
  });
});

describe('a deck full of tapped lands leans toward untapped ones', () => {
  const pool = new Map([triome, oldTapped, newTapped, shock, check, pain].map((c) => [c.name, { name: c.name, reasons: [], signals: { 'scryfall.popularity': Math.max(0, 1 - Math.log10(c.edhrecRank!) / 4.5) } }]));
  const extraTapped = Array.from({ length: 10 }, (_, i) => L('Tapland ' + i, 'This land enters tapped.\n{T}: Add {U}.', 5000 + i, ['U']));
  seedCards(extraTapped);
  const order = (names: string[]) => {
    const d = deck({ commanders: ['Sultai Cmdr'], cards: main(names) });
    return rank([triome, oldTapped, shock, check, pain], pool, { deck: d, stats: deckStats(d), baseline, settings }, id).map((s) => s.card.name);
  };

  it('no tapped lands yet: no lean at all', () => {
    expect(untappedPressure(0)).toBe(0);
    const d = deck({ commanders: ['Sultai Cmdr'], cards: [] });
    for (const r of rank([triome, shock], pool, { deck: d, stats: deckStats(d), baseline, settings }, id)) expect(r.signals.untapped).toBeUndefined();
  });
  it('many tapped lands: untapped and shock-style lands move above the triome and guildgate', () => {
    const r = order(extraTapped.map((c) => c.name));
    for (const up of ['Watery Grave', 'Drowned Catacomb', 'Underground River']) {
      expect(r.indexOf(up)).toBeLessThan(r.indexOf('Zagoti Triome'));
      expect(r.indexOf(up)).toBeLessThan(r.indexOf('Dimir Guildgate'));
    }
  });
  it('shocks and check lands barely count toward the tapped total', () => {
    const d = deck({ cards: main(['Watery Grave', 'Drowned Catacomb', 'Darkslick Shores', 'Zagoti Triome']) });
    expect(deckStats(d).tappedLands).toBeCloseTo(1 + 3 * tuning.lands.untapped.maybeCounts);
  });
  it('picking a batch (Finish) stops piling on tapped lands as it goes', () => {
    const taps = Array.from({ length: 12 }, (_, i) => L('Tri ' + i, 'This land enters tapped.\n{T}: Add {U}, {B} or {G}.', 10 + i, ['U', 'B', 'G']));
    const unt = Array.from({ length: 12 }, (_, i) => L('Untapped ' + i, '{T}: Add {U} or {B}.', 2000 + i));
    seedCards([...taps, ...unt]);
    const d = deck({ commanders: ['Sultai Cmdr'], cards: [] });
    const ranked = rank([...taps, ...unt], new Map(), { deck: d, stats: deckStats(d), baseline, settings }, id);
    const picks = pickFixingLands(ranked, 16, id, deckStats(d)).map((p) => p.s.card.name);
    const tappedPicked = picks.filter((n) => n.startsWith('Tri ')).length;
    expect(tappedPicked).toBeGreaterThanOrEqual(tuning.lands.untapped.startAt);
    expect(tappedPicked).toBeLessThan(12);
  });
  it('Finish still runs with mixed lands', () => {
    const d = deck({ commanders: ['Sultai Cmdr'], cards: main(extraTapped.map((c) => c.name)) });
    const plan = planFinish({ deck: d, baseline, settings, pool, poolCards: [], landCards: [triome, oldTapped, shock, check, pain], identity: id, combos: { included: [], almost: [] } } as never);
    const names = plan.adds.filter((a) => a.kind === 'land').map((a) => a.name);
    expect(names).toContain('Watery Grave');
  });
});
