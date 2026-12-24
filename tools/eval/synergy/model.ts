import type { Card } from '../../../src/data/types';
/** What each card gives and wants, read from its text. Throwaway experiment: general patterns, no card names. */
export type Res = string;
export interface Links { gives: Map<Res, number>; wants: Map<Res, number>; needsCmd: boolean; clash: Map<Res, number> }
const has = (re: RegExp, t: string) => re.test(t);
const N: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, x: 4, number: 4, that: 3 };
export function read(c: Card, tribes: string[]): Links {
  const o = c.oracle.replace(/\([^)]*\)/g, ''), t = c.typeLine;
  const gives = new Map<Res, number>(), wants = new Map<Res, number>(), clash = new Map<Res, number>();
  const g = (k: Res, v = 1) => gives.set(k, Math.max(gives.get(k) || 0, v));
  const w = (k: Res, v = 1) => wants.set(k, Math.max(wants.get(k) || 0, v));
  const creature = /\bCreature\b/.test(t), spell = /\b(Instant|Sorcery)\b/.test(t);
  const mk = /create (a|an|one|two|three|x|a number|that)?[^.]*creature token/i.exec(o);
  const rep = /whenever|at the beginning|\{T\}:/i.test(o);
  const n = mk ? (N[(mk[1] || 'a').replace('a number', 'number').toLowerCase()] || 1) * (rep ? 2 : 1) : 0;
  const perLine = (re: RegExp) => o.split('\n').some((l) => re.test(l));
  // bodies
  if (creature || n) g('body', Math.min(8, (creature ? 1 : 0) + n));
  if (perLine(/whenever (?:a|another) (?:nontoken )?creature (?:you control )?enters/i)) w('body', 2);
  if (perLine(/for each (?:other )?creature you control|number of creatures you control|creatures you control (?:get|gain|have)|on each creature you control/i)) w('body', 1);
  // tribes the deck cares about
  for (const T of tribes) {
    const lord = o.split('\n').map((l) => l.replace(/create[^.]*tokens?[^.]*/gi, '')).join('\n');
    if (new RegExp(`\\b${T}\\b`).test(t) || new RegExp(`create[^.]*\\b${T}\\b[^.]*token`, 'i').test(o)) g('tribe:' + T, creature ? 1 + n : Math.max(1, n));
    if (new RegExp(`\\b${T}s?\\b`).test(lord)) w('tribe:' + T, /whenever|other|number of|for each/i.test(lord) ? 2 : 1.5);
  }
  if (/shares? (?:a|at least one) creature type/i.test(o)) for (const T of tribes) w('tribe:' + T, 2);
  // dying and sacrifice
  const outlet = perLine(/sacrifice (?:a|another|an) (?:creature|goblin|artifact)[^.:]*:/i);
  if (outlet) { g('dying', 2); w('fodder', 1.5); }
  if (/each player sacrifices|sacrifice a creature|sacrifices all/i.test(o) && !outlet) { g('dying', 1); w('fodder', 1); }
  if (creature && /sacrifice this creature/i.test(o)) g('dying', 0.7);
  if (perLine(/whenever [^.]*\b(?:dies|die)\b/i)) w('dying', 2);
  if (n || (creature && /when this creature (?:enters|dies|enters or dies)|undying/i.test(o))) g('fodder', Math.min(3, Math.max(1, n)));
  // graveyard
  if (/mills?\b|into your graveyard|then discard|discard a card/i.test(o) || (creature && /sacrifice this creature/i.test(o)) || outlet) g('gyfill', /creature cards?, put them into your graveyard|put that card into your graveyard/i.test(o) ? 2 : 1);
  if (/creature cards? (?:in|from) (?:your|a|their) graveyard|creature cards from their graveyard|enchanted creature card/i.test(o)) w('gyfill', 2);
  if (creature && /when this creature (?:enters|dies)|sacrifice this creature|when [^.]* enters/i.test(o)) g('reuse', 1.5);
  if (/return[^.]*creature card[^.]*graveyard|creature card in your graveyard[^]*return it to the battlefield/i.test(o)) w('reuse', 2);
  if (/cards in graveyards[^.]*can't/i.test(o)) clash.set('gyfill', 1);
  // lands
  if (/additional lands?|lands? from your graveyard|lands from the top/i.test(o)) g('landdrop', 1.7);
  if (/search your library for [^.]*(?:land|forest|mountain|plains)[^.]*(?:battlefield)|return[^.]*land cards?[^.]*battlefield/i.test(o)) g('landdrop', /two|that many|all land/i.test(o) ? 2 : 1);
  if (/landfall|land entering causes/i.test(o)) w('landdrop', /each combat|gets \+2/i.test(o) ? 1 : 2);
  if (/sacrifice a land|sacrifice any number of lands/i.test(o)) g('landdies', 1);
  if (/land you control is put into a graveyard|lands from your graveyard|land cards from your graveyard/i.test(o)) w('landdies', 1.5);
  // big creatures and tokens
  const big = (creature && Number(c.power) >= 4) || /create[^.]*\b[4-9]\/\d/i.test(o);
  if (big) g('big', n ? 3 : 1);
  if (/power [345] or greater|greatest power|equal to its power|creature's power/i.test(o)) w('big', 2);
  if (n) g('token', n);
  if (/twice that many/i.test(o)) w('token', 2);
  // spells and copies
  if (spell) g('spell', 1);
  if (/whenever you cast (?:or copy )?an instant or sorcery|instant and sorcery spells you cast|copy target instant or sorcery|instant or sorcery card|whenever you cast your second spell|(?:cast|casts) an instant or sorcery|you cast a noncreature spell|instant and\/or sorcery cards/i.test(o)) w('spell', 2);
  if (/\bcopy (?:target|that|it\b|the exiled|the spell)|copies/i.test(o)) g('copy', /whenever/i.test(o) ? 2 : 1);
  if (/would copy a spell|cast or copy|that wasn't cast/i.test(o)) w('copy', 2);
  // counters and life
  if (/put (?:a|x|two) \+1\/\+1 counter|additional \+1\/\+1 counter/i.test(o)) g('counter', /each creature/i.test(o) ? 2 : 1);
  if (/counters would be put|with a \+1\/\+1 counter|for each \+1\/\+1 counter/i.test(o)) w('counter', 2);
  if (/gains? (?:\d+|x) life|lifelink|gain life equal/i.test(o)) g('life', /whenever|lifelink|remove/i.test(o) ? 1.5 : 0.7);
  if (/whenever you gain life|if you gained|life more than/i.test(o)) w('life', 2);
  // equipment and blinking (general patterns, added for this deck's themes)
  if (/\bEquipment\b/.test(t)) g('equip', 1);
  if (/search your library for an? (?:aura or )?equipment|equipment card from (?:among|your graveyard)|equipment cards? from/i.test(o)) g('equip', 1);
  if (/equipment (?:you control enters|spells?|or vehicle)|(?:aura|dwarf)(?:,| or| and\/or| and) equipment|each (?:aura and )?equipment|all equipment|equip (?:cost|abilities)|two or more equipment|equipment you control/i.test(o.replace(/search your library[^.]*\./gi, ''))) w('equip', 2);
  if (/exile [^.]*(?:target|another|other)[^.]*(?:(?:, |\. )?(?:then )?(?:at the beginning of [^,.]*, )?return (?:it|them|that card|those cards|the exiled cards)[^.]*battlefield|search[^.]*\. put both cards onto the battlefield)/i.test(o)) g('blink', /whenever|at the beginning of your end|\+1:/i.test(o) ? 2 : 1);
  if (/when (?:this (?:creature|artifact|enchantment|equipment|saga)|~|[A-Z][\w-]+(?: \w+)?) enters|whenever this creature enters or attacks/i.test(o) && !spell) w('blink', c.typeLine.includes('Enchantment') ? 0.5 : 1.5);
  if (/for each artifact|artifact spells you cast|affinity for artifacts|three or more artifacts|improvise|nontoken artifact|historic spell/i.test(o)) w('artifact', 1.5);
  if (/\bArtifact\b/.test(t)) g('artifact', 1);
  // tap abilities
  if (creature && /\{T\}:/.test(o)) g('tapper', /add/i.test(o) ? 0.4 : 1);
  if (/untap target creature|untap this creature|untap all nonland|as though those creatures had haste|have haste|has haste/i.test(o)) w('tapper', /untap/i.test(o) ? 2 : 1);
  // wipes hit your own board
  if (/(?:destroy|exile|return) all (?:creatures|nonland)|damage to each creature|all creatures get -|exile all creatures/i.test(o)) clash.set('body', 1);
  return { gives, wants, clash, needsCmd: /commander/i.test(o) };
}
