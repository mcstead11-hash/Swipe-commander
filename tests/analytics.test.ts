import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { analyze, deckThemes } from '../src/engine/analytics';
import { setOtagRoles } from '../src/engine/roles';
import type { Card } from '../src/data/types';
import { card, deck, baseline } from './fixtures';
import { targets, deckNotes, deckStats } from '../src/engine/stats';

const G = { identity: ['G', 'B'] as Card['identity'] };
const cmdr = card('An Cmdr', { ...G, typeLine: 'Legendary Creature — Elf', manaCost: '{2}{B}{G}', mv: 4, oracle: 'Whenever you sacrifice a creature, create a 1/1 Saproling token.' });
const ramp = card('An Ramp', { ...G, typeLine: 'Sorcery', manaCost: '{1}{G}', oracle: 'Search your library for a basic land card, put it onto the battlefield tapped.' });
const kill = card('An Kill', { ...G, typeLine: 'Instant', manaCost: '{B}{B}', oracle: 'Destroy target creature.' });
const wipe = card('An Wipe', { ...G, typeLine: 'Sorcery', manaCost: '{2}{B}{B}', mv: 4, oracle: 'Destroy all creatures.' });
const mdfc = card('An Mdfc // An Land', { ...G, typeLine: 'Instant // Land', manaCost: '{1}{B} // ', isMdfcLand: true, producedMana: ['B'], oracle: 'Draw two cards.\n//\nAs this enters, you may pay 3 life.' });
const tokens = [1, 2, 3].map((i) => card('An Tok ' + i, { ...G, typeLine: 'Creature — Fungus', manaCost: '{2}{G}', mv: 3, oracle: 'Sacrifice another creature: Create a 1/1 Saproling token.' }));
const tagged = card('An Tagged', { ...G, typeLine: 'Artifact', manaCost: '{3}', mv: 3, oracle: 'Some odd text.' });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, manaCost: '' });
const swampy = card('Swampy Land', { typeLine: 'Land', isLand: true, producedMana: ['B'], mv: 0, manaCost: '' });
seedCards([cmdr, ramp, kill, wipe, mdfc, ...tokens, tagged, forest, swampy]);
setOtagRoles('An Tagged', ['removal']);

const dc = (name: string, qty = 1) => ({ name, qty, board: 'main' as const, addedBy: 'swipe' as const });
const d = deck({ commanders: ['An Cmdr'], cards: [dc('An Ramp'), dc('An Kill'), dc('An Wipe'), dc('An Mdfc // An Land'), ...tokens.map((t) => dc(t.name)), dc('An Tagged'), dc('Forest', 10), dc('Swampy Land', 2)] });

describe('deck analytics', () => {
  const a = analyze(d, baseline, ['B', 'G']);
  const role = (k: string) => a.roles.find((r) => r.key === k)!;

  it('lists the cards behind each role, otags first, MDFC by its spell face', () => {
    expect(role('ramp').cards.map((c) => c.name)).toEqual(['An Ramp']);
    expect(role('removal').cards.map((c) => c.name).sort()).toEqual(['An Kill', 'An Tagged']);
    expect(role('removal').fromOtags).toBe(1);
    expect(role('draw').cards.map((c) => c.name)).toEqual(['An Mdfc // An Land']);
    expect(role('ramp').level).toBe('light'); // 1 vs 10 x 25% progress
  });

  it('counts interaction once per card', () => {
    expect(a.interaction.count).toBe(3); // kill, tagged, wipe
  });

  it('counts lands with MDFCs as full lands', () => {
    expect(a.lands.basics).toBe(10);
    expect(a.lands.nonbasics).toBe(2);
    expect(a.lands.mdfcs.map((c) => c.name)).toEqual(['An Mdfc // An Land']);
    expect(a.lands.effective).toBe(13);
  });

  it('groups the curve by mana value', () => {
    expect(a.curve.cards[3].length).toBe(4);
    expect(a.curve.cards[4].map((c) => c.name)).toEqual(['An Wipe']);
  });

  it('flags a color whose sources trail its pips, naming the heaviest card', () => {
    const b = a.colors.find((c) => c.color === 'B')!;
    expect(b.pips).toBe(5);
    expect(b.sources).toBe(3);
    expect(b.low).toBe(true);
    expect(b.heaviest?.pips).toBe(2);
  });

  it('finds the deck themes from its cards', () => {
    const themes = deckThemes(d).map((t) => t.label.toLowerCase());
    expect(themes.some((t) => t.includes('token'))).toBe(true);
  });
});

describe('role levels', () => {
  it('does not call an unfinished deck heavy, nor light on tutors', () => {
    const a = analyze(d, baseline, ['B', 'G']);
    expect(a.roles.every((r) => r.level !== 'heavy')).toBe(true);
    expect(a.roles.find((r) => r.key === 'tutor')!.level).toBe('ok');
  });

  it('hides counterspells (row, target, interaction) outside blue', () => {
    const a = analyze(d, baseline, ['B', 'R']);
    expect(a.roles.some((r) => r.key === 'counter')).toBe(false);
    expect(a.interaction.roles).toEqual(['removal', 'wipe', 'mass']);
    expect(targets(baseline, undefined, ['B', 'R']).roles.counter).toBe(0);
    expect(deckNotes(deckStats(d), baseline, ['B', 'R']).some((n) => n.includes('counter'))).toBe(false);
    const u = analyze(d, baseline, ['U', 'B']);
    expect(u.roles.find((r) => r.key === 'counter')!.target).toBe(2);
    expect(u.interaction.roles).toContain('counter');
  });
});
