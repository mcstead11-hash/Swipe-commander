import { describe, it, expect } from 'vitest';
import { addCardOtags } from '../src/engine/roles';
import { themesOf, definingThemes, themeOfFeature } from '../src/engine/themes';
import { THEMES } from '../src/config/themes';
import { tuning } from '../src/config/tuning';
import { card } from './fixtures';
import type { Card } from '../src/data/types';

/** Real oracle text and the Scryfall otags each card had in the live audit (2026-11-26, top ~2,600 commander cards). */
const real = (name: string, typeLine: string, manaCost: string, oracle: string, otags: string[] = [], keywords: string[] = []): Card => {
  addCardOtags(name, otags);
  return card(name, { typeLine, manaCost, oracle, keywords });
};

const cases: [Card, string[], string[]][] = [
  // [card, themes it must have, themes it must not have]
  [real('Rhystic Study', 'Enchantment', '{2}{U}', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', ['tax']), [], ['stax']],
  [real('Reanimate', 'Sorcery', '{B}', "Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to that card's mana value.", ['theft', 'reanimate', 'recursion']), ['reanimator'], ['theft']],
  [real('Growth Spiral', 'Instant', '{G}{U}', 'Draw a card. You may put a land card from your hand onto the battlefield.', ['extra-land', 'cheat-into-play']), ['lands'], ['cheat']],
  [real('Chain of Vapor', 'Instant', '{U}', "Return target nonland permanent to its owner's hand. Then that permanent's controller may sacrifice a land of their choice. If the player does, they may copy this spell and may choose a new target for that copy.", ['sacrifice-outlet']), [], ['landfall', 'sacrifice']],
  [real('Snakeskin Veil', 'Instant', '{G}', "Put a +1/+1 counter on target creature you control. It gains hexproof until end of turn. (It can't be the target of spells or abilities your opponents control.)"), [], ['counters']],
  [real('Faithless Looting', 'Sorcery', '{R}', 'Draw two cards, then discard two cards.\nFlashback {2}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)', [], ['Flashback']), [], ['graveyard']],
  [real('Spark Double', 'Creature — Illusion', '{3}{U}', "You may have this creature enter as a copy of a creature or planeswalker you control, except it enters with an additional +1/+1 counter on it if it's a creature, it enters with an additional loyalty counter on it if it's a planeswalker, and it isn't legendary.", ['clone', 'copy-creature']), ['clones'], ['superfriends']],
  [real('Elesh Norn, Mother of Machines', 'Legendary Creature — Phyrexian Praetor', '{4}{W}', "Vigilance\nIf a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\nPermanents entering don't cause abilities of permanents your opponents control to trigger.", [], ['Vigilance']), ['creature-etb'], []],
  [real('Torbran, Thane of Red Fell', 'Legendary Creature — Dwarf Noble', '{1}{R}{R}{R}', 'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.'), ['burn'], []],
  [real('Maelstrom Wanderer', 'Legendary Creature — Elemental', '{5}{G}{U}{R}', 'Creatures you control have haste.\nCascade, cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order. Then do it again.)', ['cast-from-exile'], ['Cascade']), ['cascade'], ['spells']],
  [real("Herald's Horn", 'Artifact', '{3}', "As this artifact enters, choose a creature type.\nCreature spells you cast of the chosen type cost {1} less to cast.\nAt the beginning of your upkeep, look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand."), ['tribal'], []],
  [real('Persist', 'Sorcery', '{1}{B}', 'Return target nonlegendary creature card from your graveyard to the battlefield with a -1/-1 counter on it.', ['reanimate', 'recursion']), ['reanimator'], ['historic']],
  [real("Green Sun's Zenith", 'Sorcery', '{X}{G}', "Search your library for a green creature card with mana value X or less, put it onto the battlefield, then shuffle. Shuffle Green Sun's Zenith into its owner's library.", ['recursion']), [], ['big']],
  [real("An Offer You Can't Refuse", 'Instant', '{U}', 'Counter target noncreature spell. Its controller creates two Treasure tokens. (They\'re artifacts with "{T}, Sacrifice this token: Add one mana of any color.")', [], ['Treasure']), [], ['artifact-tokens']],
  [real('Toski, Bearer of Secrets', 'Legendary Creature — Squirrel', '{3}{G}', "This spell can't be countered.\nIndestructible\nToski attacks each combat if able.\nWhenever a creature you control deals combat damage to a player, draw a card.", [], ['Indestructible']), ['attack'], ['goad']],
  [real('Enduring Vitality', 'Enchantment Creature — Elk Glimmer', '{1}{G}{G}', "Vigilance\nCreatures you control have \"{T}: Add one mana of any color.\"\nWhen Enduring Vitality dies, if it was a creature, return it to the battlefield under its owner's control. It's an enchantment. (It's not a creature.)", ['death-trigger']), [], ['blink']],
  [real('Sign in Blood', 'Sorcery', '{B}{B}', 'Target player draws two cards and loses 2 life.'), [], ['group-hug']],
  [real('Fact or Fiction', 'Instant', '{3}{U}', 'Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard.', ['self-mill', 'mill']), [], ['graveyard', 'mill']],
  [real('Utopia Sprawl', 'Enchantment — Aura', '{G}', 'Enchant Forest\nAs this Aura enters, choose a color.\nWhenever enchanted Forest is tapped for mana, its controller adds an additional one mana of the chosen color.', [], ['Enchant']), [], ['auras']],
  [real('Mutilate', 'Sorcery', '{2}{B}{B}', 'All creatures get -1/-1 until end of turn for each Swamp you control.', ['lands-matter']), [], ['landfall', 'lands']],
  [real('Imprisoned in the Moon', 'Enchantment — Aura', '{2}{U}', 'Enchant creature, land, or planeswalker\nEnchanted permanent is a colorless land with "{T}: Add {C}" and loses all other card types and abilities.', [], ['Enchant']), [], ['auras', 'superfriends']],
  [real('Blood Artist', 'Creature — Vampire', '{1}{B}', 'Whenever this creature or another creature dies, target player loses 1 life and you gain 1 life.', ['death-trigger', 'life-drain']), ['drain', 'aristocrats'], []],
  [real('Teysa Karlov', 'Legendary Creature — Human Advisor', '{2}{W}{B}', 'If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\nCreature tokens you control have vigilance and lifelink.'), ['aristocrats', 'tokens'], []],
  // New themes (2026-11-30)
  [real('Ulvenwald Tracker', 'Creature — Human Shaman', '{G}', '{1}{G}, {T}: Target creature you control fights another target creature.'), ['fight'], []],
  [real('Aetherworks Marvel', 'Legendary Artifact', '{4}', 'Whenever a permanent you control is put into a graveyard from the battlefield, you get {E}.\n{T}, Pay {E}{E}{E}{E}{E}{E}: Look at the top six cards of your library.'), ['energy'], []],
  [real('Gray Merchant of Asphodel', 'Creature — Zombie', '{3}{B}{B}', 'When Gray Merchant of Asphodel enters, each opponent loses X life, where X is your devotion to black. You gain life equal to the life lost this way.'), ['devotion'], []],
  [real("Marit Lage's Slumber", 'Legendary Snow Enchantment', '{1}{U}', "Whenever Marit Lage's Slumber or another snow permanent you control enters, scry 1."), ['snow'], []],
  [real('Ohran Frostfang', 'Snow Creature — Snake', '{3}{G}{G}', 'Attacking creatures you control have deathtouch.\nWhenever a creature you control deals combat damage to a player, draw a card.'), [], ['snow']],
  [real('Snapcaster Mage', 'Creature — Human Wizard', '{1}{U}', 'Flash\nWhen Snapcaster Mage enters, target instant or sorcery card in your graveyard gains flashback until end of turn.', [], ['Flash']), ['flashback'], []],
  [real('Faithless Looting', 'Sorcery', '{R}', 'Draw two cards, then discard two cards.\nFlashback {2}{R}', [], ['Flashback']), [], ['flashback']],
  [real('Future Sight', 'Enchantment', '{2}{U}{U}{U}', 'Play with the top card of your library revealed.\nYou may play lands and cast spells from the top of your library.'), ['topdeck'], []],
  [real('Jodah, the Unifier', 'Legendary Creature — Human Wizard', '{W}{U}{B}{R}{G}', 'Whenever you cast a legendary spell from your hand, exile cards from the top of your library until you exile a legendary nonland card with lesser mana value.'), [], ['topdeck']],
  [real('Azusa, Lost but Seeking', 'Legendary Creature — Human Monk', '{2}{G}', 'You may play two additional lands on each of your turns.', ['extra-land']), ['lands'], ['landfall']],
  [real('Lotus Cobra', 'Creature — Snake', '{1}{G}', 'Landfall — Whenever a land you control enters, add one mana of any color.', ['landfall'], ['Landfall']), ['landfall'], ['lands']],
  // Splits and additions (2026-11-30, second batch)
  [real('Hapatra, Vizier of Poisons', 'Legendary Creature — Human Cleric', '{B}{G}', 'Whenever you put one or more -1/-1 counters on a creature, create a 1/1 green Snake creature token with deathtouch.'), ['minus-counters'], ['counters']],
  [real('Grapeshot', 'Sorcery', '{1}{R}', 'Grapeshot deals 1 damage to any target.\nStorm', [], ['Storm']), ['storm'], ['spells']],
  [real('Viscera Seer', 'Creature — Vampire Wizard', '{B}', 'Sacrifice a creature: Scry 1.'), ['sacrifice'], ['aristocrats']],
  [real('Grave Pact', 'Enchantment', '{1}{B}{B}{B}', 'Whenever a creature you control dies, each other player sacrifices a creature.'), ['aristocrats'], []],
  [real('Palace Jailer', 'Creature — Human Soldier', '{2}{W}{W}', 'When Palace Jailer enters, you become the monarch.'), ['monarch'], ['politics']],
  [real('Gilded Goose', 'Creature — Bird', '{G}', 'Flying\nWhen Gilded Goose enters, create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color.', [], ['Flying']), ['food'], ['artifact-tokens']],
  [real('Sulfuric Vortex', 'Enchantment', '{1}{R}{R}', "At the beginning of each player's upkeep, Sulfuric Vortex deals 2 damage to that player."), ['group-slug'], []],
  [real('Howling Mine', 'Artifact', '{2}', "At the beginning of each player's draw step, if Howling Mine is untapped, that player draws an additional card."), [], ['group-slug']],
  [real('Edgewall Innkeeper', 'Creature — Human Peasant', '{G}', 'Whenever you cast a creature spell that has an Adventure, draw a card.'), ['adventure'], []],
  [real('Jhoira of the Ghitu', 'Legendary Creature — Human Wizard', '{1}{U}{R}', "{2}, Exile a nonland card from your hand: Put four time counters on the exiled card. If it doesn't have suspend, it gains suspend."), ['time-counters'], []],
  [real('Gyruda, Doom of Depths', 'Legendary Creature — Demon Kraken', '{4}{U/B}{U/B}', 'When Gyruda enters, each player mills four cards. Put a creature card with an even mana value from among the milled cards onto the battlefield under your control.'), ['mana-value'], []],
];

describe('theme taxonomy on real cards (live audit)', () => {
  for (const [c, has, not] of cases) {
    it(`${c.name}: ${has.join(', ') || 'no theme'}`, () => {
      const t = themesOf(c);
      for (const k of has) expect(t, `${c.name} should be ${k}`).toContain(k);
      for (const k of not) expect(t, `${c.name} should not be ${k}`).not.toContain(k);
      expect(definingThemes(c).length).toBeLessThanOrEqual(3);
    });
  }
});

describe('taxonomy hygiene', () => {
  it('every theme has a Title Case label, a search, and a unique key', () => {
    expect(new Set(THEMES.map((t) => t.key)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect(t.label, t.key).toMatch(/^[A-Z+\-0-9]/);
      expect(t.label.split(/[\s-]/).filter((w) => w.length > 3).every((w) => /^[A-Z+\-]/.test(w)), t.label).toBe(true);
      expect(t.query, t.key).toBeTruthy();
    }
  });
  it('roles are never themes, and a role tag alone never earns one', () => {
    const strong = new Set(THEMES.flatMap((t) => t.otags || []));
    for (const r of tuning.roles) {
      expect(themeOfFeature('theme:' + r.key), r.key).toBeUndefined();
      for (const o of r.otags) expect(strong.has(o), o).toBe(false);
    }
  });
  it('every theme the goal box can name exists', () => {
    const named = Object.values(tuning.goal.keywords).flat().filter((f) => f.startsWith('theme:'));
    for (const f of named) expect(themeOfFeature(f), f).toBeDefined();
  });
});
