import { describe, it, expect } from 'vitest';
import { commanderQuery, pickLeastPlayed, rollTheme, partnerQuery, pickPartner, type ChallengeFilters } from '../src/engine/challenge';
import { tuning } from '../src/config/tuning';
import { card } from './fixtures';

describe('challenge', () => {
  it('builds commander queries from filters', () => {
    expect(commanderQuery({ colors: [], exactColors: false })).toBe('is:commander legal:commander -is:meldresult');
    expect(commanderQuery({ colors: ['B', 'G'], exactColors: true, maxPrice: 5 })).toBe('is:commander legal:commander -is:meldresult id=bg usd<=5');
    expect(commanderQuery({ colors: ['U'], exactColors: false })).toContain('id<=u');
  });
  it('keeps the least played roll', () => {
    const a = card('A', { edhrecRank: 100 });
    const b = card('B', { edhrecRank: 9000 });
    const c = card('C', { edhrecRank: null });
    expect(pickLeastPlayed([a, b])?.name).toBe('B');
    expect(pickLeastPlayed([a, c, b])?.name).toBe('C');
    expect(pickLeastPlayed([])).toBeUndefined();
  });
  it('rolls a theme from the list and avoids repeating', () => {
    const first = tuning.challenge.themes[0];
    expect(rollTheme(undefined, () => 0)).toBe(first);
    expect(rollTheme(undefined, () => 0, first)).not.toBe(first);
  });
  it('can draw the theme from the commander', () => {
    const cmdr = card('Mill Lord', { typeLine: 'Legendary Creature', oracle: 'Whenever you attack, each opponent mills three cards.' });
    const t = rollTheme(cmdr, () => 0);
    expect(typeof t).toBe('string');
    expect(t.length).toBeGreaterThan(0);
  });
});

describe('partner wheel', () => {
  const f = { colors: [], exactColors: false } as ChallengeFilters;
  const leg = (name: string, oracle: string, typeLine = 'Legendary Creature — Human', keywords: string[] = []) => card(name, { typeLine, oracle, keywords });
  it('finds the legal match for every pairing mechanic', () => {
    expect(partnerQuery(leg('Rebbec', 'Partner (You can have two commanders if both have partner.)', undefined, ['Partner']), f)).toBe('keyword:partner -o:"partner with" -o:"partner—" legal:commander -!"Rebbec"');
    expect(partnerQuery(leg('Pir, Imaginative Rascal', 'Partner with Toothy, Imaginary Friend (When this creature enters...)'), f)).toContain('!"Toothy, Imaginary Friend"');
    expect(partnerQuery(leg('Will', 'Friends forever (You can have two commanders if both have friends forever.)'), f)).toContain('o:"friends forever"');
    expect(partnerQuery(leg('Wilson', 'Choose a Background (You can have a Background as a second commander.)'), f)).toContain('t:background');
    expect(partnerQuery(leg('Raised by Giants', 'Commander creatures you own get +2/+2.', 'Legendary Enchantment — Background'), f)).toContain('o:"choose a background"');
    expect(partnerQuery(leg('Rose Tyler', "Doctor's companion (You can have two commanders if the other is the Doctor.)"), f)).toContain('t:"time lord" t:doctor');
    expect(partnerQuery(leg('The Tenth Doctor', 'Allons-y!', 'Legendary Creature — Time Lord Doctor'), f)).toContain(`o:"doctor's companion"`);
    expect(partnerQuery(leg('Leon', 'Partner—Survivors (You can have two commanders if both have this ability.)'), f)).toContain('o:"Partner—Survivors"');
    expect(partnerQuery(leg('Krenko', 'Tap: make goblins.'), f)).toBeNull();
  });
  it('applies color and price filters, except to Partner with', () => {
    const g = { colors: ['W', 'U'], exactColors: true, maxPrice: 3 } as ChallengeFilters;
    expect(partnerQuery(card('A', { oracle: 'Partner' }), g)).toContain('id<=wu usd<=3');
    expect(partnerQuery(card('B', { oracle: 'Partner with C' }), g)).not.toContain('id<=');
    expect(partnerQuery(card('A', { oracle: 'Partner' }), g, false)).not.toContain('id<=');
  });
  it('picks a different partner on reroll when it can', () => {
    const pool = [card('X'), card('Y')];
    expect(pickPartner(pool, () => 0, 'X')?.name).toBe('Y');
    expect(pickPartner([card('X')], () => 0, 'X')?.name).toBe('X');
    expect(pickPartner([], () => 0)).toBeUndefined();
  });
});
