import type { GoalCase } from './goalset';

/**
 * HELD-OUT win plans: written once (2026-11-26) before widening the phrase lists, and
 * only ever scored, never tuned against. Don't add phrases to tuning.goal to fix a miss
 * here; add the wording to goalset.ts (the tuning set) instead and re-score this.
 * Includes typos, slang and negations on purpose.
 */
const TOK = ['otag:synergy-token', 'theme:tokens'];
const SAC = ['otag:sacrifice-outlet', 'otag:death-trigger', 'theme:sacrifice'];
const DRAIN = ['otag:life-drain', 'theme:burn', 'otag:punisher'];
const PUMP = ['otag:anthem', 'theme:overrun'];
const ATK = ['theme:attack', 'theme:overrun', 'otag:anthem', 'otag:extra-combat', 'otag:attack-trigger'];
const GY = ['otag:self-mill', 'theme:graveyard', 'otag:reanimate', 'otag:recursion'];
const RAMP = ['otag:land-ramp', 'otag:mana-rock', 'otag:mana-dork', 'role:ramp'];
const BIG = ['theme:big', 'theme:cheat'];

export const GOAL_HELDOUT: GoalCase[] = [
  { text: 'spam goblin tokens and overrun the table', steps: [TOK, PUMP] },
  { text: 'I wanna sacrafice my dudes for value and drain people out', steps: [SAC, DRAIN] },
  { text: 'Cheat huge monsters into play for cheap', steps: [['theme:cheat', 'theme:big']] },
  { text: 'loot and discard big creatures then reanimate them', steps: [['otag:loot', 'otag:discard', 'otag:self-mill', 'theme:discard'], ['otag:reanimate']] },
  { text: 'Borrow their best creature each turn, attack them with it, then sac it', steps: [['otag:threaten', 'otag:theft'], SAC] },
  { text: 'Give away bad creatures and enchantments to my opponents', steps: [['otag:donate', 'theme:gifts']] },
  { text: 'chain a bunch of cantrips and rituals into a big storm turn', steps: [['otag:cantrip', 'otag:ritual', 'otag:cast-trigger', 'theme:spells'], ['theme:spells', 'theme:copy', 'otag:copy-spell', 'otag:cast-trigger']] },
  { text: 'Bounce and replay my enters-the-battlefield guys for value', steps: [['otag:blink', 'otag:flicker-creature', 'otag:bounce', 'theme:blink', 'theme:etb']] },
  { text: 'Mill each opponent until their library is empty', steps: [['otag:mill', 'theme:mill']] },
  { text: 'Put counters on everything and proliferate them every turn', steps: [['otag:counters-matter', 'theme:counters']] },
  { text: 'Lifegain deck that turns my life gain into damage to opponents', steps: [['otag:synergy-lifegain', 'otag:lifegain-matters', 'theme:lifegain'], DRAIN] },
  { text: 'Lands deck: fetch, crack, landfall triggers, and big elemental tokens', steps: [['otag:landfall', 'otag:lands-matter', 'otag:extra-land', 'theme:landfall'], TOK] },
  { text: 'Voltron my commander with auras and swing for 21', steps: [['theme:voltron', 'theme:auras', 'otag:synergy-equipment']] },
  { text: 'Make clues and treasures, sac them for cards and mana', steps: [['theme:artifact-tokens'], ['otag:sacrifice-outlet', 'theme:sacrifice']] },
  { text: 'Make everyone discard their hands and draw seven', steps: [['otag:wheel', 'theme:discard', 'otag:discard']] },
  { text: 'enchantress deck that draws a card off every enchantment', steps: [['otag:enchantress', 'otag:synergy-enchantment', 'theme:enchantments']] },
  { text: 'Take a lot of extra turns', steps: [['otag:extra-turn']] },
  { text: 'Force my opponents to attack each other while I sit behind propaganda effects', steps: [['kw:goad', 'theme:politics', 'otag:goad', 'otag:forced-attack'], ['otag:pillowfort', 'otag:tax']] },
  { text: 'clone the best creature on the board over and over', steps: [['otag:clone', 'otag:copy']] },
  { text: 'Superfriends: play lots of walkers and keep them alive', steps: [['theme:superfriends']] },
  { text: 'artifact deck that makes servos and thopters and pings with them', steps: [['otag:synergy-artifact', 'theme:artifacts', 'theme:artifact-tokens', 'otag:synergy-token', 'theme:tokens'], ['otag:pinger', 'theme:burn', 'otag:life-drain']] },
  { text: 'Prison deck, stop them from doing anything with tax and lock pieces', steps: [['otag:tax', 'theme:stax']] },
  { text: 'Help the whole table ramp and draw so they like me', steps: [['otag:group-hug', 'theme:politics']] },
  { text: 'Elfball: lots of mana elves, then a huge finisher', steps: [RAMP.concat(['otag:mana-dork']), BIG.concat(['theme:overrun', 'otag:anthem'])] },
  { text: 'zombies tribal that grows from the graveyard', steps: [GY] },
  { text: 'dragons that burn everyone when they hit', steps: [['theme:dragons', 'theme:flying'], ['theme:burn', 'otag:pinger', 'otag:life-drain']] },
  { text: 'Fly over with lots of evasive flyers', steps: [['theme:flying', 'otag:gives-evasion', 'otag:evasion']] },
  { text: 'flip a lot of coins and get lucky', steps: [['otag:coin-flip']] },
  { text: 'Untap my creatures and lands for huge mana', steps: [['otag:untapper'], RAMP.concat(BIG)] },
  { text: 'Spellslinger that copys every instant I cast', steps: [['otag:cast-trigger', 'theme:spells'], ['otag:copy-spell', 'otag:copy', 'theme:copy']] },
  { text: 'Build a huge board of vehicles and equipment and alpha strike', steps: [['theme:vehicles', 'otag:synergy-equipment', 'theme:equipment'], ATK] },
  { text: 'Exile their graveyards and win with big flying creatures', steps: [['otag:graveyard-hate'], ['theme:flying', 'theme:big']], not: ['otag:reanimate', 'otag:self-mill'] },
  { text: 'tokens but no aristocrats, just go wide and pump', steps: [TOK, PUMP], not: ['otag:sacrifice-outlet', 'otag:death-trigger'] },
  { text: "Don't want counterspells, just big stompy creatures", steps: [BIG.concat(['theme:attack'])], not: ['otag:counterspell', 'role:counter'] },
  { text: 'Graveyard deck, but avoid reanimation, more like cast from the yard', steps: [['otag:self-mill', 'theme:graveyard', 'otag:recursion']], not: ['otag:reanimate'] },
  { text: 'Stop opponents from casting spells and grind them out', steps: [['otag:counterspell', 'otag:tax', 'theme:stax', 'role:counter']], not: ['otag:cast-trigger', 'theme:spells'] },
  { text: 'no infinite combos, win by combat damage with a wide board', steps: [ATK.concat(TOK)] },
  { text: 'Hate on tokens decks and wipe the board a lot', steps: [['role:wipe', 'otag:board-wipe']], not: ['otag:synergy-token', 'theme:tokens'] },
  { text: 'Removal heavy control that kills everything and wins late', steps: [['role:removal', 'otag:spot-removal', 'role:wipe', 'otag:board-wipe']] },
  { text: 'Eldrazi ramp: ramp into colourless titans', steps: [RAMP, BIG] },
];
