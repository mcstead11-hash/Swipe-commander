import { describe, it, expect } from 'vitest';
import { rolesOf, setOtagRoles } from '../src/engine/roles';
import { card } from './fixtures';

// Matt 2027-01-01: Spiteful Prankster (Scryfall tags it removal) and Kindlespark Duo (our text check) showed in the
// Removal feed. Damage that can't touch a creature isn't removal, whichever way the card got the role.
const PLAYERS: [string, string][] = [
  ['Spiteful Prankster', 'During your turn, this creature has first strike.\nWhenever another creature dies, this creature deals 1 damage to target player or planeswalker.'],
  ['Kindlespark Duo', '{T}: This creature deals 1 damage to target opponent.\nWhenever you cast a noncreature spell, untap this creature.'],
  ['Hearthborn Battler', 'Haste\nWhenever a player casts their second spell each turn, this creature deals 2 damage to target opponent.'],
  ['Brion Stoutarm', "Lifelink\n{R}, {T}, Sacrifice another creature: Brion Stoutarm deals damage equal to the sacrificed creature's power to target player or planeswalker."],
  ['Theater of Horrors', 'At the beginning of your upkeep, exile the top card of your library.\n{3}{R}: This enchantment deals 1 damage to target opponent or planeswalker.'],
  ['Onakke Javelineer', 'Reach\n{T}: This creature deals 2 damage to target player or battle.'],
];
const BOARD: [string, string][] = [
  ['Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.'],
  ['Flame Wave', "Flame Wave deals 4 damage to target player or planeswalker and each creature that player or that planeswalker's controller controls."],
  ['Searing Blaze', "Searing Blaze deals 1 damage to target player or planeswalker and 1 damage to target creature that player or that planeswalker's controller controls."],
  ["Builder's Bane", "Destroy X target artifacts. Builder's Bane deals damage to each player equal to the number of artifacts they controlled that were put into a graveyard this way."],
  ["Olórin's Searing Light", "Each opponent exiles a creature with the greatest power among creatures that player controls.\nOlórin's Searing Light deals damage to each opponent equal to the power of the creature they exiled."],
  ['Star Athlete', "Menace\nWhenever this creature attacks, choose up to one target nonland permanent. Its controller may sacrifice it. If they don't, this creature deals 5 damage to that player."],
  ['Comet Storm', 'Choose any target, then choose another target for each time this spell was kicked. Comet Storm deals X damage to each of them.'],
  ['All Will Be One', 'Whenever you put one or more counters on a permanent or player, this enchantment deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.'],
  ['Craig Boone, Novac Guard', "Reach, lifelink\nWhenever you attack with two or more creatures, put two quest counters on Craig Boone. When you do, Craig Boone deals damage equal to the number of quest counters on it to up to one target creature unless that creature's controller has Craig Boone deal that much damage to them."],
  ['Terminate', "Destroy target creature. It can't be regenerated."],
];

describe('burn that only hits players is not removal', () => {
  it.each(PLAYERS)('%s', (name, oracle) => {
    expect(rolesOf(card(name, { oracle })), 'by text').not.toContain('removal');
    setOtagRoles(name, ['removal']);
    expect(rolesOf(card(name, { oracle })), 'by tag').not.toContain('removal');
  });
  it.each(BOARD)('%s still counts', (name, oracle) => {
    setOtagRoles(name, ['removal']);
    expect(rolesOf(card(name, { oracle }))).toContain('removal');
  });
});
