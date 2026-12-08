import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { reliableAs } from '../src/engine/reliable';
import { deckStats } from '../src/engine/stats';
import { stapleOptions } from '../src/engine/finish';
import type { Card } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const G = { identity: ['G'] as Card['identity'] };
const c = (name: string, typeLine: string, oracle: string, mv = 2) => card(name, { ...G, typeLine, oracle, mv, manaCost: '{1}{G}' });

// Real oracle text, so the rules are tested on the cards Matt named.
const ramp = {
  zell: c('Zell Dincht', 'Legendary Creature — Human Monk', 'You may play an additional land on each of your turns.\nZell Dincht gets +1/+0 for each land you control.\nAt the beginning of your end step, return a land you control to its owner\'s hand.'),
  pupu: c('PuPu UFO', 'Artifact Creature — Construct Alien', 'Flying\n{T}: You may put a land card from your hand onto the battlefield.\n{3}: Until end of turn, PuPu UFO\'s base power becomes equal to the number of Towns you control.'),
  gnome: c('Deep Gnome Terramancer', 'Creature — Gnome Wizard', 'Flash\nMold Earth — Whenever one or more lands enter the battlefield under an opponent\'s control without being played, you may search your library for a Plains card, put it onto the battlefield tapped, then shuffle. Do this only once each turn.'),
  breaker: c('Professional Face-Breaker', 'Creature — Human Warrior', 'Menace\nWhenever one or more creatures you control deal combat damage to a player, create a Treasure token.\nSacrifice a Treasure: Exile the top card of your library. You may play that card this turn.'),
  map: c('Archaeomancer\'s Map', 'Artifact', 'When Archaeomancer\'s Map enters, search your library for up to two basic Plains cards, reveal them, put them into your hand, then shuffle.\nWhenever a land an opponent controls enters, if that player controls more lands than you, you may put a land card from your hand onto the battlefield.'),
  ritual: c('Dark Ritual', 'Instant', 'Add {B}{B}{B}.', 1),
  dockside: c('Dockside Extortionist', 'Creature — Goblin Pirate', 'When Dockside Extortionist enters, create X Treasure tokens, where X is the number of artifacts and enchantments your opponents control.'),
  // reliable
  ornithopter: c('Ornithopter of Paradise', 'Artifact Creature — Thopter', 'Flying\n{T}: Add one mana of any color.'),
  hart: c('Burnished Hart', 'Artifact Creature — Elk', '{3}, Sacrifice Burnished Hart: Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.', 3),
  solemn: c('Solemn Simulacrum', 'Artifact Creature — Golem', 'When Solemn Simulacrum enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.\nWhen Solemn Simulacrum dies, you may draw a card.', 4),
  cultivate: c('Cultivate', 'Sorcery', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', 3),
  solRing: c('Sol Ring', 'Artifact', '{T}: Add {C}{C}.', 1),
  tithe: c('Smothering Tithe', 'Enchantment', 'Whenever an opponent draws a card, that player may pay {2}. If the player doesn\'t, you create a Treasure token.', 4),
  cobra: c('Lotus Cobra', 'Creature — Snake', 'Landfall — Whenever a land you control enters, add one mana of any color.'),
  rite: c('Cryptolith Rite', 'Enchantment', 'Creatures you control have "{T}: Add one mana of any color."'),
  wildGrowth: c('Wild Growth', 'Enchantment — Aura', 'Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional {G}.', 1),
};
const removal = {
  swords: c('Swords to Plowshares', 'Instant', 'Exile target creature. Its controller gains life equal to its power.', 1),
  beast: c('Beast Within', 'Instant', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', 3),
  claim: c('Nature\'s Claim', 'Instant', 'Destroy target artifact or enchantment. Its controller gains 4 life.', 1),
  dismember: c('Dismember', 'Instant', 'Target creature gets -5/-5 until end of turn.', 3),
  // conditional
  bolt: c('Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', 1),
  bite: c('Rabid Bite', 'Sorcery', 'Target creature you control deals damage equal to its power to target creature you don\'t control.'),
  attackers: c('Divine Verdict', 'Instant', 'Destroy target attacking or blocking creature.', 4),
  shatter: c('Shatter', 'Instant', 'Destroy target artifact.'),
  small: c('Fatal Push', 'Instant', 'Destroy target creature if it has mana value 2 or less.\nRevolt — Destroy that creature if it has mana value 4 or less instead if a permanent you controlled left the battlefield this turn.', 1),
  piracy: c('Ninja Raider', 'Creature — Ninja', 'Whenever Ninja Raider deals combat damage to a player, destroy target creature that player controls.'),
};
const draw = {
  harmonize: c('Harmonize', 'Sorcery', 'Draw three cards.', 4),
  arena: c('Phyrexian Arena', 'Enchantment', 'At the beginning of your upkeep, you draw a card and you lose 1 life.', 3),
  rhystic: c('Rhystic Study', 'Enchantment', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', 3),
  // conditional
  piracy: c('Coastal Piracy', 'Enchantment', 'Whenever a creature you control deals combat damage to an opponent, you may draw a card.', 4),
  catchUp: c('Catch Up Test', 'Enchantment', 'At the beginning of your upkeep, if an opponent has more cards in hand than you, draw two cards.', 3),
  haruspex: c('Grim Haruspex', 'Creature — Human Wizard', 'Whenever another nontoken creature you control dies, draw a card.', 3),
};
const sprout = c('Burst Sprout', 'Creature — Plant', 'When Burst Sprout enters, add {G}{G}.'); // one-shot mana
seedCards([sprout, ...Object.values(ramp), ...Object.values(removal), ...Object.values(draw)]);

const cond = (x: Card, role: string) => !reliableAs(x, role);

describe('reliable vs conditional (Matt 2026-12-08)', () => {
  it('ramp: extra land drops, lands from hand, opponent-land, combat, rituals and one-shot treasure are conditional', () => {
    for (const k of ['zell', 'pupu', 'gnome', 'map', 'ritual', 'dockside'] as const) expect(cond(ramp[k], 'ramp'), k).toBe(true);
  });
  it('ramp: rocks, dorks, land tutors, doublers and repeat treasure (combat engines too) are reliable', () => {
    for (const k of ['breaker', 'ornithopter', 'hart', 'solemn', 'cultivate', 'solRing', 'tithe', 'cobra', 'rite', 'wildGrowth'] as const) expect(cond(ramp[k], 'ramp'), k).toBe(false);
  });
  it('removal: any-creature or any-permanent answers are reliable; narrow, small burn and bite are conditional; combat triggers are fine', () => {
    for (const k of ['swords', 'beast', 'claim', 'dismember', 'piracy'] as const) expect(cond(removal[k], 'removal'), k).toBe(false);
    for (const k of ['bolt', 'bite', 'attackers', 'shatter', 'small'] as const) expect(cond(removal[k], 'removal'), k).toBe(true);
  });
  it('card draw: engines are reliable, combat and death ones too; catch-up draw is conditional', () => {
    for (const k of ['harmonize', 'arena', 'rhystic', 'piracy', 'haruspex'] as const) expect(cond(draw[k], 'draw'), k).toBe(false);
    expect(cond(draw.catchUp, 'draw')).toBe(true);
  });
  it('Stats counts conditional cards as half and lists them', () => {
    const names = ['Dark Ritual', 'Sol Ring', 'Cultivate', 'Lotus Cobra']; // ramp by rules text (no otags in tests)
    const st = deckStats(deck({ commanders: [], cards: names.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) }));
    expect(st.roles.ramp).toBe(3.5);
    expect(st.conditional?.ramp).toEqual(['Dark Ritual']);
  });
  it('Finish ramp rounds lead with reliable ramp', () => {
    const input = { deck: deck({ commanders: [], cards: [] }), baseline, settings, pool: new Map(), poolCards: [sprout, ramp.ornithopter], landCards: [], identity: ['G'] as Card['identity'], combos: { included: [], almost: [] } };
    expect(stapleOptions(input, 'ramp').map((s) => s.card.name)[0]).toBe('Ornithopter of Paradise');
  });
});
