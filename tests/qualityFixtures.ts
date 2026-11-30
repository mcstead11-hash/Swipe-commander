/**
 * Realistic pools for the Quality / Fit evaluation (tests/quality.test.ts, tools/eval/quality.ts).
 * Real cards with their real rules text. EDHREC ranks and inclusion shares are approximate
 * (from memory, late 2026), close enough to rank cards the way the live data would.
 * Signals mimic the sources: `cmdr` = on the commander's EDHREC page (inclusion, synergy),
 * `pop` = Scryfall's most-played pages, none = pulled in by a goal search (like Captain Michael Burnham).
 */
import { seedCards, cached } from '../src/data/cards';
import { addCardOtags } from '../src/engine/roles';
import { bumpOtagVersion } from '../src/engine/steer';
import { rank, deckFeatureCounts, type Scored } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { feedStaplesCapped } from '../src/engine/finish';
import { goalFeatures } from '../src/engine/goal';
import { tuning } from '../src/config/tuning';
import type { Card, Color, Deck, Settings } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck as mkDeck, baseline } from './fixtures';

/** Labels used in assertions and the report. */
export type Kind = 'payoff' | 'weak' | 'staple' | 'offtheme' | 'mid' | 'touch' | 'cmdr';

interface Row {
  name: string; cost: string; type: string; text: string; rank: number | null; kind: Kind;
  otags?: string[]; kw?: string[]; cmdr?: [number, number]; theme?: number; gc?: boolean;
}

const r = (name: string, cost: string, type: string, text: string, rank: number | null, kind: Kind, extra: Partial<Row> = {}): Row =>
  ({ name, cost, type, text, rank, kind, ...extra });

const mvOf = (cost: string) => (cost.match(/\{([^}]+)\}/g) || []).reduce((a, s) => { const v = s.slice(1, -1); return a + (/^\d+$/.test(v) ? Number(v) : v === 'X' ? 0 : 1); }, 0);
const colorsOf = (cost: string) => [...new Set((cost.match(/[WUBRG]/g) || []) as Color[])];

export interface Scenario {
  key: string; label: string; commander: Row; goal: string; vision?: string[]; picks: string[];
  rows: Row[];
}

/* ---------------- Landfall: Omnath, Locus of Rage (the screenshot case) ---------------- */
const LANDFALL: Scenario = {
  key: 'landfall', label: 'Landfall (Omnath, Locus of Rage)', goal: 'Landfall', vision: ['theme:landfall', 'theme:lands', 'theme:burn'],
  picks: ['Lotus Cobra', 'Tireless Provisioner', 'Weather the Storm'],
  commander: r('Omnath, Locus of Rage', '{3}{R}{R}{G}{G}', 'Legendary Creature — Elemental', 'Landfall — Whenever a land you control enters, create a 5/5 red and green Elemental creature token.\nWhenever Omnath, Locus of Rage or another Elemental you control dies, Omnath deals 3 damage to any target.', 900, 'cmdr', { otags: ['landfall'], kw: ['Landfall'] }),
  rows: [
    r('Lotus Cobra', '{1}{G}', 'Creature — Snake', 'Landfall — Whenever a land you control enters, add one mana of any color.', 700, 'payoff', { otags: ['landfall', 'ramp'], kw: ['Landfall'], cmdr: [0.52, 0.3] }),
    r('Tireless Provisioner', '{2}{G}', 'Creature — Elf Scout', 'Landfall — Whenever a land you control enters, create a Food token or a Treasure token.', 150, 'payoff', { otags: ['landfall', 'ramp'], kw: ['Landfall'], cmdr: [0.48, 0.2] }),
    r('Avenger of Zendikar', '{5}{G}{G}', 'Creature — Elemental', 'When Avenger of Zendikar enters, create a 0/1 green Plant creature token for each land you control.\nLandfall — Whenever a land you control enters, you may put a +1/+1 counter on each Plant creature you control.', 450, 'payoff', { otags: ['landfall'], kw: ['Landfall'], cmdr: [0.55, 0.35] }),
    r('Rampaging Baloths', '{4}{G}{G}', 'Creature — Beast', 'Trample\nLandfall — Whenever a land you control enters, you may create a 4/4 green Beast creature token.', 1100, 'payoff', { otags: ['landfall'], kw: ['Trample', 'Landfall'], cmdr: [0.5, 0.33] }),
    r('Scute Swarm', '{2}{G}', 'Creature — Insect', 'Landfall — Whenever a land you control enters, create a 1/1 green Insect creature token. If you control six or more lands, create a token that\'s a copy of Scute Swarm instead.', 1500, 'payoff', { otags: ['landfall'], kw: ['Landfall'], cmdr: [0.3, 0.2] }),
    r('Valakut Exploration', '{2}{R}', 'Enchantment', 'Landfall — Whenever a land you control enters, exile the top card of your library. You may play that card for as long as it remains exiled. At the beginning of your end step, if there are cards exiled with Valakut Exploration, put them into their owner\'s graveyard. Then Valakut Exploration deals damage to each opponent equal to the number of cards put into a graveyard this way.', 2200, 'payoff', { otags: ['landfall', 'impulse-draw'], kw: ['Landfall'], cmdr: [0.35, 0.28] }),
    r('Ancient Greenwarden', '{4}{G}{G}', 'Creature — Elemental', 'Reach\nYou may play lands from your graveyard.\nIf a land entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.', 1600, 'payoff', { otags: ['lands-matter'], cmdr: [0.42, 0.33] }),
    r('Azusa, Lost but Seeking', '{2}{G}', 'Legendary Creature — Human Monk', 'You may play two additional lands on each of your turns.', 2500, 'payoff', { otags: ['extra-land'], cmdr: [0.38, 0.25] }),
    r('Dryad of the Ilysian Grove', '{2}{G}', 'Enchantment Creature — Nymph Dryad', 'You may play an additional land on each of your turns.\nLands you control are every basic land type in addition to their other types.', 1300, 'payoff', { otags: ['extra-land'], cmdr: [0.45, 0.25] }),
    r('Exploration', '{G}', 'Enchantment', 'You may play an additional land on each of your turns.', 1400, 'payoff', { otags: ['extra-land'], cmdr: [0.4, 0.27] }),
    r('Moraug, Fury of Akoum', '{4}{R}{R}', 'Legendary Creature — Minotaur Warrior', 'Each creature you control gets +1/+0 for each time it has attacked this turn.\nLandfall — Whenever a land you control enters, if it\'s your main phase, there\'s an additional combat phase after this phase. At the beginning of that combat, untap all creatures you control.', 3500, 'payoff', { otags: ['landfall', 'extra-combat'], kw: ['Landfall'], cmdr: [0.3, 0.27] }),
    r('Mina and Denn, Wildborn', '{2}{R}{G}', 'Legendary Creature — Elf Ally', 'You may play an additional land on each of your turns.\n{R}{G}, Return a land you control to its owner\'s hand: Target creature gains trample until end of turn.', 4000, 'payoff', { otags: ['extra-land'], cmdr: [0.36, 0.32] }),
    r('Retreat to Kazandu', '{2}{G}', 'Enchantment', 'Landfall — Whenever a land you control enters, choose one —\n• Put a +1/+1 counter on target creature.\n• You gain 2 life.', 9000, 'mid', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Weather the Storm', '{1}{G}', 'Instant', 'Storm\nYou gain 3 life.', 14000, 'offtheme', {}),
    // Burnham-class: on theme, rarely played, weak
    r('Captain Michael Burnham', '{2}{R}', 'Legendary Creature — Human Officer', 'Trample\nLandfall — Whenever a land you control enters, Captain Burnham deals 1 damage to each opponent. If this is the second time this ability has resolved this turn, put a +1/+1 counter on Captain Burnham.', 20648, 'weak', { otags: ['landfall'], kw: ['Trample', 'Landfall'] }),
    r('Akoum Hellhound', '{R}', 'Creature — Elemental Dog', 'Landfall — Whenever a land you control enters, Akoum Hellhound gets +2/+2 until end of turn.', 15500, 'weak', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Grove Rumbler', '{2}{R}{G}', 'Creature — Elemental', 'Trample\nLandfall — Whenever a land you control enters, Grove Rumbler gets +2/+2 until end of turn.', 18000, 'weak', { otags: ['landfall'], kw: ['Trample', 'Landfall'] }),
    r('Snapping Gnarlid', '{1}{G}', 'Creature — Beast', 'Landfall — Whenever a land you control enters, Snapping Gnarlid gets +1/+1 until end of turn.', 22000, 'weak', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Territorial Baloth', '{4}{G}', 'Creature — Beast', 'Landfall — Whenever a land you control enters, Territorial Baloth gets +2/+2 until end of turn.', 21000, 'weak', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Valakut Invoker', '{2}{R}', 'Creature — Human Shaman', '{8}: Valakut Invoker deals 3 damage to any target.', 23000, 'weak', {}),
    // Touches lands only in passing
    r('Harrow', '{2}{G}', 'Instant', 'As an additional cost to cast this spell, sacrifice a land.\nSearch your library for up to two basic land cards, put them onto the battlefield, then shuffle.', 3500, 'touch', { otags: ['ramp', 'land-ramp'], cmdr: [0.33, 0.15] }),
    // Popular staples
    r('Sol Ring', '{1}', 'Artifact', '{T}: Add {C}{C}.', 1, 'staple', { otags: ['ramp', 'mana-rock'], cmdr: [0.86, -0.05], gc: false }),
    r('Arcane Signet', '{2}', 'Artifact', '{T}: Add one mana of any color in your commander\'s color identity.', 3, 'staple', { otags: ['ramp', 'mana-rock'], cmdr: [0.7, -0.05] }),
    r('Cultivate', '{2}{G}', 'Sorcery', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', 40, 'staple', { otags: ['ramp', 'land-ramp'], cmdr: [0.6, 0.02] }),
    r('Beast Within', '{2}{G}', 'Instant', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', 60, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.5, 0.0] }),
    r('Chaos Warp', '{2}{R}', 'Instant', 'The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it\'s a permanent card, they may put it onto the battlefield.', 50, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.45, 0.0] }),
    r('Heroic Intervention', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.', 25, 'staple', { otags: ['protects-permanent', 'hexproof-granter', 'indestructible-granter'], cmdr: [0.5, 0.0] }),
    r('Swiftfoot Boots', '{2}', 'Artifact — Equipment', 'Equipped creature has hexproof and haste.\nEquip {1}', 30, 'staple', { otags: ['hexproof-granter'], cmdr: [0.45, -0.02] }),
    // Generally good, but not this deck's theme
    r('Terror of the Peaks', '{3}{R}{R}', 'Creature — Dragon', 'Flying\nSpells your opponents cast that target Terror of the Peaks cost an additional 3 life to cast.\nWhenever another creature you control enters, Terror of the Peaks deals damage equal to that creature\'s power to any target.', 600, 'offtheme', { kw: ['Flying'], cmdr: [0.2, 0.05] }),
    r('Inferno Titan', '{4}{R}{R}', 'Creature — Giant', '{R}: Inferno Titan gets +1/+0 until end of turn.\nWhenever Inferno Titan enters or attacks, it deals 3 damage divided as you choose among one, two, or three targets.', 1700, 'offtheme', { cmdr: [0.12, 0.02] }),
    r('Old Gnawbone', '{5}{G}{G}', 'Legendary Creature — Dragon', 'Flying\nWhenever a creature you control deals combat damage to a player, create that many Treasure tokens.', 900, 'offtheme', { kw: ['Flying'], cmdr: [0.1, 0.0] }),
    r('Hellkite Charger', '{4}{R}{R}', 'Creature — Dragon', 'Flying, haste\nWhenever Hellkite Charger attacks, you may pay {5}{R}{R}. If you do, untap all attacking creatures and after this phase, there is an additional combat phase.', 1900, 'offtheme', { kw: ['Flying', 'Haste'] }),
    r('Etali, Primal Conqueror', '{5}{R}{R}', 'Legendary Creature — Elder Dinosaur', 'Trample\nWhen Etali, Primal Conqueror enters, each player exiles cards from the top of their library until they exile a nonland card. You may cast any number of spells from among the nonland cards exiled this way without paying their mana costs.', 1800, 'offtheme', { kw: ['Trample'] }),
  ],
};

/* ---------------- Enchantress: Sythis, Harvest's Hand ---------------- */
const ENCHANTRESS: Scenario = {
  key: 'enchantress', label: 'Enchantress (Sythis, Harvest\'s Hand)', goal: 'Enchantress', picks: ['Enchantress\'s Presence', 'Setessan Champion'],
  commander: r('Sythis, Harvest\'s Hand', '{G}{W}', 'Legendary Enchantment Creature — Nymph', 'Whenever you cast an enchantment spell, you gain 1 life and draw a card.', 1200, 'cmdr', { otags: ['enchantress'] }),
  rows: [
    r('Enchantress\'s Presence', '{2}{G}', 'Enchantment', 'Whenever you cast an enchantment spell, draw a card.', 900, 'payoff', { otags: ['enchantress', 'draw'], cmdr: [0.7, 0.4] }),
    r('Argothian Enchantress', '{1}{G}', 'Enchantment Creature — Human Druid', 'Shroud\nWhenever you cast an enchantment spell, draw a card.', 1300, 'payoff', { otags: ['enchantress', 'draw'], kw: ['Shroud'], cmdr: [0.68, 0.4] }),
    r('Setessan Champion', '{2}{G}', 'Enchantment Creature — Human Warrior', 'Constellation — Whenever an enchantment you control enters, put a +1/+1 counter on Setessan Champion and draw a card.', 1100, 'payoff', { otags: ['enchantress', 'draw'], kw: ['Constellation'], cmdr: [0.66, 0.38] }),
    r('Eidolon of Blossoms', '{2}{G}{G}', 'Enchantment Creature — Spirit', 'Constellation — Whenever Eidolon of Blossoms or another enchantment you control enters, draw a card.', 1500, 'payoff', { otags: ['enchantress', 'draw'], kw: ['Constellation'], cmdr: [0.6, 0.35] }),
    r('Destiny Spinner', '{1}{G}', 'Enchantment Creature — Human', 'Creature and enchantment spells you control can\'t be countered.\n{3}{G}: Target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It\'s still a land.', 1000, 'payoff', { otags: ['synergy-enchantment'], cmdr: [0.55, 0.3] }),
    r('Sterling Grove', '{G}{W}', 'Enchantment', 'Other enchantments you control have shroud.\n{1}, Sacrifice Sterling Grove: Search your library for an enchantment card, reveal it, then shuffle and put that card on top.', 1800, 'payoff', { otags: ['synergy-enchantment', 'tutor'], cmdr: [0.45, 0.35] }),
    r('Sanctum Weaver', '{1}{G}', 'Enchantment Creature — Dryad', '{T}: Add X mana of any one color, where X is the number of enchantments you control.', 3000, 'payoff', { otags: ['synergy-enchantment', 'ramp'], cmdr: [0.5, 0.4] }),
    r('Mesa Enchantress', '{1}{W}{W}', 'Creature — Human Druid', 'Whenever you cast an enchantment spell, you may draw a card.', 2500, 'payoff', { otags: ['enchantress', 'draw'], cmdr: [0.48, 0.32] }),
    r('Satyr Enchanter', '{1}{G}{W}', 'Creature — Satyr Druid', 'Whenever you cast an enchantment spell, draw a card.', 2800, 'payoff', { otags: ['enchantress', 'draw'], cmdr: [0.5, 0.36] }),
    r('Sigil of the Empty Throne', '{3}{W}{W}', 'Enchantment', 'Whenever you cast an enchantment spell, create a 4/4 white Angel creature token with flying.', 2200, 'payoff', { otags: ['enchantress'], cmdr: [0.4, 0.3] }),
    r('Ghostly Prison', '{2}{W}', 'Enchantment', 'Creatures can\'t attack you unless their controller pays {2} for each creature they control that\'s attacking you.', 250, 'mid', { otags: ['pillowfort'], cmdr: [0.6, 0.2] }),
    r('Verduran Enchantress', '{G}{G}', 'Creature — Human Druid', 'Whenever you cast an enchantment spell, you may draw a card.', 4200, 'mid', { otags: ['enchantress', 'draw'], cmdr: [0.35, 0.25] }),
    // Weak on theme
    r('Nylea\'s Colossus', '{6}{G}', 'Enchantment Creature — Giant', 'Constellation — Whenever Nylea\'s Colossus or another enchantment you control enters, double target creature\'s power and toughness until end of turn.', 16000, 'weak', { otags: ['enchantress'], kw: ['Constellation'] }),
    r('Harvestguard Alseids', '{2}{W}', 'Enchantment Creature — Nymph', 'Constellation — Whenever Harvestguard Alseids or another enchantment you control enters, prevent all damage that would be dealt to target creature this turn.', 19000, 'weak', { otags: ['enchantress'], kw: ['Constellation'] }),
    r('Strength from the Fallen', '{1}{G}', 'Enchantment', 'Constellation — Whenever Strength from the Fallen or another enchantment you control enters, target creature gets +X/+X until end of turn, where X is the number of creature cards in your graveyard.', 15000, 'weak', { otags: ['enchantress'], kw: ['Constellation'] }),
    r('Spirit of the Hearth\'s Ally', '{4}{W}', 'Enchantment Creature — Spirit', 'Flying\nWhenever you cast an enchantment spell, Spirit of the Hearth\'s Ally gets +1/+1 until end of turn.', 24000, 'weak', { kw: ['Flying'] }),
    // Staples
    r('Swords to Plowshares', '{W}', 'Instant', 'Exile target creature. Its controller gains life equal to its power.', 5, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.6, -0.02] }),
    r('Sol Ring', '{1}', 'Artifact', '{T}: Add {C}{C}.', 1, 'staple', { otags: ['ramp', 'mana-rock'], cmdr: [0.8, -0.1] }),
    r('Heroic Intervention', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.', 25, 'staple', { otags: ['protects-permanent', 'hexproof-granter', 'indestructible-granter'], cmdr: [0.4, 0.0] }),
    r('Cultivate', '{2}{G}', 'Sorcery', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', 40, 'staple', { otags: ['ramp', 'land-ramp'], cmdr: [0.35, -0.05] }),
    // Good, off theme
    r('Elesh Norn, Grand Cenobite', '{5}{W}{W}', 'Legendary Creature — Phyrexian Praetor', 'Vigilance\nOther creatures you control get +2/+2.\nCreatures your opponents control get -2/-2.', 600, 'offtheme', { kw: ['Vigilance'], otags: ['anthem'] }),
    r('Avenger of Zendikar', '{5}{G}{G}', 'Creature — Elemental', 'When Avenger of Zendikar enters, create a 0/1 green Plant creature token for each land you control.\nLandfall — Whenever a land you control enters, you may put a +1/+1 counter on each Plant creature you control.', 450, 'offtheme', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Craterhoof Behemoth', '{5}{G}{G}{G}', 'Creature — Beast', 'Haste\nWhen Craterhoof Behemoth enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.', 300, 'offtheme', { kw: ['Haste'], otags: ['anthem'] }),
    r('Archon of Emeria', '{2}{W}', 'Creature — Archon', 'Flying\nEach player can\'t cast more than one spell each turn.\nNonbasic lands your opponents control enter tapped.', 1600, 'offtheme', { kw: ['Flying'] }),
  ],
};

/* ---------------- Elves: Lathril, Blade of the Elves ---------------- */
const ELVES: Scenario = {
  key: 'elves', label: 'Elves (Lathril, Blade of the Elves)', goal: 'Elves', picks: ['Elvish Archdruid', 'Priest of Titania'],
  commander: r('Lathril, Blade of the Elves', '{2}{B}{G}', 'Legendary Creature — Elf Noble', 'Menace\nWhenever Lathril, Blade of the Elves deals combat damage to a player, create that many 1/1 green Elf Warrior creature tokens.\n{T}, Tap ten untapped Elves you control: Each opponent loses 10 life and you gain 10 life.', 1500, 'cmdr', { kw: ['Menace'] }),
  rows: [
    r('Elvish Archdruid', '{1}{G}{G}', 'Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.', 400, 'payoff', { otags: ['ramp', 'mana-dork', 'lord'], cmdr: [0.75, 0.4] }),
    r('Priest of Titania', '{1}{G}', 'Creature — Elf Druid', '{T}: Add {G} for each Elf on the battlefield.', 350, 'payoff', { otags: ['ramp', 'mana-dork'], cmdr: [0.78, 0.4] }),
    r('Imperious Perfect', '{2}{G}', 'Creature — Elf Warrior', 'Other Elf creatures you control get +1/+1.\n{G}, {T}: Create a 1/1 green Elf Warrior creature token.', 1800, 'payoff', { otags: ['lord'], cmdr: [0.6, 0.45] }),
    r('Elvish Warmaster', '{1}{G}', 'Creature — Elf Warrior', 'Whenever one or more other Elves you control enter, create a 1/1 green Elf Warrior creature token. This ability triggers only once each turn.\n{5}{G}{G}: Elves you control get +2/+2 and gain deathtouch until end of turn.', 1500, 'payoff', { cmdr: [0.62, 0.45] }),
    r('Dwynen\'s Elite', '{1}{G}', 'Creature — Elf Warrior', 'When Dwynen\'s Elite enters, if you control another Elf, create a 1/1 green Elf Warrior creature token.', 2500, 'payoff', { cmdr: [0.55, 0.4] }),
    r('Elvish Clancaller', '{G}{G}', 'Creature — Elf Druid', 'Other Elves you control get +1/+1.\n{4}{G}{G}, {T}: Search your library for a card named Elvish Clancaller, put it onto the battlefield, then shuffle.', 3000, 'payoff', { otags: ['lord'], cmdr: [0.45, 0.38] }),
    r('Elderfang Ritualist', '{2}{B}', 'Creature — Elf Cleric', 'When Elderfang Ritualist dies, return another target Elf card from your graveyard to your hand.', 3500, 'payoff', { cmdr: [0.45, 0.4] }),
    r('Leaf-Crowned Visionary', '{G}{G}', 'Creature — Elf Druid', 'Other Elves you control get +1/+1.\nWhenever you cast an Elf spell, you may pay {G}. If you do, draw a card.', 2500, 'payoff', { otags: ['lord', 'draw'], cmdr: [0.5, 0.4] }),
    r('Shaman of the Pack', '{1}{B}{G}', 'Creature — Elf Shaman', 'When Shaman of the Pack enters, target opponent loses life equal to the number of Elves you control.', 3000, 'payoff', { cmdr: [0.5, 0.45] }),
    r('Llanowar Elves', '{G}', 'Creature — Elf Druid', '{T}: Add {G}.', 100, 'mid', { otags: ['ramp', 'mana-dork'], cmdr: [0.7, 0.25] }),
    r('Elvish Mystic', '{G}', 'Creature — Elf Druid', '{T}: Add {G}.', 150, 'mid', { otags: ['ramp', 'mana-dork'], cmdr: [0.7, 0.25] }),
    r('Wood Elves', '{2}{G}', 'Creature — Elf Scout', 'When Wood Elves enters, search your library for a Forest card, put that card onto the battlefield, then shuffle.', 600, 'mid', { otags: ['ramp', 'land-ramp'], cmdr: [0.55, 0.2] }),
    // Weak elves: is an Elf, doesn't care
    r('Elvish Warrior', '{G}{G}', 'Creature — Elf Warrior', '', 22000, 'weak', {}),
    r('Elvish Ranger', '{2}{G}', 'Creature — Elf', '', 25000, 'weak', {}),
    r('Elvish Hunter', '{1}{G}', 'Creature — Elf Archer', '{1}{G}, {T}: Target creature doesn\'t untap during its controller\'s next untap step.', 24000, 'weak', {}),
    r('Elvish Bard', '{3}{G}{G}', 'Creature — Elf Shaman', 'All creatures able to block Elvish Bard do so.', 23000, 'weak', {}),
    r('Elvish Berserker', '{G}', 'Creature — Elf Berserker', 'Whenever Elvish Berserker becomes blocked, it gets +1/+1 until end of turn for each creature blocking it.', 24500, 'weak', {}),
    // Staples
    r('Sol Ring', '{1}', 'Artifact', '{T}: Add {C}{C}.', 1, 'staple', { otags: ['ramp', 'mana-rock'], cmdr: [0.8, -0.1] }),
    r('Beast Within', '{2}{G}', 'Instant', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', 60, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.4, 0.0] }),
    r('Cultivate', '{2}{G}', 'Sorcery', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', 40, 'staple', { otags: ['ramp', 'land-ramp'], cmdr: [0.3, -0.1] }),
    r('Heroic Intervention', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.', 25, 'staple', { otags: ['protects-permanent', 'hexproof-granter', 'indestructible-granter'], cmdr: [0.45, 0.0] }),
    // Good, off theme
    r('Grave Titan', '{4}{B}{B}', 'Creature — Giant', 'Deathtouch\nWhenever Grave Titan enters or attacks, create two 2/2 black Zombie creature tokens.', 800, 'offtheme', { kw: ['Deathtouch'] }),
    r('Massacre Wurm', '{3}{B}{B}{B}', 'Creature — Phyrexian Wurm', 'When Massacre Wurm enters, creatures your opponents control get -2/-2 until end of turn.\nWhenever a creature an opponent controls dies, that player loses 2 life.', 1100, 'offtheme', {}),
    r('Avenger of Zendikar', '{5}{G}{G}', 'Creature — Elemental', 'When Avenger of Zendikar enters, create a 0/1 green Plant creature token for each land you control.\nLandfall — Whenever a land you control enters, you may put a +1/+1 counter on each Plant creature you control.', 450, 'offtheme', { otags: ['landfall'], kw: ['Landfall'] }),
    r('Tergrid, God of Fright', '{3}{B}{B}', 'Legendary Creature — God', 'Menace\nWhenever an opponent sacrifices a nontoken permanent or discards a permanent card, you may put that card onto the battlefield under your control from their graveyard.', 1400, 'offtheme', { kw: ['Menace'], gc: true }),
  ],
};

/* ---------------- Tokens: Rhys the Redeemed ---------------- */
const TOKENS: Scenario = {
  key: 'tokens', label: 'Tokens (Rhys the Redeemed)', goal: 'Go wide with tokens', picks: ['Anointed Procession', 'Divine Visitation'],
  commander: r('Rhys the Redeemed', '{G/W}', 'Legendary Creature — Elf Warrior', '{2}{G/W}, {T}: Create a 1/1 green and white Elf Warrior creature token.\n{4}{G/W}{G/W}, {T}: For each creature token you control, create a token that\'s a copy of that creature.', 2000, 'cmdr', { otags: ['synergy-token'] }),
  rows: [
    r('Anointed Procession', '{3}{W}', 'Enchantment', 'If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.', 300, 'payoff', { otags: ['token-doubler'], cmdr: [0.75, 0.4] }),
    r('Parallel Lives', '{3}{G}', 'Enchantment', 'If an effect would create one or more creature tokens under your control, it creates twice that many of those tokens instead.', 250, 'payoff', { otags: ['token-doubler'], cmdr: [0.75, 0.4] }),
    r('Doubling Season', '{4}{G}', 'Enchantment', 'If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.\nIf an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead.', 200, 'payoff', { otags: ['token-doubler', 'counter-doubler'], cmdr: [0.7, 0.35] }),
    r('Divine Visitation', '{3}{W}{W}', 'Enchantment', 'If one or more creature tokens would be created under your control, that many 4/4 white Angel creature tokens with flying are created instead.', 1100, 'payoff', { otags: ['synergy-token'], cmdr: [0.55, 0.4] }),
    r('Cathars\' Crusade', '{3}{W}{W}', 'Enchantment', 'Whenever a creature you control enters, put a +1/+1 counter on each creature you control.', 900, 'mid', { otags: ['counters-matter'], cmdr: [0.5, 0.3] }),
    r('Intangible Virtue', '{1}{W}', 'Enchantment', 'Creature tokens you control get +1/+1 and have vigilance.', 2000, 'payoff', { otags: ['synergy-token', 'anthem'], cmdr: [0.5, 0.4] }),
    r('Second Harvest', '{2}{G}{G}', 'Instant', 'For each token you control, create a token that\'s a copy of that permanent.', 1800, 'payoff', { otags: ['synergy-token'], cmdr: [0.55, 0.45] }),
    r('Mondrak, Glory Dominus', '{2}{W}{W}', 'Legendary Creature — Phyrexian Horror', 'Flying\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.\n{1}{W/P}{W/P}, Sacrifice two other artifacts and/or creatures: Put an indestructible counter on Mondrak.', 1500, 'payoff', { otags: ['token-doubler'], kw: ['Flying'], cmdr: [0.55, 0.38] }),
    r('Adrix and Nev, Twincasters', '{2}{G}{U}', 'Legendary Creature — Merfolk Wizard', 'Ward {2}\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.', 2500, 'offtheme', { otags: ['token-doubler'] }), // blue: filtered by colors, never shown
    r('Growing Ranks', '{2}{G/W}{G/W}', 'Enchantment', 'At the beginning of your upkeep, populate.', 4000, 'payoff', { otags: ['synergy-token'], kw: ['Populate'], cmdr: [0.4, 0.38] }),
    r('Sprout Swarm', '{1}{G}', 'Instant', 'Convoke\nBuyback {3}\nCreate a 1/1 green Saproling creature token.', 7000, 'mid', { kw: ['Convoke', 'Buyback'], cmdr: [0.2, 0.15] }),
    r('Raise the Alarm', '{1}{W}', 'Instant', 'Create two 1/1 white Soldier creature tokens.', 9000, 'mid', {}),
    // Weak token makers
    r('Captain\'s Call', '{3}{W}', 'Sorcery', 'Create three 1/1 white Soldier creature tokens.', 21000, 'weak', {}),
    r('Eyes in the Skies', '{3}{W}', 'Instant', 'Create a 1/1 white Bird creature token with flying, then populate.', 23000, 'weak', { kw: ['Populate'] }),
    r('Gather the Townsfolk', '{1}{W}', 'Sorcery', 'Create two 1/1 white Human creature tokens.\nFateful hour — If you have 5 or less life, create five of those tokens instead.', 14000, 'weak', {}),
    r('Druid\'s Call', '{1}{G}', 'Enchantment — Aura', 'Enchant creature\nWhenever enchanted creature is dealt damage, its controller creates that many 1/1 green Squirrel creature tokens.', 25000, 'weak', {}),
    // Staples
    r('Sol Ring', '{1}', 'Artifact', '{T}: Add {C}{C}.', 1, 'staple', { otags: ['ramp', 'mana-rock'], cmdr: [0.8, -0.1] }),
    r('Swords to Plowshares', '{W}', 'Instant', 'Exile target creature. Its controller gains life equal to its power.', 5, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.55, -0.02] }),
    r('Beast Within', '{2}{G}', 'Instant', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', 60, 'staple', { otags: ['removal', 'spot-removal'], cmdr: [0.4, 0.0] }),
    r('Heroic Intervention', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.', 25, 'staple', { otags: ['protects-permanent', 'hexproof-granter', 'indestructible-granter'], cmdr: [0.5, 0.0] }),
    // Good, off theme
    r('Elesh Norn, Grand Cenobite', '{5}{W}{W}', 'Legendary Creature — Phyrexian Praetor', 'Vigilance\nOther creatures you control get +2/+2.\nCreatures your opponents control get -2/-2.', 600, 'offtheme', { kw: ['Vigilance'], otags: ['anthem'] }),
    r('Archon of Emeria', '{2}{W}', 'Creature — Archon', 'Flying\nEach player can\'t cast more than one spell each turn.\nNonbasic lands your opponents control enter tapped.', 1600, 'offtheme', { kw: ['Flying'] }),
    r('Loran of the Third Path', '{2}{W}', 'Legendary Creature — Human Artificer', 'Vigilance\nWhen Loran of the Third Path enters, destroy up to one target artifact or enchantment.\n{T}: You and target opponent each draw a card.', 1300, 'offtheme', { kw: ['Vigilance'], otags: ['removal'] }),
    r('Toski, Bearer of Secrets', '{3}{G}', 'Legendary Creature — Squirrel', 'This spell can\'t be countered.\nIndestructible\nToski, Bearer of Secrets attacks each combat if able.\nWhenever a creature you control deals combat damage to a player, draw a card.', 1700, 'offtheme', { kw: ['Indestructible'], otags: ['draw'] }),
  ],
};

export const SCENARIOS: Scenario[] = [LANDFALL, ENCHANTRESS, ELVES, TOKENS];

/** Filler so peer comparisons and the pool look like a real one (generic playables of middling popularity). */
function filler(identity: Color[]): Row[] {
  const out: Row[] = [];
  const c = identity[0] || 'G';
  for (let i = 0; i < 40; i++) {
    out.push(r(`Filler ${identity.join('')} ${i}`, `{${1 + (i % 5)}}{${c}}`, i % 2 ? 'Creature — Beast' : 'Sorcery',
      i % 2 ? 'Trample' : 'Target creature gets +2/+2 until end of turn.', 2500 + i * 400, 'offtheme', i % 3 ? {} : { cmdr: [0.05, 0.0] }));
  }
  return out;
}

export interface Loaded { sc: Scenario; cards: Card[]; pool: Map<string, Candidate>; kinds: Map<string, Kind>; identity: Color[] }

export function load(sc: Scenario): Loaded {
  const identity = colorsOf(sc.commander.cost);
  const rows = [...sc.rows, ...filler(identity)];
  const mk = (row: Row) => card(row.name, {
    manaCost: row.cost, mv: mvOf(row.cost), typeLine: row.type, oracle: row.text, edhrecRank: row.rank, colors: colorsOf(row.cost),
    identity: colorsOf(row.cost), keywords: row.kw || (/^Landfall/m.test(row.text) ? ['Landfall'] : []), gameChanger: !!row.gc,
  });
  const cmd = { ...mk(sc.commander), typeLine: sc.commander.type };
  const cards = rows.map(mk);
  seedCards([cmd, ...cards]);
  for (const row of [sc.commander, ...rows]) if (row.otags?.length) addCardOtags(row.name, row.otags);
  bumpOtagVersion();
  const pool = new Map<string, Candidate>();
  for (const row of rows) {
    const s: Record<string, number> = {};
    if (row.cmdr) { s['edhrec.inclusion'] = row.cmdr[0]; s['edhrec.synergy'] = row.cmdr[1]; }
    else if (row.rank && row.rank < 3000) s['scryfall.popularity'] = Math.max(0, 1 - Math.log10(row.rank) / 4.5);
    if (row.theme) s['edhrec.theme'] = row.theme;
    pool.set(row.name, { name: row.name, signals: s, reasons: [] });
  }
  return { sc, cards: cards.map((c) => cached(c.name)!), pool, kinds: new Map(rows.map((x) => [x.name, x.kind])), identity };
}

export const evalSettings: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };

/** The deck as it stands in the scenario: goal set, vision picked, a few cards accepted (steering from them). */
export function scenarioDeck(L: Loaded, spice = 2, extra: Partial<Deck> = {}): Deck {
  const gf = goalFeatures(L.sc.goal, L.cards);
  return mkDeck({
    id: 'eval-' + L.sc.key, commanders: [L.sc.commander.name], spice,
    vision: { picks: [], features: L.sc.vision ?? gf, goal: L.sc.goal, goalFeatures: gf },
    cards: L.sc.picks.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })),
    history: L.sc.picks.map((name) => ({ kind: 'swipe' as const, name, dir: 'right' as const, features: [] })),
    swipeCount: L.sc.picks.length,
    ...extra,
  });
}

/** Rank the scenario's pool like the main swipe feed does. */
export function rankScenario(L: Loaded, d: Deck): Scored[] {
  const stats = deckStats(d);
  const ctx = { deck: d, stats, baseline, settings: evalSettings, phase: staplePhase(d, L.pool), deckFeatures: deckFeatureCounts(d, cached), recent: [] };
  const capped = feedStaplesCapped(ctx, L.pool);
  return rank(L.cards, L.pool, { ...ctx, stapleCapped: capped }, L.identity);
}

/** Runs `fn` with tuning.quality.on set, then restores it. */
export function withQuality<T>(on: boolean, fn: () => T): T {
  const was = tuning.quality.on;
  tuning.quality.on = on;
  try { return fn(); } finally { tuning.quality.on = was; }
}
