import { describe, it, expect } from 'vitest';
import { companionBlock, companionQuery } from '../src/engine/companion';
import { card } from './fixtures';

describe('companion rules', () => {
  it('Lurrus allows cheap permanents and any instants', () => {
    expect(companionBlock(card('Sol Ring', { mv: 1 }), 'Lurrus of the Dream-Den')).toBeNull();
    expect(companionBlock(card('Rocket', { mv: 3, typeLine: 'Artifact' }), 'Lurrus of the Dream-Den')).toMatch(/mana value 3/);
    expect(companionBlock(card('Big spell', { mv: 6, typeLine: 'Sorcery' }), 'Lurrus of the Dream-Den')).toBeNull();
    expect(companionBlock(card('Land', { mv: 0, typeLine: 'Land', isLand: true }), 'Lurrus of the Dream-Den')).toBeNull();
  });
  it('Jegantha rejects repeated mana symbols', () => {
    expect(companionBlock(card('A', { manaCost: '{1}{G}{G}' }), 'Jegantha, the Wellspring')).toMatch(/\{G\}/);
    expect(companionBlock(card('B', { manaCost: '{2}{G}{U}' }), 'Jegantha, the Wellspring')).toBeNull();
  });
  it('Kaheera checks creature types', () => {
    expect(companionBlock(card('Cat', { typeLine: 'Creature — Cat Warrior' }), 'Kaheera, the Orphanguard')).toBeNull();
    expect(companionBlock(card('Elf', { typeLine: 'Creature — Elf' }), 'Kaheera, the Orphanguard')).not.toBeNull();
  });
  it('Zirda needs an activated ability on permanents', () => {
    expect(companionBlock(card('Rock', { oracle: '{T}: Add {C}.' }), 'Zirda, the Dawnwaker')).toBeNull();
    expect(companionBlock(card('Sword', { oracle: 'Equipped creature gets +2/+2.\nEquip {2}' }), 'Zirda, the Dawnwaker')).toBeNull();
    expect(companionBlock(card('Anthem', { typeLine: 'Enchantment', oracle: 'Creatures you control get +1/+1.' }), 'Zirda, the Dawnwaker')).not.toBeNull();
  });
  it('Umori follows the deck’s main type', () => {
    const deck = [card('a', { typeLine: 'Creature — Elf' }), card('b', { typeLine: 'Creature — Elf' }), card('c', { typeLine: 'Artifact' })];
    expect(companionBlock(card('x', { typeLine: 'Instant' }), 'Umori, the Collector', deck)).toMatch(/creature/);
    expect(companionBlock(card('y', { typeLine: 'Artifact Creature — Golem' }), 'Umori, the Collector', deck)).toBeNull();
  });
  it('adds a Scryfall clause for searchable rules', () => {
    expect(companionQuery('Lurrus of the Dream-Den')).toContain('mv>2');
    expect(companionQuery(undefined)).toBe('');
  });
});

import { isGenericStaple } from '../src/engine/phase';
describe('staple limiter', () => {
  it('treats ubiquitous cards as staples whatever their role, unless they synergize', () => {
    const hi = card('Heroic Intervention', { edhrecRank: 60, typeLine: 'Instant', oracle: 'Permanents you control gain hexproof and indestructible until end of turn.' });
    expect(isGenericStaple(hi, { name: hi.name, signals: { 'edhrec.synergy': 0 }, reasons: [] })).toBe(true);
    expect(isGenericStaple(hi, { name: hi.name, signals: { 'edhrec.synergy': 0.3 }, reasons: [] })).toBe(false);
    const niche = card('Niche', { edhrecRank: 9000, oracle: 'Elves you control get +1/+1.' });
    expect(isGenericStaple(niche, { name: 'Niche', signals: { 'edhrec.synergy': 0, 'edhrec.inclusion': 0.1 }, reasons: [] })).toBe(false);
  });
});
