import { describe, it, expect, beforeEach } from 'vitest';
import { bracketFlagsOf, loadIndexes } from '../src/engine/roles';
import { card } from './fixtures';

const C = (name: string, oracle: string) => card(name, { oracle });
const cards = {
  liliana: C('Liliana, Dreadhorde General', 'Whenever a creature you control dies, draw a card.\n+1: Create a 2/2 black Zombie creature token.\n−4: Each player sacrifices two creatures.\n−9: Each opponent chooses a permanent they control of each permanent type and sacrifices the rest.'),
  armageddon: C('Armageddon', 'Destroy all lands.'),
  ravages: C('Ravages of War', 'Destroy all lands.'),
  jokulhaups: C('Jokulhaups', 'Destroy all artifacts, creatures, and lands. They can\'t be regenerated.'),
  sunder: C('Sunder', 'Return all lands to their owners\' hands.'),
  winter: C('Winter Orb', 'As long as Winter Orb is untapped, players can\'t untap more than one land during their untap steps.'),
  stasis: C('Rising Waters', 'Lands don\'t untap during their controllers\' untap steps.'),
  ruination: C('Ruination', 'Destroy all nonbasic lands.'),
  tectonic: C('Tectonic Break', 'Each player sacrifices X lands.'),
  wrath: C('Wrath of God', 'Destroy all creatures. They can\'t be regenerated.'),
  cultivate: C('Cultivate', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.'),
};

describe('mass land denial', () => {
  beforeEach(() => {
    // Scryfall's tagger is broad: pretend it tagged everything here, Liliana included.
    loadIndexes({ roles: {}, otags: {}, flags: Object.fromEntries(Object.values(cards).map((c) => [c.name.toLowerCase(), ['massLandDenial']])) });
  });
  const mld = (c: { oracle: string; name: string }) => bracketFlagsOf(c as never).includes('massLandDenial');
  it('does not flag a planeswalker ultimate', () => expect(mld(cards.liliana)).toBe(false));
  it('does not flag non-land effects even if tagged', () => { expect(mld(cards.wrath)).toBe(false); expect(mld(cards.cultivate)).toBe(false); });
  it('flags real MLD', () => {
    for (const c of [cards.armageddon, cards.ravages, cards.jokulhaups, cards.sunder, cards.stasis, cards.ruination, cards.tectonic, cards.winter]) expect(mld(c), c.name).toBe(true);
  });
});
