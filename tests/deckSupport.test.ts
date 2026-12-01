import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { addCardOtags } from '../src/engine/roles';
import { bumpOtagVersion } from '../src/engine/steer';
import { sidesOf, themeBalance } from '../src/engine/themeBalance';
import { deckContentThemes } from '../src/engine/quality';
import { scoreCard } from '../src/engine/score';
import { deckStats, targets, deckNotes } from '../src/engine/stats';
import { bigManaOf, rampSize } from '../src/engine/ramp';
import { rampFits } from '../src/engine/staples';
import type { Card, Deck } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

// Matt 2026-12-01: "this deck has quite a few aristocrat / dies-trigger cards, the algorithm should learn what's in the
// deck and surface cards that enable it". And: lots of high-MV cards or X spells → more and bigger ramp.
const B = { identity: ['B'] as Card['identity'], colors: ['B'] as Card['colors'] };
const creature = (name: string, oracle: string, mv = 3, rank = 2000) => card(name, { ...B, typeLine: 'Creature — Vampire', oracle, mv, manaCost: `{${mv - 1}}{B}`, edhrecRank: rank });
const payoffs = [
  creature('Blood Artist', 'Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.', 2, 300),
  creature('Zulaport Cutthroat', 'Whenever Zulaport Cutthroat or another creature you control dies, each opponent loses 1 life and you gain 1 life.', 2, 400),
  creature('Cruel Celebrant', 'Whenever Cruel Celebrant or another creature or planeswalker you control dies, each opponent loses 1 life and you gain 1 life.', 2, 500),
  creature('Bastion of Remembrance', 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.', 3, 700),
  creature('Falkenrath Noble', 'Flying\nWhenever Falkenrath Noble or another creature dies, target player loses 1 life and you gain 1 life.', 4, 600),
  creature('Midnight Reaper', 'Whenever a nontoken creature you control dies, Midnight Reaper deals 1 damage to you and you draw a card.', 3, 800),
];
const outlet = creature('Viscera Seer', 'Sacrifice a creature: Scry 1.', 1, 350);
const fodder = card('Bitterblossom', { ...B, typeLine: 'Kindred Enchantment — Faerie', oracle: 'At the beginning of your upkeep, you lose 1 life and create a 1/1 black Faerie Rogue creature token with flying.', mv: 2, edhrecRank: 900 });
const diesDraw = creature('Doomed Dissenter Draw', 'When this creature dies, draw a card.', 2, 5000); // Scryfall tags it death-trigger; it isn't Aristocrats
const filler = Array.from({ length: 8 }, (_, i) => creature(`Plain Body ${i}`, 'Menace', 3, 9000));
seedCards([...payoffs, outlet, fodder, diesDraw, ...filler, card('Cmdr', { ...B, typeLine: 'Legendary Creature — Vampire', oracle: 'Flying', mv: 4 })]);
addCardOtags('Doomed Dissenter Draw', ['death-trigger']);
addCardOtags('Viscera Seer', ['sacrifice-outlet', 'free-sacrifice-outlet']);
bumpOtagVersion();
const c = (n: string) => cached(n)!;
const main = (names: string[]) => names.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'search' as const }));
// No goal, no vision: the death triggers just got added (search, import, Finish).
const ari = (extra: string[] = []): Deck => deck({ cards: main([...payoffs.map((p) => p.name), ...filler.map((f) => f.name), ...extra]) });

describe('support what the deck already has', () => {
  it('reads Aristocrats off the deck list with no vision picked', () => {
    expect(deckContentThemes(ari())).toContain('aristocrats');
    expect(deckContentThemes(deck({ cards: main(filler.map((f) => f.name)) }))).not.toContain('aristocrats');
    // Turned off stays off.
    const off = ari();
    off.vision = { picks: [], features: [], offThemes: ['theme:aristocrats'] };
    expect(themeBalance(off).some((r) => r.key === 'aristocrats')).toBe(false);
  });

  it('sorts death triggers, outlets and fodder; a lone death-trigger tag is not a payoff', () => {
    expect(sidesOf(c('Blood Artist'), 'aristocrats')).toEqual(['payoff']);
    expect(sidesOf(c('Viscera Seer'), 'aristocrats')).toEqual(['enabler']);
    expect(sidesOf(c('Bitterblossom'), 'aristocrats')).toEqual(['enabler']);
    expect(sidesOf(c('Doomed Dissenter Draw'), 'aristocrats')).toEqual([]);
  });

  it('a pile of death triggers surfaces sac outlets and fodder', () => {
    const d = ari();
    const row = themeBalance(d).find((r) => r.key === 'aristocrats')!;
    expect(row.payoffs.length).toBe(6);
    expect(row.short).toBe('enabler');
    const ctx = { deck: d, stats: deckStats(d), baseline, settings };
    const seer = scoreCard(c('Viscera Seer'), undefined, ctx);
    expect(seer.signals.themeBalance).toBeGreaterThan(0.5);
    expect(seer.reasons.join(' | ')).toMatch(/Your Aristocrats deck needs more enablers \(6 payoffs, 0 enablers\)/);
    expect(scoreCard(c('Bitterblossom'), undefined, ctx).signals.themeBalance).toBeGreaterThan(0.5);
    expect(scoreCard(c('Doomed Dissenter Draw'), undefined, ctx).signals.themeBalance).toBeUndefined();
    // And the outlet now counts as fitting the deck.
    expect(seer.grades?.fitLevel).toBe('enabler');
  });

  it('stops pushing enablers once there are enough', () => {
    const d = ari(['Viscera Seer', 'Bitterblossom', ...Array.from({ length: 7 }, (_, i) => `Outlet ${i}`)]);
    seedCards(Array.from({ length: 7 }, (_, i) => creature(`Outlet ${i}`, 'Sacrifice another creature: Put a +1/+1 counter on this creature.', 2)));
    expect(themeBalance(d).find((r) => r.key === 'aristocrats')!.short).not.toBe('enabler');
  });
});

/* ---------- Big mana ---------- */
const G = { identity: ['G'] as Card['identity'], colors: ['G'] as Card['colors'] };
const spell = (name: string, mv: number, extra: Partial<Card> = {}) => card(name, { ...G, typeLine: 'Creature — Beast', oracle: 'Trample', mv, manaCost: `{${Math.max(0, mv - 1)}}{G}`, ...extra });
const ramp = {
  elves: card('Llanowar Elves', { ...G, typeLine: 'Creature — Elf Druid', oracle: '{T}: Add {G}.', mv: 1, manaCost: '{G}', producedMana: ['G'], edhrecRank: 100 }),
  signet: card('Golgari Signet', { typeLine: 'Artifact', oracle: '{1}, {T}: Add {B}{G}.', mv: 2, producedMana: ['B', 'G'], edhrecRank: 150 }),
  cultivate: card('Cultivate', { ...G, typeLine: 'Sorcery', oracle: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', mv: 3, edhrecRank: 120 }),
  veg: card('Explosive Vegetation', { ...G, typeLine: 'Sorcery', oracle: 'Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.', mv: 4, edhrecRank: 900 }),
  dynamo: card('Thran Dynamo', { typeLine: 'Artifact', oracle: '{T}: Add {C}{C}{C}.', mv: 4, producedMana: ['C'], edhrecRank: 200 }),
  reflection: card('Mana Reflection', { ...G, typeLine: 'Enchantment', oracle: 'If you tap a permanent for mana, it produces twice as much of that mana instead.', mv: 6, edhrecRank: 2500 }),
  ritual: card('Dark Ritual', { typeLine: 'Instant', oracle: 'Add {B}{B}{B}.', mv: 1, edhrecRank: 300 }),
};
const big = [...Array.from({ length: 8 }, (_, i) => spell(`Big Beast ${i}`, 7)), ...Array.from({ length: 4 }, (_, i) => spell(`Hydra X ${i}`, 2, { manaCost: '{X}{G}{G}', oracle: 'This creature enters with X +1/+1 counters on it.' })), ...Array.from({ length: 10 }, (_, i) => spell(`Mid ${i}`, 3))];
const low = Array.from({ length: 22 }, (_, i) => spell(`Cheap ${i}`, 2));
seedCards([...Object.values(ramp), ...big, ...low, card('GCmdr', { ...G, typeLine: 'Legendary Creature — Elf', oracle: 'Vigilance', mv: 4, manaCost: '{3}{G}' })]);
bumpOtagVersion();
const gdeck = (spells: Card[]) => deck({ commanders: ['GCmdr'], cards: main(spells.map((s) => s.name)) });

describe('ramp scales to the curve', () => {
  it('sizes ramp', () => {
    expect(rampSize(ramp.elves)).toBe('small');
    expect(rampSize(ramp.signet)).toBe('small');
    expect(rampSize(ramp.cultivate)).toBe('land');
    expect(rampSize(ramp.veg)).toBe('big');
    expect(rampSize(ramp.dynamo)).toBe('big');
    expect(rampSize(ramp.reflection)).toBe('big');
    expect(rampSize(ramp.ritual)).toBe('small');
  });

  it('a top-heavy deck with X spells wants more ramp; a low curve does not', () => {
    const bm = bigManaOf(big);
    expect(bm.need).toBeGreaterThan(0.8);
    expect(bm.top).toBe(8);
    expect(bm.x).toBe(4);
    expect(bigManaOf(low).need).toBe(0);
    const top = deckStats(gdeck(big)), flat = deckStats(gdeck(low));
    expect(targets(baseline, top, ['G']).roles.ramp).toBe(targets(baseline, flat, ['G']).roles.ramp + 3);
    expect(deckNotes(top, baseline, ['G']).join(' | ')).toMatch(/Top-heavy \(8 spells at 6\+ mana and 4 X spells\), so aiming for 13 ramp/);
  });

  it('big ramp climbs and one-mana dorks slip in a top-heavy deck, not in a low one', () => {
    const d = gdeck(big), ctx = { deck: d, stats: deckStats(d), baseline, settings, identity: ['G'] };
    const veg = scoreCard(ramp.veg, undefined, ctx), elves = scoreCard(ramp.elves, undefined, ctx), cult = scoreCard(ramp.cultivate, undefined, ctx);
    expect(veg.signals.bigRamp).toBeGreaterThan(0.8);
    expect(cult.signals.bigRamp).toBeGreaterThan(0.5);
    expect(elves.signals.bigRamp).toBeLessThan(0);
    expect(veg.reasons.join(' | ')).toMatch(/Big ramp for your 8 spells at 6\+ mana and 4 X spells/);
    const fd = gdeck(low), fctx = { deck: fd, stats: deckStats(fd), baseline, settings, identity: ['G'] };
    expect(scoreCard(ramp.veg, undefined, fctx).signals.bigRamp).toBeUndefined();
    expect(scoreCard(ramp.elves, undefined, fctx).signals.bigRamp).toBeUndefined();
  });

  it('ramp that costs as much as the commander still fits when the deck ramps into a big top end', () => {
    expect(rampFits(ramp.dynamo, 4, 1, 0)).toBe(false);
    expect(rampFits(ramp.dynamo, 4, 1, 8, bigManaOf(big).need)).toBe(true);
  });
});
