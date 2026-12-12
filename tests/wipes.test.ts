import { describe, it, expect } from 'vitest';
import { heuristicRoles, rolesOf, wipesCreatures } from '../src/engine/roles';
import { card } from './fixtures';
import { tuning } from '../src/config/tuning';

const c = (name: string, oracle: string, typeLine = 'Sorcery') => card(name, { oracle, typeLine });
const yes = [
  c('Wrath of God', "Destroy all creatures. They can't be regenerated."),
  c('Cacophony Unleashed', 'When Cacophony Unleashed enters, if you cast it, destroy all nonenchantment creatures.', 'Enchantment'),
  c('Evacuation', "Return all creatures to their owners' hands."),
  c('Toxic Deluge', 'As an additional cost to cast this spell, pay X life.\nAll creatures get -X/-X until end of turn.'),
  c('Massacre Wurm', 'When Massacre Wurm enters, creatures your opponents control get -2/-2 until end of turn.', 'Creature — Wurm'),
  c('Blasphemous Act', 'This spell costs {1} less to cast for each creature on the battlefield.\nBlasphemous Act deals 13 damage to each creature.'),
  c('Cyclonic Rift', "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U} (You may cast this spell for its overload cost. If you do, change its text by replacing all instances of \"target\" with \"each.\")", 'Instant'),
  c('Merciless Eviction', 'Choose one —\n• Exile all artifacts.\n• Exile all creatures.\n• Exile all enchantments.\n• Exile all planeswalkers.'),
  c('Pernicious Deed', 'When Pernicious Deed is put into a graveyard... {X}, Sacrifice Pernicious Deed: Destroy each artifact, creature, and enchantment with mana value X or less.', 'Enchantment'),
  c('Cyclonic Doom', 'Destroy all nonland permanents.'),
];
const no = [
  c('Fade from History', 'Each player who controls an artifact or enchantment creates a 2/2 green Bear creature token. Then destroy all artifacts and enchantments.'),
  c("Multani's Decree", 'Destroy all enchantments. You gain 2 life for each enchantment destroyed this way.'),
  c('Vandalblast', "Destroy target artifact you don't control.\nOverload {4}{R}"),
  c('Doom Blade', 'Destroy target nonblack creature.', 'Instant'),
  c('Rest in Peace', 'When Rest in Peace enters, exile all cards from all graveyards.', 'Enchantment'),
  c('Edict', 'Each opponent sacrifices a creature.', 'Instant'),
];

describe('board wipes mean creature wipes', () => {
  it.each(yes.map((x) => [x.name, x]))('%s is a board wipe', (_, x) => {
    expect(wipesCreatures(x)).toBe(true);
  });
  it.each(no.map((x) => [x.name, x]))('%s is not a board wipe', (_, x) => {
    expect(wipesCreatures(x)).toBe(false);
  });
  it('the text heuristic and the filter agree on classic wipes', () => {
    expect(rolesOf(yes[0])).toContain('wipe');
    expect(heuristicRoles(no[1])).not.toContain('removal');
  });
});

describe('mass interaction (one role since 2026-12-12) and graveyard hate (Matt 2026-11-29)', () => {
  it('creature wipes, sweepers that skip creatures, fogs and attack taxes all count as Mass Interaction', () => {
    expect(rolesOf(yes[0])).toContain('wipe');
    expect(rolesOf(no[0])).toContain('wipe'); // Fade from History
    expect(rolesOf(no[1])).toContain('wipe'); // Multani's Decree
    expect(rolesOf(c('Fog', 'Prevent all combat damage that would be dealt this turn.', 'Instant'))).toContain('wipe');
    expect(rolesOf(c('Propaganda', "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.", 'Enchantment'))).toContain('wipe');
    expect(rolesOf(no[3])).not.toContain('wipe'); // Doom Blade: spot removal
  });
  it('there is one bar for it, not two', () => {
    expect(tuning.roles.filter((r) => /wipe|mass/i.test(r.key + r.label)).map((r) => r.label)).toEqual(['Mass Interaction']);
  });
  it('graveyard hate is its own role', () => {
    expect(rolesOf(no[4])).toContain('gyhate'); // Rest in Peace
    expect(rolesOf(no[4])).not.toContain('wipe');
    expect(rolesOf(c('Relic of Progenitus', '{T}: Target player exiles a card from their graveyard.\n{1}, Exile Relic of Progenitus: Exile all graveyards. Draw a card.', 'Artifact'))).toContain('gyhate');
  });
});
