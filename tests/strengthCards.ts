import { card } from './fixtures';
import type { Card } from '../src/data/types';

/**
 * Real cards for checking what engine/strength.ts makes of rules text. REAL_SAMPLE is part of a random Scryfall page
 * (red-green cards that care about lands, 2026-12): name | cost | type | power/toughness | EDHREC rank | text (" / " = new line).
 * HOLDOUT was written after the first pass, to check the rules on cards they weren't tuned on. Two general rules
 * (any-card tutors, any-card recursion) were adjusted afterwards, so it's a check, not proof.
 */
export const REAL_SAMPLE = `
Akoum Firebird|{2}{R}{R}|Creature — Phoenix|3/3|18876|Flying, haste / This creature attacks each combat if able. / Landfall — Whenever a land you control enters, you may pay {4}{R}{R}. If you do, return this card from your graveyard to the battlefield.
Akoum Hellkite|{4}{R}{R}|Creature — Dragon|4/4|8632|Flying / Landfall — Whenever a land you control enters, this creature deals 1 damage to any target. If that land is a Mountain, this creature deals 2 damage instead.
Animist's Awakening|{X}{G}|Sorcery||2476|Reveal the top X cards of your library. Put all land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order. / Spell mastery — If there are two or more instant and/or sorcery cards in your graveyard, untap those lands.
Arboreal Grazer|{G}|Creature — Sloth Beast|0/3|2143|Reach / When this creature enters, you may put a land card from your hand onto the battlefield tapped.
Astute Terraformer|{1}{G}|Creature — Vulcan Scientist|2/2|31227|Strange new worlds — {6}: This creature gets +2/+2 until end of turn. This ability costs {X} less to activate, where X is the number of differently named lands you control. Activate only once each turn.
Attercop|{1}{G}|Creature — Spider|2/1|14928|Reach, deathtouch / Landfall — Whenever a land you control enters, this creature gets +1/+1 until end of turn.
Barrel Down Sokenzan|{2}{R}|Instant — Arcane||23685|Sweep — Return any number of Mountains you control to their owner's hand. Barrel Down Sokenzan deals damage to target creature equal to twice the number of Mountains returned this way.
Battlewand Oak|{2}{G}|Creature — Treefolk Warrior|1/3|18010|Whenever a Forest you control enters, this creature gets +2/+2 until end of turn. / Whenever you cast a Treefolk spell, this creature gets +2/+2 until end of turn.
Bear Umbra|{2}{G}{G}|Enchantment — Aura||937|Enchant creature / Enchanted creature gets +2/+2 and has "Whenever this creature attacks, untap all lands you control." / Umbra armor
Ben-Ben, Akki Hermit|{2}{R}{R}|Legendary Creature — Goblin Shaman|1/1|22007|{T}: Ben-Ben deals damage to target attacking creature equal to the number of untapped Mountains you control.
Blackblade Reforged|{2}|Legendary Artifact — Equipment||367|Equipped creature gets +1/+1 for each land you control. / Equip legendary creature {3} / Equip {7}
Brass's Bounty|{6}{R}|Sorcery||1372|For each land you control, create a Treasure token.
Bristly Bill, Spine Sower|{1}{G}|Legendary Creature — Plant Druid|2/2|908|Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature. / {3}{G}{G}: Double the number of +1/+1 counters on each creature you control.
Burgeoning|{G}|Enchantment||901|Whenever an opponent plays a land, you may put a land card from your hand onto the battlefield.
Canopy Baloth|{3}{G}|Creature — Beast|4/3|17741|Landfall — Whenever a land you control enters, this creature gets +2/+2 until end of turn.
Captain Michael Burnham|{2}{R}|Legendary Creature — Human Officer|3/3|17715|Trample / Landfall — Whenever a land you control enters, Captain Burnham deals 1 damage to each opponent. If this is the second time this ability has resolved this turn, put a +1/+1 counter on Captain Burnham.
Cartographer's Survey|{3}{G}|Sorcery||14871|Look at the top seven cards of your library. Put up to two land cards from among them onto the battlefield tapped. Put the rest on the bottom of your library in a random order.
Chimeric Idol|{3}|Artifact||29765|{0}: Tap all lands you control. This artifact becomes a 3/3 Turtle artifact creature until end of turn.
Chromatic Lantern|{3}|Artifact||85|Lands you control have "{T}: Add one mana of any color." / {T}: Add one mana of any color.
Claws of Valakut|{1}{R}{R}|Enchantment — Aura||10809|Enchant creature / Enchanted creature gets +1/+0 for each Mountain you control and has first strike.
Coiling Woodworm|{2}{G}|Creature — Insect Worm|*/1|24401|Coiling Woodworm's power is equal to the number of Forests on the battlefield.
Courser of Kruphix|{1}{G}{G}|Enchantment Creature — Centaur|2/4|1394|Play with the top card of your library revealed. / You may play lands from the top of your library. / Landfall — Whenever a land you control enters, you gain 1 life.
Cultivator Colossus|{4}{G}{G}{G}|Creature — Plant Beast|*/*|1622|Trample / Cultivator Colossus's power and toughness are each equal to the number of lands you control. / When this creature enters, you may put a land card from your hand onto the battlefield tapped. If you do, draw a card and repeat this process.
Dragonmaster Outcast|{R}|Creature — Human Shaman|1/1|1554|At the beginning of your upkeep, if you control six or more lands, create a 5/5 red Dragon creature token with flying.
Dryad of the Ilysian Grove|{2}{G}|Enchantment Creature — Nymph Dryad|2/4|314|You may play an additional land on each of your turns. / Lands you control are every basic land type in addition to their other types.
Earth Servant|{5}{R}|Creature — Elemental|4/4|26949|This creature gets +0/+1 for each Mountain you control.
Elfsworn Giant|{3}{G}{G}|Creature — Giant|5/3|4941|Reach / Landfall — Whenever a land you control enters, create a 1/1 green Elf Warrior creature token.
Eternal Flame|{2}{R}{R}|Sorcery||30038|Eternal Flame deals X damage to target opponent or planeswalker and half X damage, rounded up, to you, where X is the number of Mountains you control.
Eumidian Terrabotanist|{1}{G}|Creature — Insect Druid|2/3|6255|Landfall — Whenever a land you control enters, you gain 1 life.
Evolution Sage|{2}{G}|Creature — Elf Druid|3/2|403|Landfall — Whenever a land you control enters, proliferate.
Explore|{1}{G}|Sorcery||242|You may play an additional land this turn. / Draw a card.
Fear of Exposure|{2}{G}|Enchantment Creature — Nightmare|5/4|19045|As an additional cost to cast this spell, tap two untapped creatures and/or lands you control. / Trample
Fire Dragon|{6}{R}{R}{R}|Creature — Dragon|6/6|27193|Flying / When this creature enters, it deals damage to target creature equal to the number of Mountains you control.
Gaea's Might|{G}|Instant||22881|Domain — Target creature gets +1/+1 until end of turn for each basic land type among lands you control.
Garruk, Primal Hunter|{2}{G}{G}{G}|Legendary Planeswalker — Garruk||2148|+1: Create a 3/3 green Beast creature token. / −3: Draw cards equal to the greatest power among creatures you control. / −6: Create a 6/6 green Wurm creature token for each land you control.
Glaive of the Guildpact|{2}|Artifact — Equipment||14328|Equipped creature gets +1/+0 for each Gate you control and has vigilance and menace. / Equip {3}
Granite Grip|{2}{R}|Enchantment — Aura||15066|Enchant creature / Enchanted creature gets +1/+0 for each Mountain you control.
`;

/** Strong cards and weak ones from across the colors. */
export const HOLDOUT_STRONG = `
Rhystic Study|{2}{U}|Enchantment||10|Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.
Smothering Tithe|{3}{W}|Enchantment||15|Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token.
Cyclonic Rift|{1}{U}|Instant||12|Return target nonland permanent you don't control to its owner's hand. / Overload {6}{U}
Toxic Deluge|{2}{B}|Sorcery||70|As an additional cost to cast this spell, pay X life. / All creatures get -X/-X until end of turn.
Skullclamp|{1}|Artifact — Equipment||60|Equipped creature gets +1/-1. / Whenever equipped creature dies, draw two cards. / Equip {1}
Eternal Witness|{1}{G}{G}|Creature — Human Shaman|2/1|80|When this creature enters, you may return target card from your graveyard to your hand.
Blood Artist|{1}{B}|Creature — Vampire|0/1|90|Whenever this creature or another creature dies, target player loses 1 life and you gain 1 life.
Counterspell|{U}{U}|Instant||20|Counter target spell.
Anguished Unmaking|{1}{W}{B}|Instant||100|Exile target nonland permanent. You lose 3 life.
Demonic Tutor|{1}{B}|Sorcery||18|Search your library for a card, put that card into your hand, then shuffle.
Phyrexian Arena|{1}{B}{B}|Enchantment||120|At the beginning of your upkeep, you draw a card and you lose 1 life.
Mystic Remora|{U}|Enchantment||110|Cumulative upkeep {1} / Whenever an opponent casts a noncreature spell, you may draw a card unless that player pays {4}.
Panharmonicon|{4}|Artifact||150|If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.
Wrath of God|{2}{W}{W}|Sorcery||180|Destroy all creatures. They can't be regenerated.
Solemn Simulacrum|{4}|Artifact Creature — Golem|2/2|30|When this creature enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle. / When this creature dies, you may draw a card.
Sun Titan|{4}{W}{W}|Creature — Giant|6/6|200|Vigilance / Whenever this creature enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.
`;
export const HOLDOUT_WEAK = `
Hill Giant|{3}{R}|Creature — Giant|3/3|29000|
Giant Growth|{G}|Instant||12000|Target creature gets +3/+3 until end of turn.
Angel's Feather|{2}|Artifact||20000|Whenever a player casts a white spell, you may gain 1 life.
Lava Axe|{4}{R}|Sorcery||24000|Lava Axe deals 5 damage to target player or planeswalker.
Holy Strength|{W}|Enchantment — Aura||27000|Enchant creature / Enchanted creature gets +1/+2.
Coral Merfolk|{1}{U}|Creature — Merfolk|2/1|28000|
Shock Troops|{3}{R}|Creature — Human Soldier|2/2|27500|{R}, Sacrifice this creature: It deals 2 damage to any target.
Razor Barrier|{1}{W}|Instant||26000|Target permanent you control gains protection from artifacts or from the color of your choice until end of turn.
Leonin Scimitar|{1}|Artifact — Equipment||16000|Equipped creature gets +1/+1. / Equip {1}
Healing Salve|{W}|Instant||21000|Choose one — / • Target player gains 3 life. / • Prevent the next 3 damage that would be dealt to any target this turn.
Goblin Piker|{1}{R}|Creature — Goblin Warrior|2/1|26500|
Vampire Interloper|{1}{B}|Creature — Vampire Scout|2/1|19000|Flying / This creature can't block.
`;

/** Good cards whose text the rules can't read yet: unknown, so never treated as weak (tests/cut.test.ts). */
export const UNREAD = `
Balan, Wandering Knight|{2}{W}{W}|Legendary Creature — Cat Knight|3/3|7000|First strike / Balan, Wandering Knight has double strike as long as two or more Equipment are attached to it. / {1}{W}: Attach all Equipment you control to Balan.
`;

/** Names a type it gives, not one it needs. */
export const GIVES_TYPES = `
Ultron, Artificial Malevolence|{3}|Legendary Artifact Creature — Robot Villain|2/4|9000|Whenever another nontoken artifact you control enters, you may pay {2}. If you do, create a token that's a copy of it. If the token isn't a creature, it becomes a 2/2 Robot Villain creature in addition to its other types.
`;

const mvOf = (cost: string) => (cost.match(/\{([^}]+)\}/g) || []).reduce((a, s) => { const v = s.slice(1, -1); return a + (/^\d+$/.test(v) ? Number(v) : v === 'X' ? 0 : 1); }, 0);
export const cardsFrom = (text: string): Card[] => text.trim().split('\n').map((line) => {
  const [name, cost, type, pt, rank, ...oracle] = line.split('|');
  const [power, toughness] = pt ? pt.split('/') : [];
  return card(name, { manaCost: cost, mv: mvOf(cost), typeLine: type, power, toughness, edhrecRank: Number(rank), oracle: oracle.join('|').replace(/ \/ /g, '\n') });
});
