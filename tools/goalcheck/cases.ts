import type { Card } from '../../src/data/types';

/**
 * Goals as players say them, each with what a card has to do to be an answer to each part. The parts are written from the
 * card's own text, size and type, never from the app's tags or themes, so they can disagree with the goal reader.
 */
export interface Case { id: string; commanders: string[]; goal: string; parts: Record<string, (c: Card) => boolean>; never?: (c: Card) => boolean; bracket?: number }

const txt = (c: Card) => c.oracle.replace(/\([^)]*\)/g, '').split(c.name.split(' // ')[0]).join('~').split(c.name.split(',')[0]).join('~');
const o = (re: RegExp) => (c: Card) => re.test(txt(c));
const creature = (c: Card) => /\bCreature\b/.test(c.typeLine.split(' // ')[0]);
const type = (re: RegExp) => (c: Card) => re.test(c.typeLine);
const kw = (...ks: string[]) => (c: Card) => c.keywords.some((k) => ks.includes(k.toLowerCase()));
const any = (...fs: ((c: Card) => boolean)[]) => (c: Card) => fs.some((f) => f(c));
const all = (...fs: ((c: Card) => boolean)[]) => (c: Card) => fs.every((f) => f(c));
const pow = (c: Card) => Number(c.power) || 0;
const discounted = any(o(/this spell costs [^.]*less|rather than pay this spell's mana cost|without paying (?:its|this spell's) mana cost/i), kw('evoke', 'affinity', 'convoke', 'emerge', 'delve', 'dash', 'blitz', 'morph', 'megamorph', 'disguise', 'warp', 'suspend', 'foretell', 'mutate', 'prototype', 'impending', 'bestow', 'improvise', 'offering', 'web-slinging', 'plot', 'escape', 'unearth', 'embalm', 'eternalize', 'encore', 'reconfigure', 'surge', 'spectacle', 'madness', 'ninjutsu', 'sneak', 'freerunning', 'undaunted', 'assist'));

export const CASES: Case[] = [
  { id: 'spider', commanders: ['Scarlet Spider, Ben Reilly'], goal: "I want to play high mv creatures for cheap and use them to buff my commanders web sling abilities, also needs counter payoffs and some light blink/ETB synergies",
    parts: { 'big creatures that cost less': all(creature, (c) => c.mv >= 5, discounted), 'big creatures': all(creature, (c) => c.mv >= 6), 'counter payoffs': o(/\+1\/\+1 counter|counters? on/i), 'enters value': all(creature, o(/when(?:ever)? (?:~|this creature|another creature|a creature)[^.]*enters/i)) } },
  { id: 'karador', commanders: ['Karador, Ghost Chieftain'], goal: 'fill my graveyard fast and replay creatures from it every turn',
    parts: { 'fills graveyard': o(/\bmills?\b|into your graveyard|surveil|dredge|entomb|search your library for a [^.]*put (?:it|that card) into your graveyard|discard (?:a|your|two|three) (?:card|hand)/i), 'from graveyard': o(/from (?:your|a|any) graveyard|(?:to|onto) the battlefield from[^.]*graveyard/i) } },
  { id: 'zada', commanders: ['Zada, Hedron Grinder'], goal: 'make a pile of little goblins then target Zada with cheap cantrips and pump spells so everyone gets it',
    parts: { 'makes little guys': o(/create[^.]*creature tokens?/i), 'targets my creature': all(type(/Instant|Sorcery/), o(/target creature(?!s)(?: you control)?[^.]*(?:gets \+|gains|has|deals)|put a \+1\/\+1 counter on target/i)) } },
  { id: 'edric', commanders: ['Edric, Spymaster of Trest'], goal: 'sneaky little guys that cant be blocked and draw me cards when they hit',
    parts: { 'evasive small creatures': all(creature, (c) => c.mv <= 3, any(kw('flying', 'shadow', 'horsemanship', 'fear', 'intimidate', 'skulk', 'menace', 'islandwalk', 'forestwalk'), o(/can't be blocked/i))), 'makes them unblockable': o(/can't be blocked/i), 'draws on hit': o(/combat damage to (?:a player|an opponent|one or more|one of your)[^.]*draw|deals combat damage to a player, (?:you may )?draw/i) } },
  { id: 'vito', commanders: ['Vito, Thorn of the Dusk Rose'], goal: 'gain a little life all the time and make the whole table bleed whenever I do',
    parts: { 'gains life': any(o(/you gain (?:\d+|x|that much) life/i), kw('lifelink'), o(/lifelink/i)), 'paid off by lifegain': o(/whenever you gain (?:or lose )?life|if you would gain life/i), 'drains': o(/(?:opponents?|player) loses? (?:\d+|x|that much|half) life/i) } },
  { id: 'daretti', commanders: ['Daretti, Scrap Savant'], goal: 'throw huge artifacts in the bin and bring them back for cheap',
    parts: { 'huge artifacts': all(type(/Artifact/), (c) => c.mv >= 6), 'into the graveyard': o(/discard (?:a|your|two|up to|any)|discards? (?:their|his or her) hand|\bmills?\b|into your graveyard|sacrifice an artifact/i), 'artifacts back': o(/artifact[^.]*from (?:your|a) graveyard|from (?:your|a) graveyard[^.]*battlefield/i) } },
  { id: 'gaaiv', commanders: ['Grand Arbiter Augustin IV'], goal: 'slow everyone down, make their stuff cost more, and win in the air',
    parts: { 'costs more': o(/costs? (?:up to )?\{\d\} more|unless (?:its controller|that player|they|their controller) pays?|pays? \{/i), 'slows': o(/don't untap|doesn't untap|can't (?:cast|search|draw|attack|untap|activate)|enters? (?:the battlefield )?tapped|skip/i), 'flies': all(creature, kw('flying')) } },
  { id: 'marchesa', commanders: ['Marchesa, the Black Rose'], goal: 'borrow their best creatures, sacrifice them for value, and get counters so my own come back',
    parts: { 'takes creatures': o(/gain control of/i), 'sacrifice outlets': o(/sacrifice (?:a|another|an|one or more|x)[^.:]*creatures?[^.]*:|sacrifice (?:a|another) creature/i), '+1/+1 counters': any(o(/\+1\/\+1 counter/i), kw('undying', 'dethrone', 'modular', 'riot', 'evolve', 'unleash')) } },
  { id: 'arcades', commanders: ['Arcades, the Strategist'], goal: 'a bunch of walls with huge butts that swing for lethal',
    parts: { 'walls and defenders': any(kw('defender'), all(creature, (c) => Number(c.toughness) >= Number(c.power) + 3)), 'toughness matters': o(/toughness/i) } },
  { id: 'wilhelt', commanders: ['Wilhelt, the Rotcleaver'], goal: 'zombies that keep making more zombies, with a little self mill on the side',
    parts: { zombies: any(type(/Zombie/), o(/\bzombies?\b/i)), 'makes zombies': o(/create[^.]*zombie/i), 'self mill': o(/\bmills?\b|into your graveyard|surveil/i) } },
  { id: 'isshin', commanders: ['Isshin, Two Heavens as One'], goal: 'things that do something every time they attack, and make a bunch of attackers',
    parts: { 'attack triggers': o(/whenever [^.]*attacks?\b|whenever you attack/i), 'makes attackers': o(/create[^.]*creature tokens?/i) } },
  { id: 'prosper', commanders: ['Prosper, Tome-Bound'], goal: 'cast cards from exile and pile up treasures, but no tutors and no extra turns',
    parts: { 'from exile': o(/exile the top|(?:play|cast) (?:it|that card|those cards|them|cards? exiled|one of those)[^.]*|from exile/i), treasure: o(/treasure/i) }, never: (c) => /search your library for a (?:card|creature|instant|sorcery|artifact)/i.test(c.oracle) || /extra turn/i.test(c.oracle) },
  { id: 'yeva', commanders: ["Yeva, Nature's Herald"], goal: 'do everything at instant speed on my opponents turns with big stompy creatures',
    parts: { 'instant speed': any(kw('flash'), type(/Instant/), o(/as though (?:it|they) had flash|flash/i)), 'big creatures': all(creature, any((c) => c.mv >= 6, (c) => pow(c) >= 5)) } },
  { id: 'brudiclad', commanders: ['Brudiclad, Telchor Engineer'], goal: 'make tons of dinky tokens then turn them all into copies of something nuts',
    parts: { 'makes tokens': o(/create/i), 'copies': o(/copy of|copies of/i) } },
  { id: 'sram', commanders: ['Sram, Senior Edificer'], goal: 'suit up my commander with cheap equipment and draw a card for every one',
    parts: { equipment: type(/Equipment/), 'cheap equipment': all(type(/Equipment/), (c) => c.mv <= 2), 'gear support': o(/equip|equipment|aura/i), 'draws for it': o(/(?:cast an? (?:aura|equipment|artifact|enchantment|historic)|equipment)[^.]*draw/i) } },
  { id: 'tatsumasa', commanders: ['Omnath, Locus of Rage'], goal: 'drop two or three lands a turn and get paid every time one hits the table',
    parts: { 'extra lands': o(/additional land|put (?:a|up to|any number of|that|those|it|them)[^.]*lands?[^.]*onto the battlefield|lands? cards?[^.]*onto the battlefield/i), 'paid by lands': o(/landfall|whenever a land[^.]*enters|land you control enters/i) } },
  { id: 'nekusar', commanders: ['Nekusar, the Mindrazer'], goal: 'force everybody to draw a ton and make every card hurt',
    parts: { 'everyone draws': o(/each player[^.]*draws?|each opponent[^.]*draws?|target player draws/i), 'drawing hurts': o(/whenever (?:an opponent|a player|a card)[^.]*draws?|for each card in (?:that|their|his)/i) } },
  { id: 'toxrill', commanders: ['Kess, Dissident Mage'], goal: 'burn through cheap spells, cast them again out of the graveyard and copy the good ones',
    parts: { 'cheap spells': all(type(/Instant|Sorcery/), (c) => c.mv <= 2), 'again from graveyard': any(kw('flashback', 'jump-start', 'retrace', 'escape', 'aftermath'), o(/(?:cast|instant|sorcery)[^.]*from your graveyard|flashback/i)), copies: o(/copy (?:it|that|target|the|this)/i), 'spells matter': o(/whenever you cast[^.]*(?:instant|sorcery|noncreature|spell)/i) } },
];
