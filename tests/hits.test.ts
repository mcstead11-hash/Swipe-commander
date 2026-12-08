import { describe, it, expect } from 'vitest';
import { hitClauses, hitsFor } from '../src/engine/hits';
import { card } from './fixtures';
import type { Card } from '../src/data/types';

const C = (name: string, typeLine: string, oracle = '', p: Partial<Card> = {}) => card(name, { typeLine, oracle, ...p });
const deckOf = (...cs: Card[]) => cs.map((c) => ({ name: c.name, qty: 1, card: c }));
const names = (c: Card, d: Card[]) => hitsFor(c, deckOf(...d))?.names.sort() ?? null;

const pool = [
  C('Rancor', 'Enchantment — Aura', '', { colors: ['G'], mv: 1 }),
  C('Swiftfoot Boots', 'Artifact — Equipment', '', { mv: 2 }),
  C('Smuggler\'s Copter', 'Artifact — Vehicle', '', { mv: 2 }),
  C('Sol Ring', 'Artifact', '', { mv: 1 }),
  C('Llanowar Elves', 'Creature — Elf Druid', '', { colors: ['G'], mv: 1, power: '1' }),
  C('Craterhoof Behemoth', 'Creature — Beast', '', { colors: ['G'], mv: 8, power: '5' }),
  C('Counterspell', 'Instant', '', { colors: ['U'], mv: 2 }),
  C('Ponder', 'Sorcery', '', { colors: ['U'], mv: 1 }),
  C('Forest', 'Basic Land — Forest', '', { isLand: true, mv: 0 }),
  C('Command Tower', 'Land', '', { isLand: true, mv: 0 }),
  C('Mirror Entity', 'Creature — Shapeshifter', '', { keywords: ['Changeling'], colors: ['W'], mv: 3, power: '1' }),
  C('Emeria\'s Call // Emeria, Shattered Skyclave', 'Sorcery // Land', '', { isMdfcLand: true, layout: 'modal_dfc', mv: 7 }),
  C('Lightning Greaves', 'Legendary Artifact — Equipment', '', { mv: 2 }),
];

describe('hits', () => {
  it('Sram counts Auras, Equipment and Vehicles', () => {
    const sram = C('Sram, Senior Edificer', 'Legendary Creature — Dwarf Advisor', 'Whenever you cast an Aura, Equipment, or Vehicle spell, draw a card.');
    expect(names(sram, pool)).toEqual(['Lightning Greaves', 'Rancor', 'Smuggler\'s Copter', 'Swiftfoot Boots']);
    expect(hitClauses(sram)[0].label).toBe('Aura, Equipment, or Vehicle spells');
  });
  it('instant or sorcery triggers (and magecraft)', () => {
    const c = C('Talrand', 'Legendary Creature — Merfolk Wizard', 'Whenever you cast an instant or sorcery spell, create a 2/2 blue Drake creature token with flying.');
    expect(names(c, pool)).toEqual(['Counterspell', 'Emeria\'s Call // Emeria, Shattered Skyclave', 'Ponder']);
    const m = C('Archmage Emeritus', 'Creature — Human Wizard', 'Magecraft — Whenever you cast or copy an instant or sorcery spell, draw a card.');
    expect(hitsFor(m, deckOf(...pool))!.count).toBe(3);
  });
  it('noncreature spells never count lands', () => {
    const c = C('Beast Whisperer?', 'Creature', 'Whenever you cast a noncreature spell, draw a card.');
    const n = names(c, pool)!;
    expect(n).not.toContain('Forest');
    expect(n).not.toContain('Llanowar Elves');
    expect(n).toContain('Sol Ring');
    expect(n).toContain('Emeria\'s Call // Emeria, Shattered Skyclave');
  });
  it('prowess reads as noncreature spells', () => {
    const c = C('Monk', 'Creature — Human Monk', 'Prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)');
    expect(hitsFor(c, deckOf(...pool))!.count).toBe(8);
  });
  it('power 4 or greater', () => {
    const c = C('Garruk\'s Uprising', 'Enchantment', 'When ~ enters, if you control a creature with power 4 or greater, draw a card.\nCreatures you control have trample.\nWhenever a creature with power 4 or greater you control enters, draw a card.');
    const h = hitsFor(c, deckOf(...pool))!;
    expect(h.names).toContain('Craterhoof Behemoth');
    expect(h.labels).toContain('Creatures with power 4 or greater');
  });
  it('power unknown on an older cached card = no number', () => {
    const c = C('Elemental Bond', 'Enchantment', 'Whenever a creature with power 3 or greater you control enters, draw a card.');
    expect(hitsFor(c, deckOf(C('Old', 'Creature — Bear')))).toBeNull();
  });
  it('landfall hits lands, including spell // land cards', () => {
    const c = C('Lotus Cobra', 'Creature — Snake', 'Landfall — Whenever a land you control enters, add one mana of any color.');
    expect(names(c, pool)).toEqual(['Command Tower', 'Emeria\'s Call // Emeria, Shattered Skyclave', 'Forest']);
  });
  it('tribal lords count the tribe, changelings too', () => {
    const c = C('Elvish Archdruid', 'Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.');
    expect(names(c, pool)).toEqual(['Llanowar Elves', 'Mirror Entity']);
    const d = C('Lord', 'Creature — Elf', 'Other Elves you control get +1/+1.');
    expect(names(d, pool)).toEqual(['Llanowar Elves', 'Mirror Entity']);
  });
  it('artifact counts and metalcraft', () => {
    const c = C('Thoughtcast?', 'Creature', 'This gets +1/+1 for each artifact you control.');
    expect(names(c, pool)).toEqual(['Lightning Greaves', 'Smuggler\'s Copter', 'Sol Ring', 'Swiftfoot Boots']);
    const m = C('Galvanic Blast?', 'Instant', 'Deal 2 damage. Metalcraft — It deals 4 instead if you control three or more artifacts.');
    expect(hitsFor(m, deckOf(...pool))!.count).toBe(4);
  });
  it('cost reducers', () => {
    const c = C('Goblin Electromancer?', 'Creature', 'Instant and sorcery spells you cast cost {1} less to cast.');
    expect(hitsFor(c, deckOf(...pool))!.count).toBe(3);
  });
  it('historic and legendary', () => {
    const c = C('Jhoira?', 'Legendary Creature — Human Artificer', 'Whenever you cast a historic spell, draw a card.');
    expect(names(c, pool)).toEqual(['Lightning Greaves', 'Smuggler\'s Copter', 'Sol Ring', 'Swiftfoot Boots']);
  });
  it('mana value', () => {
    const c = C('Big?', 'Creature', 'Whenever you cast a spell with mana value 5 or greater, draw a card.');
    expect(names(c, pool)).toEqual(['Craterhoof Behemoth', 'Emeria\'s Call // Emeria, Shattered Skyclave']);
  });
  it('the card never counts itself', () => {
    const c = C('Elf Lord', 'Creature — Elf', 'Other Elves you control get +1/+1.');
    expect(names(c, [c, ...pool])).not.toContain('Elf Lord');
  });
  it('shows nothing when unsure or when nothing is cared about', () => {
    expect(hitClauses(C('Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.'))).toEqual([]);
    expect(hitClauses(C('Kicker?', 'Creature', 'Whenever you cast a kicked spell, draw a card.'))).toEqual([]);
    expect(hitClauses(C('Opp?', 'Creature', 'Whenever an opponent casts a noncreature spell, draw a card.'))).toEqual([]);
    expect(hitClauses(C('Tokens?', 'Creature', 'Whenever a creature token you control enters, draw a card.'))).toEqual([]);
    expect(hitClauses(C('Any?', 'Creature', 'Whenever you cast a spell, draw a card.'))).toEqual([]);
    expect(hitClauses(C('Self?', 'Creature', 'When ~ enters, draw a card.'))).toEqual([]);
    expect(hitClauses(C('Equipped?', 'Artifact — Equipment', 'Equipped creature gets +2/+2.'))).toEqual([]);
  });
  it('enters / dies / attacks triggers', () => {
    const soul = C('Soul Warden?', 'Creature', 'Whenever another creature enters, you gain 1 life.');
    expect(hitsFor(soul, deckOf(...pool))!.count).toBe(3);
    const blood = C('Blood Artist?', 'Creature', 'Whenever ~ or another creature dies, target player loses 1 life.');
    expect(hitsFor(blood, deckOf(...pool))!.count).toBe(3);
    const ench = C('Constellation?', 'Creature', 'Constellation — Whenever an enchantment you control enters, scry 1.');
    expect(names(ench, pool)).toEqual(['Rancor']);
    const drag = C('Dragon?', 'Creature', 'Whenever one or more Beasts you control attack, draw a card.');
    expect(names(drag, pool)).toEqual(['Craterhoof Behemoth', 'Mirror Entity']);
  });
  it('colors and multi-word lists', () => {
    const c = C('Color?', 'Creature', 'Whenever you cast a white or blue spell, draw a card.');
    expect(names(c, pool)).toEqual(['Counterspell', 'Mirror Entity', 'Ponder']);
    const d = C('Perm?', 'Creature', 'Whenever a nonland, noncreature permanent you control enters, scry 1.');
    expect(names(d, pool)).toEqual(['Lightning Greaves', 'Rancor', 'Smuggler\'s Copter', 'Sol Ring', 'Swiftfoot Boots']);
    expect(hitClauses(C('Bare?', 'Creature', 'Whenever a permanent you control enters, scry 1.'))).toEqual([]);
  });
  it('search targets, attached counts, equip discounts and granted prowess (Matt 2026-12-08)', () => {
    const sun = C('Sunforger', 'Artifact — Equipment', 'Equipped creature gets +4/+0.\n{R}{W}, Unattach this Equipment: Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.\nEquip {3}');
    const bolt = C('Bolt', 'Instant', '', { colors: ['R'], mv: 1 });
    const big = C('Big Red', 'Instant', '', { colors: ['R'], mv: 5 });
    expect(names(sun, [...pool, bolt, big])).toEqual(['Bolt']);
    expect(hitsFor(sun, deckOf(...pool.filter((c) => c.name !== 'Counterspell')))!.count).toBe(0); // confident zero
    const suit = C('Thran Power Suit', 'Artifact — Equipment', 'Equipped creature gets +1/+1 for each Aura and Equipment attached to it and has ward {2}. (Whenever equipped creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {2}.)\nEquip {2} ({2}: Attach to target creature you control. Equip only as a sorcery.)');
    expect(names(suit, pool)).toEqual(['Lightning Greaves', 'Rancor', 'Swiftfoot Boots']);
    const staff = C('Wizard\'s Staff', 'Artifact — Equipment', 'Equipped creature has prowess. (Whenever its controller casts a noncreature spell, that creature gets +1/+1 until end of turn.)\nIf a triggered ability of equipped creature triggers, that ability triggers an additional time.\nEquip Wizard {1}\nEquip {3}');
    const wiz = C('Wiz', 'Creature — Human Wizard', '', { colors: ['U'], power: '1' });
    const h = hitsFor(staff, deckOf(...pool, wiz))!;
    expect(h.labels).toEqual(['Noncreature spells', 'Wizards (cheaper equip)']);
    expect(h.names).toContain('Wiz');
    expect(h.names).toContain('Mirror Entity'); // changeling
    expect(hitClauses(C('Tutor', 'Sorcery', 'Search your library for a card, put it into your hand, then shuffle.'))).toEqual([]);
    expect(names(C('Farseek?', 'Sorcery', 'Search your library for a Forest card, put it onto the battlefield tapped, then shuffle.'), pool)).toEqual(['Forest']);
  });
  it('live-probe fixes: X costs, toughness, modes, labels', () => {
    const gsz = C('Green Sun\'s Zenith', 'Sorcery', 'Search your library for a green creature card with mana value X or less, put it onto the battlefield, then shuffle.');
    expect(names(gsz, pool)).toEqual(['Craterhoof Behemoth', 'Llanowar Elves']);
    expect(hitClauses(gsz)[0].label).toBe('Green creature cards to find');
    const ps = C('Puresteel Paladin', 'Creature — Human Knight', 'Whenever an Equipment you control enters, you may draw a card.\nMetalcraft — Equipment you control have equip {0} as long as you control three or more artifacts.');
    expect(hitClauses(ps).map((c) => c.label)).toEqual(['Equipment', 'Artifacts']);
    const rec = C('Recruiter', 'Creature — Human Soldier', 'When this creature enters, you may search your library for a creature card with toughness 2 or less, reveal it, put it into your hand, then shuffle.');
    expect(hitsFor(rec, deckOf(C('A', 'Creature — Bear', '', { toughness: '2' }), C('B', 'Creature — Bear', '', { toughness: '5' })))!.names).toEqual(['A']);
    const rw = C('Return of the Wildspeaker', 'Instant', 'Choose one —\n• Draw cards equal to the greatest power among non-Human creatures you control.\n• Non-Human creatures you control get +3/+3 until end of turn.');
    expect(hitClauses(rw).map((c) => c.label)).toEqual(['Non-Human creatures']);
    const nf = C('Nightscape Familiar', 'Creature — Zombie', 'Blue spells and red spells you cast cost {1} less to cast.');
    expect(names(nf, pool)).toEqual(['Counterspell', 'Ponder']);
    const om = C('Omnath?', 'Creature — Elemental', 'Whenever ~ or another Elemental you control dies, draw a card.');
    expect(hitClauses(om)[0].label).toBe('Elementals');
    const aff = C('Frogmite?', 'Artifact Creature — Frog', 'Affinity for artifacts');
    expect(hitClauses(aff)[0].label).toBe('Artifact spells');
    const cult = C('Cultivate', 'Sorcery', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.');
    expect(hitClauses(cult)).toEqual([]);
    expect(hitClauses(C('Two?', 'Creature', 'Whenever a creature or artifact you control enters, scry 1.'))[0].label).toBe('Creatures or artifacts');
  });
  it('graveyard recursion targets (Matt 2026-12-08)', () => {
    const titan = C('Sun Titan', 'Creature — Giant', 'Vigilance\nWhenever Sun Titan enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.');
    const n = names(titan, pool)!;
    expect(n).toContain('Sol Ring');
    expect(n).toContain('Forest');
    expect(n).not.toContain('Counterspell');
    expect(n).not.toContain('Craterhoof Behemoth');
    expect(hitClauses(titan)[0].label).toBe('Permanent cards with mana value 3 or less to bring back');
    const sev = C('Sevinne\'s Reclamation', 'Sorcery', 'Return all permanent cards with mana value 3 or less from your graveyard to the battlefield. If this spell was cast from a hand, you may copy it.');
    expect(names(sev, pool)).toEqual(n);
    const rean = C('Reanimate', 'Sorcery', 'Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to its mana value.');
    expect(names(rean, pool)).toEqual(['Craterhoof Behemoth', 'Llanowar Elves', 'Mirror Entity']);
    expect(hitClauses(C('Regrowth', 'Sorcery', 'Return target card from your graveyard to your hand.'))).toEqual([]);
    expect(names(C('Two?', 'Sorcery', 'Return up to two target artifact or enchantment cards from your graveyard to your hand.'), pool)).toEqual(['Lightning Greaves', 'Rancor', 'Smuggler\'s Copter', 'Sol Ring', 'Swiftfoot Boots']);
  });
  it('outputs beat inputs: Teshar counts what it can bring back (Matt 2026-12-08)', () => {
    const teshar = C('Teshar, Ancestor\'s Apostle', 'Legendary Creature — Bird Cleric', 'Flying\nWhenever you cast a historic spell, return target creature card with mana value 3 or less from your graveyard to the battlefield.');
    const h = hitsFor(teshar, deckOf(...pool))!;
    expect(h.names.sort()).toEqual(['Llanowar Elves', 'Mirror Entity']);
    expect(h.labels).toEqual(['Creature cards with mana value 3 or less to bring back']);
    const withCmdr = hitsFor(teshar, [{ name: 'Llanowar Elves', qty: 1, card: pool[4], commander: true }, ...deckOf(pool[10])])!;
    expect(withCmdr.names).toEqual(['Mirror Entity']); // a commander is never a tutor or graveyard target
    expect(h.triggers).toEqual([{ label: 'Historic spells', role: 'input', count: 4 }]);
    // Input only (Sram): the input is the number, no trigger line.
    const sram = C('Sram, Senior Edificer', 'Legendary Creature — Dwarf Advisor', 'Whenever you cast an Aura, Equipment, or Vehicle spell, draw a card.');
    expect(hitsFor(sram, deckOf(...pool))!.triggers).toBeUndefined();
  });
});
