import { describe, it, expect } from 'vitest';
import { rolesOf, realDraw, unconditionalWipe, addCardOtags, loadIndexes } from '../src/engine/roles';
import { card } from './fixtures';

const c = (name: string, oracle: string, typeLine = 'Sorcery') => card(name, { oracle, typeLine });

describe('card draw means real card advantage (Matt 2026-12-01)', () => {
  const yes = [
    c('Harmonize', 'Draw three cards.'),
    c('Inspiring Call', 'Draw a card for each creature you control with a +1/+1 counter on it. Those creatures gain indestructible until end of turn.', 'Instant'),
    c('Lifeblood Hydra', "Trample\nLifeblood Hydra enters with X +1/+1 counters on it.\nWhen Lifeblood Hydra dies, you gain life and draw cards equal to its power.", 'Creature — Hydra'),
    c('Greater Good', "Sacrifice a creature: Draw cards equal to the sacrificed creature's power, then discard three cards.", 'Enchantment'),
    c('Return of the Wildspeaker', 'Choose one —\n• Draw cards equal to the greatest power among non-Human creatures you control.\n• Non-Human creatures you control get +3/+3 until end of turn.', 'Instant'),
    c('Phyrexian Arena', 'At the beginning of your upkeep, you draw a card and you lose 1 life.', 'Enchantment'),
    c('Rhystic Study', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', 'Enchantment'),
    c('Night\'s Whisper', 'You draw two cards and you lose 2 life.'),
    c('Sylvan Library', 'At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn.', 'Enchantment'),
    c('Light Up the Stage', 'Exile the top two cards of your library. Until the end of your next turn, you may play those cards.'),
    c('Windfall', 'Each player discards their hand, then draws cards equal to the greatest number of cards a player discarded this way.'),
  ];
  const no = [
    c('Migration Path', 'Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.\nCycling {2} ({2}, Discard this card: Draw a card.)'),
    c('Agonasaur Rex', 'Trample, hexproof\nCycling {2} ({2}, Discard this card: Draw a card.)\nWhen you cycle Agonasaur Rex, put two +1/+1 counters on up to one target creature or Vehicle. It gains trample and indestructible until end of turn.', 'Creature — Dinosaur'),
    c('Merfolk Looter', '{T}: Draw a card, then discard a card.', 'Creature — Merfolk Rogue'),
    c('Faithless Looting', 'Draw two cards, then discard two cards.\nFlashback {2}{R}'),
    c('Opt', 'Scry 1.\nDraw a card.', 'Instant'),
    c('Elvish Visionary', 'When Elvish Visionary enters, draw a card.', 'Creature — Elf Shaman'),
    c('Tormenting Voice', 'As an additional cost to cast this spell, discard a card.\nDraw two cards.'),
  ];
  it.each(yes.map((x) => [x.name, x]))('%s is card draw', (_, x) => {
    expect(realDraw(x)).not.toBe(false);
    expect(rolesOf(x)).toContain('draw');
  });
  it.each(no.map((x) => [x.name, x]))('%s is not card draw', (_, x) => {
    expect(realDraw(x)).toBe(false);
    expect(rolesOf(x)).not.toContain('draw');
  });
  it("overrides Scryfall's broad draw tag", () => {
    loadIndexes({ roles: { 'migration path': ['draw', 'ramp'], 'fact or fiction': ['draw'] }, flags: {}, otags: {} });
    addCardOtags('Migration Path', ['draw', 'cycling']);
    expect(rolesOf(no[0])).toEqual(['ramp']);
    // No "draw" in the text at all: the tag is trusted.
    const fof = c('Fact or Fiction', 'Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard.', 'Instant');
    expect(rolesOf(fof)).toContain('draw');
  });
});

describe('unconditional board wipes (Matt 2026-12-01)', () => {
  const yes = [
    c('Wrath of God', "Destroy all creatures. They can't be regenerated."),
    c('Damnation', "Destroy all creatures. They can't be regenerated."),
    c('Toxic Deluge', 'As an additional cost to cast this spell, pay X life.\nAll creatures get -X/-X until end of turn.'),
    c('Merciless Eviction', 'Choose one —\n• Exile all artifacts.\n• Exile all creatures.\n• Exile all enchantments.\n• Exile all planeswalkers.'),
    c('Plague Wind', "Destroy all creatures you don't control. They can't be regenerated."),
    c('Austere Command', 'Choose two —\n• Destroy all artifacts.\n• Destroy all enchantments.\n• Destroy all creatures with mana value 3 or less.\n• Destroy all creatures with mana value 4 or greater.'),
    c('Hour of Revelation', 'This spell costs {3} less to cast if there are ten or more nonland permanents on the battlefield.\nDestroy all nonland permanents.'),
    c('Supreme Verdict', "This spell can't be countered.\nDestroy all creatures."),
    c('Black Sun\'s Zenith', "Put X -1/-1 counters on each creature. Shuffle Black Sun's Zenith into its owner's library."),
    c('Farewell', 'Choose one or more —\n• Exile all artifacts.\n• Exile all creatures.\n• Exile all enchantments.\n• Exile all graveyards.'),
  ];
  const no = [
    c('Whiptongue Hydra', 'Reach\nWhen Whiptongue Hydra enters, destroy all creatures with flying. Put a +1/+1 counter on Whiptongue Hydra for each creature destroyed this way.', 'Creature — Lizard Hydra'),
    c('Blasphemous Act', 'This spell costs {1} less to cast for each creature on the battlefield.\nBlasphemous Act deals 13 damage to each creature.'),
    c('Massacre Wurm', 'When Massacre Wurm enters, creatures your opponents control get -2/-2 until end of turn.', 'Creature — Wurm'),
    c('Evacuation', "Return all creatures to their owners' hands."),
    c('In Garruk\'s Wake', 'Destroy all creatures you don\'t control and all planeswalkers you don\'t control.'),
    c('Kindred Dominance', 'Choose a creature type. Destroy all creatures that aren\'t of the chosen type.'),
    c('Settle the Wreckage', 'Exile all attacking creatures target player controls. That player may search their library for that many basic land cards.', 'Instant'),
  ];
  // Austere Command: the "with mana value" modes are conditional.
  it.each(yes.filter((x) => x.name !== 'Austere Command').map((x) => [x.name, x]))('%s clears every creature', (_, x) => {
    expect(unconditionalWipe(x)).toBe(true);
  });
  it.each([...no.filter((x) => x.name !== "In Garruk's Wake"), yes.find((x) => x.name === 'Austere Command')!].map((x) => [x.name, x]))('%s is conditional', (_, x) => {
    expect(unconditionalWipe(x)).toBe(false);
  });
  it('one-sided wipes count: In Garruk\'s Wake', () => {
    expect(unconditionalWipe(no.find((x) => x.name === "In Garruk's Wake")!)).toBe(true);
  });
  it('conditional wipes are still board wipes', () => {
    expect(rolesOf(no[0])).toContain('wipe');
  });
});
