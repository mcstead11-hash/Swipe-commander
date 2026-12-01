import { describe, it, expect } from 'vitest';
import { featuresOf } from '../src/engine/roles';
import { themeFeaturesOf } from '../src/engine/direction';
import { card } from './fixtures';

const themes = (c: ReturnType<typeof card>) => featuresOf(c).filter((f) => f.startsWith('theme:'));

describe('themes ignore passing mentions', () => {
  it('The Reaver Cleaver is Voltron, not Superfriends', () => {
    const c = card('The Reaver Cleaver', { typeLine: 'Legendary Artifact — Equipment', keywords: ['Equip'],
      oracle: "Equipped creature gets +1/+1 and has trample and \"Whenever this creature deals combat damage to a player or planeswalker, create that many Treasure tokens.\" (Treasures are artifacts with \"{T}, Sacrifice this artifact: Add one mana of any color.\")\nEquip {3}" });
    expect(themes(c)).toContain('theme:voltron');
    expect(themes(c)).not.toContain('theme:superfriends');
    expect(themeFeaturesOf(c)).not.toContain('theme:superfriends');
  });
  it('removal and attack wording around planeswalkers is not Superfriends', () => {
    for (const oracle of [
      'Destroy target creature or planeswalker.',
      'Lightning deals 3 damage to target creature, player, or planeswalker.',
      "Creatures can't attack you or planeswalkers you control unless their controller pays {2} for each of those creatures.",
      'Whenever a creature you control attacks a player or planeswalker, draw a card.',
      'Counter target creature or planeswalker spell.',
    ]) expect(themes(card('X', { oracle, typeLine: 'Instant' }))).not.toContain('theme:superfriends');
  });
  it('cards that care about walkers still read as Superfriends', () => {
    for (const oracle of [
      'Planeswalker spells you cast cost {1} less to cast.',
      'You may activate loyalty abilities of planeswalkers you control twice each turn.',
      'Whenever a planeswalker you control becomes the target of a spell, draw a card.',
      'Put a loyalty counter on each planeswalker you control.',
    ]) expect(themes(card('X', { oracle, typeLine: 'Enchantment' }))).toContain('theme:superfriends');
    expect(themes(card('Inexorable Tide', { typeLine: 'Enchantment', keywords: ['Proliferate'], oracle: 'Whenever you cast a spell, proliferate.' }))).toEqual(['theme:proliferate']); // proliferate is its own theme
    expect(themes(card('Jace', { typeLine: 'Legendary Planeswalker — Jace', oracle: '+1: Draw a card.' }))).toContain('theme:superfriends');
  });
  it('artifact/enchantment removal is not an artifacts or enchantments theme', () => {
    const t = themes(card('Naturalize', { typeLine: 'Instant', oracle: 'Destroy target artifact or enchantment.' }));
    expect(t).not.toContain('theme:artifacts');
    expect(t).not.toContain('theme:enchantments');
    expect(themes(card('Plummet', { typeLine: 'Instant', oracle: 'Destroy target creature with flying.' }))).not.toContain('theme:flying');
  });
  it('reminder text does not add themes', () => {
    expect(themes(card('Treasure maker', { typeLine: 'Creature', oracle: 'When this enters, create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this artifact: Add one mana of any color.")' }))).not.toContain('theme:artifacts');
  });
  it('debuff auras are not Voltron; pump auras are', () => {
    expect(themes(card('Weaken', { typeLine: 'Enchantment — Aura', oracle: 'Enchant creature\nEnchanted creature gets -2/-2.' }))).not.toContain('theme:voltron');
    expect(themes(card('Pump', { typeLine: 'Enchantment — Aura', oracle: 'Enchant creature\nEnchanted creature gets +2/+2.' }))).toContain('theme:voltron');
  });
  it('blink on your own stuff still counts', () => {
    expect(themes(card('Flicker', { typeLine: 'Instant', oracle: "Exile target creature you control, then return that card to the battlefield under its owner's control." }))).toContain('theme:blink');
  });
});

import { isSideTheme } from '../src/engine/steer';
import { chipLabel } from '../src/engine/score';
describe('"You keep picking X" only offers real themes', () => {
  it('blocks roles and broad tags', () => {
    for (const f of ['otag:card-advantage', 'otag:draw', 'otag:ramp', 'otag:mana-rock', 'otag:spot-removal', 'otag:creature-removal', 'otag:board-wipe',
      'otag:tutor', 'otag:counterspell', 'otag:protects-permanent', 'theme:draw', 'theme:etb', 'theme:transform', 'role:draw', 'kw:flying', 'type:creature',
      'otag:landfall', 'otag:synergy-token'])  // raw tags show up as their taxonomy theme instead
      expect(isSideTheme(f), f).toBe(false);
  });
  it('allows deck directions', () => {
    for (const f of ['theme:tokens', 'theme:counters', 'theme:landfall', 'theme:superfriends', 'theme:sacrifice', 'theme:reanimator', 'theme:blink', 'theme:gifts', 'theme:artifacts'])
      expect(isSideTheme(f), f).toBe(true);
  });
  it('names themes in Title Case', () => {
    expect(chipLabel('otag:synergy-token')).toBe('Tokens');
    expect(chipLabel('otag:sacrifice-outlet')).toBe('Sacrifice');
    expect(chipLabel('theme:counters')).toBe('+1/+1 Counters');
  });
});

describe('evergreen keywords are not themes unless the card cares', () => {
  it('a flyer is not a Flying card; a flyers lord is', () => {
    const bird = card('Bird', { typeLine: 'Creature — Bird', keywords: ['Flying'], oracle: 'Flying, vigilance\nWhen this enters, draw a card.' });
    expect(themes(bird)).not.toContain('theme:flying');
    expect(themeFeaturesOf(bird).some((f) => f.includes('flying') || f.includes('vigilance'))).toBe(false);
    expect(themes(card('Lord', { typeLine: 'Creature', oracle: 'Flying\nOther creatures you control with flying get +1/+1.' }))).toContain('theme:flying');
    expect(themes(card('Wall', { typeLine: 'Creature', oracle: "This can't be blocked except by creatures with flying." }))).not.toContain('theme:flying');
  });
  it('lifelink on the card itself is not lifegain; granting it is', () => {
    expect(themes(card('Vamp', { typeLine: 'Creature', keywords: ['Lifelink'], oracle: 'Lifelink' }))).not.toContain('theme:lifegain');
    expect(themes(card('Banner', { typeLine: 'Enchantment', oracle: 'Creatures you control have lifelink.' }))).toContain('theme:lifegain');
  });
});

import { cardThemes } from '../src/engine/direction';
describe('signpost card themes', () => {
  const growth = card("Hydra's Growth", { typeLine: 'Enchantment — Aura', manaCost: '{2}{G}', keywords: ['Enchant'],
    oracle: "Enchant creature\nWhen Hydra's Growth enters the battlefield, put a +1/+1 counter on enchanted creature.\nAt the beginning of your upkeep, double the number of +1/+1 counters on enchanted creature." });
  const propagator = card('Greenhouse Propagator', { typeLine: 'Creature — Cat Druid', manaCost: '{2}{G}',
    oracle: 'Whenever another creature you control enters, you gain 1 life.\n{T}: Add {G}.' });
  it("doubling counters is +1/+1 counters, not Big X", () => {
    expect(themes(growth)).not.toContain('theme:big');
    expect(cardThemes(growth, [growth, propagator]).map(chipLabel)).toEqual(expect.arrayContaining(['+1/+1 Counters', 'Auras']));
  });
  it('Big X needs an X', () => {
    expect(themes(card('Fireball', { manaCost: '{X}{R}', typeLine: 'Sorcery', oracle: 'This spell deals X damage divided as you choose.' }))).toContain('theme:big');
    expect(themes(card('Hunter', { typeLine: 'Creature', oracle: 'Double the power of target creature.' }))).not.toContain('theme:big');
  });
  it('soul-warden style cards read as creatures entering and lifegain', () => {
    const t = cardThemes(propagator, [growth, propagator]).map(chipLabel);
    expect(t).toEqual(expect.arrayContaining(['Creatures Entering', 'Lifegain']));
  });
  it('roles are never shown as a card theme', () => {
    const t = cardThemes(propagator, [growth, propagator]);
    expect(t.some((f) => /ramp|mana-dork|draw|removal/.test(f))).toBe(false);
  });
});
