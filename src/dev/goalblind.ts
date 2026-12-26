import type { GoalCase } from './goalset';

/**
 * BLIND held-out win plans, written 2026-11-26 before widening the phrase lists.
 * Only the totals are printed by tests; misses aren't, so nobody tunes against them.
 * Never add phrases to tuning.goal because of this file.
 */
const TOK = ['otag:synergy-token', 'theme:tokens'];
const SAC = ['otag:sacrifice-outlet', 'otag:death-trigger', 'theme:sacrifice'];
const DRAIN = ['otag:life-drain', 'theme:burn', 'otag:punisher', 'otag:pinger'];
const PUMP = ['otag:anthem'];
const ATK = ['theme:attack', 'otag:anthem', 'otag:extra-combat', 'otag:attack-trigger', 'theme:voltron'];

const RAMP = ['otag:land-ramp', 'otag:mana-rock', 'otag:mana-dork', 'role:ramp', 'otag:ritual', 'otag:cost-reducer'];
const BIG = ['theme:big', 'body:big', 'theme:cheat'];
const DRAW = ['role:draw', 'otag:card-advantage', 'otag:impulse-draw', 'otag:cantrip', 'otag:loot', 'otag:wheel'];

export const GOAL_BLIND: GoalCase[] = [
  { text: 'flood the field with little 1/1 spirits and make them all huge for one turn', steps: [TOK, PUMP] },
  { text: 'kill my own guys on purpose and make the table bleed every time', steps: [SAC, DRAIN] },
  { text: 'chuck my whole hand into the bin then bring back the fatties', steps: [['otag:discard', 'theme:discard', 'otag:self-mill', 'theme:graveyard'], ['otag:reanimate', 'otag:recursion']] },
  { text: 'nick whatever my opponents are proudest of', steps: [['otag:theft', 'otag:threaten', 'theme:theft']] },
  { text: 'dump liabilities on the other players like a grinch in reverse', steps: [['otag:donate', 'theme:gifts']] },
  { text: 'every instant or sorcery should do something extra, prowess style', steps: [['otag:cast-trigger', 'theme:spells']] },
  { text: 're-use my creatures enter abilities by exiling and returning them', steps: [['otag:blink', 'otag:flicker-creature', 'theme:blink', 'theme:etb']] },
  { text: 'empty everybodys library and let them deck out', steps: [['otag:mill', 'theme:mill']] },
  { text: 'grow my creatures with +1/+1 counters till theyre massive', steps: [['otag:counters-matter', 'theme:counters']] },
  { text: 'soul sisters style: gain small bits of life constantly and win off it', steps: [['otag:synergy-lifegain', 'otag:lifegain-matters', 'theme:lifegain']] },
  { text: 'play two or three lands a turn and get rewarded for it', steps: [['otag:extra-land', 'otag:lands-matter', 'otag:landfall', 'theme:landfall']] },
  { text: 'one giant creature wearing every sword and kill with commander dmg', steps: [['theme:voltron', 'otag:synergy-equipment', 'theme:equipment']] },
  { text: 'crank out treasure every turn and spend it on giant x spells', steps: [['theme:artifact-tokens'], ['theme:big', 'body:big']] },
  { text: 'refill everyones hand all the time and punish card draw', steps: [['otag:wheel', 'otag:group-hug'], DRAIN] },
  { text: 'constellation: triggers whenever enchantments enter', steps: [['otag:enchantress', 'otag:synergy-enchantment', 'theme:enchantments']] },
  { text: 'take additional combat phases and win in one big turn', steps: [['otag:extra-combat']] },
  { text: 'make creatures attack anyone but me', steps: [['kw:goad', 'otag:goad', 'otag:forced-attack', 'theme:politics', 'otag:pillowfort']] },
  { text: 'copy creatures with clones and copy effects', steps: [['otag:clone', 'otag:copy']] },
  { text: 'stack up planeswalker loyalty and ult them', steps: [['theme:superfriends']] },
  { text: 'pilot vehicals and run people over', steps: [['theme:vehicles'], ATK] },
  { text: 'make the game miserable with rule of law and taxing effects', steps: [['otag:tax', 'theme:stax']] },
  { text: 'symmetrical gifts for all, everybody gets cards and mana', steps: [['otag:group-hug', 'otag:symmetrical', 'theme:politics']] },
  { text: 'tribal vampires that drain on attack', steps: [DRAIN] },
  { text: 'flicker my lands... no wait, bounce my lands for extra landfall', steps: [['otag:landfall', 'otag:lands-matter', 'theme:landfall']] },
  { text: 'make big piles of food and gain life off of it', steps: [['theme:artifact-tokens'], ['otag:synergy-lifegain', 'otag:lifegain-matters', 'theme:lifegain']] },
  { text: 'draw a ridiculous amount of cards then win with a big spell', steps: [DRAW, BIG.concat(['theme:spells'])] },
  { text: 'ramp ramp ramp then drop a 15 drop', steps: [RAMP, BIG] },
  { text: 'fill the yard fast and play stuff from it', steps: [['otag:self-mill', 'theme:graveyard'], ['otag:recursion', 'otag:reanimate', 'theme:graveyard']] },
  { text: 'ping everybody with little damage triggers', steps: [['otag:pinger', 'theme:burn']] },
  { text: 'trade my creatures in for value when they die', steps: [['otag:death-trigger', 'otag:sacrifice-outlet', 'theme:sacrifice']] },
  { text: 'swords to plowshares everything, control the game, win with one bomb', steps: [['role:removal', 'otag:spot-removal', 'role:wipe', 'otag:board-wipe']] },
  { text: 'turn my artifacts into creatures and attack', steps: [['theme:animate'], ATK] },
  { text: 'spell copy deck, fork and twincast everything', steps: [['otag:copy-spell', 'otag:copy', 'theme:copy']] },
  { text: 'big hasty dragons', steps: [['theme:dragons', 'theme:flying', 'theme:big', 'body:big']] },
  // negations
  { text: 'Go wide but I hate sac outlets', steps: [TOK], not: ['otag:sacrifice-outlet'] },
  { text: 'no land destruction, no stax, just friendly ramp into big stuff', steps: [RAMP, BIG], not: ['otag:tax', 'theme:stax'] },
  { text: 'shut down graveyard strategies and win with flyers', steps: [['otag:graveyard-hate'], ['theme:flying']], not: ['otag:reanimate', 'otag:self-mill'] },
  { text: 'reanimator without discard outlets, more self mill', steps: [['otag:reanimate'], ['otag:self-mill']], not: ['otag:discard'] },
  { text: "spells deck that doesn't rely on counterspells", steps: [['otag:cast-trigger', 'theme:spells']], not: ['otag:counterspell'] },
  { text: 'tokens without any lifegain stuff', steps: [TOK], not: ['otag:synergy-lifegain', 'otag:lifegain-matters', 'theme:lifegain'] },
];
