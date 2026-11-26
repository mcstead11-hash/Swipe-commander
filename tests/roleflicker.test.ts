import { describe, it, expect } from 'vitest';
import { rolesOf, setOtagRoles } from '../src/engine/roles';
import { card } from './fixtures';

// Pressure test (2026-11-26): Scryfall's removal/recursion tags and the role text are broad.
const mk = (name: string, oracle: string, typeLine = 'Instant', tagged?: string[]) => {
  if (tagged) setOtagRoles(name, tagged);
  return card(name, { oracle, typeLine });
};

describe('flicker is not removal', () => {
  it('flickering your own stuff', () => {
    for (const c of [
      mk('Ephemerate', 'Exile target creature you control, then return it to the battlefield under its owner\'s control.\nRebound', 'Instant', ['removal']),
      mk('Cloudshift', 'Exile target creature you control, then return that card to the battlefield under your control.'),
      mk('Restoration Angel', 'Flash\nFlying\nWhen this creature enters, exile target non-Angel creature you control, then return that card to the battlefield under your control.', 'Creature — Angel', ['removal']),
      mk('Conjurer\'s Closet', 'At the beginning of your end step, you may exile target creature you control, then return that card to the battlefield under your control.', 'Artifact'),
      mk('Ghostly Flicker', 'Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control.'),
    ]) expect(rolesOf(c), c.name).not.toContain('removal');
  });
  it('real removal still counts', () => {
    expect(rolesOf(mk('Swords to Plowshares', 'Exile target creature. Its controller gains life equal to its power.'))).toContain('removal');
    expect(rolesOf(mk('Path to Exile', 'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.', 'Instant', ['removal']))).toContain('removal');
    expect(rolesOf(mk('Oblivion Ring', 'When this enchantment enters, exile another target nonland permanent.\nWhen this enchantment leaves the battlefield, return the exiled card to the battlefield under its owner\'s control.', 'Enchantment', ['removal']))).toContain('removal');
  });
});

describe('land recursion is not Recursion', () => {
  it('getting lands back', () => {
    for (const c of [
      mk('Crucible of Worlds', 'You may play lands from your graveyard.', 'Artifact', ['recursion']),
      mk('Ramunap Excavator', 'You may play lands from your graveyard.', 'Creature — Naga Cleric', ['recursion']),
      mk('Life from the Loam', 'Return up to three target land cards from your graveyard to your hand.\nDredge 3', 'Sorcery', ['recursion']),
      mk('Splendid Reclamation', 'Return all land cards from your graveyard to the battlefield tapped.', 'Sorcery', ['recursion']),
    ]) expect(rolesOf(c), c.name).not.toContain('recursion');
  });
  it('real recursion still counts', () => {
    expect(rolesOf(mk('Eternal Witness', 'When this creature enters, return target card from your graveyard to your hand.', 'Creature — Human Shaman', ['recursion']))).toContain('recursion');
    expect(rolesOf(mk('Regrowth', 'Return target card from your graveyard to your hand.', 'Sorcery'))).toContain('recursion');
    expect(rolesOf(mk('Reanimate', "Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to that card's mana value.", 'Sorcery', ['recursion']))).toContain('recursion');
    expect(rolesOf(mk('World Shaper', 'Whenever this creature attacks, you may mill three cards.\nWhen this creature dies, return all land cards from your graveyard to the battlefield tapped.', 'Creature', ['recursion']))).not.toContain('recursion');
    expect(rolesOf(mk('Conduit Mixed', 'Return target land card or creature card from your graveyard to your hand.', 'Sorcery', ['recursion']))).toContain('recursion');
  });
});
