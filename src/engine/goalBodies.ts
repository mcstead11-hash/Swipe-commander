import type { Card } from '../data/types';
import { tuning } from '../config/tuning';
import { featuresOf, otagsOf } from './roles';

/**
 * Goal mechanics about a card's size rather than its rules text: "high mana value creatures", and big creatures
 * that can come down for less than they cost. No theme or Scryfall tag covers these, so they're read off the card.
 * They only matter while the goal asks for them. Playing one for less leans on Scryfall's cheaper-than-mv tag (morph,
 * warp, evoke, "costs X less"...): what the card itself costs, not cards that make other spells cheaper.
 */
/** The card pays less than its printed cost: "costs {X} less", an alternative cost, or a keyword that does it. */
const LESS = /\bthis spell costs [^.\n]*less to cast|rather than pay this spell's mana cost|\bwithout paying this spell's mana cost/i;
/** Tagged cheaper-than-mv for something other than playing the creature. */
const NOT_PLAYED = ['cycling', 'channel', 'bloodrush', 'reinforce'];
export const CHEAPER = 'cheaper-than-mv';
const LESS_KEYWORDS = ['evoke', 'affinity', 'convoke', 'emerge', 'delve', 'improvise', 'dash', 'blitz', 'undaunted', 'surge', 'prowl', 'spectacle', 'offering', 'prototype'];

/** Ideas players name that no tag or theme covers on its own: what the card is, or what its text does, and the Scryfall search for it. */
const front = (c: Card) => c.typeLine.split(' // ')[0];
const small = (c: Card) => /\bCreature\b/.test(front(c)) && c.mv <= tuning.goal.bodies.smallMv && (Number(c.power) || 0) <= tuning.goal.bodies.smallPower;
const EVASIVE = ['flying', 'shadow', 'horsemanship', 'fear', 'intimidate', 'skulk', 'menace'];
const plain = (c: Card) => c.oracle.replace(/\([^)]*\)/g, '');
/** Its text with "~" for its own name. */
const ownName = (c: Card) => plain(c).split(c.name.split(' // ')[0]).join('~').split(c.name.split(',')[0]).join('~');
/** "Whenever a player draws a card, ...": the whole sentence. */
const DRAW_TRIGGER = /whenever (?:an opponent|a player|each player|that player)[^.,]*\bdraws?\b[^.]*\./gi;
const SELF_UNBLOCKED = /(?:^|\n|\. )(?:[^.\n]*, )?(?:this creature|~)[^.\n]* can't be blocked/i;
export const GOAL_READS: Record<string, { label: string; test: (c: Card) => boolean; query: () => string }> = {
  'body:small': { label: 'small creatures', test: small, query: () => `(t:creature mv<=${tuning.goal.bodies.smallMv} pow<=${tuning.goal.bodies.smallPower})` },
  'body:sneaky': { label: 'small evasive creatures',
    test: (c) => small(c) && (c.keywords.some((k) => EVASIVE.includes(k.toLowerCase())) || SELF_UNBLOCKED.test(ownName(c))),
    query: () => `(t:creature mv<=${tuning.goal.bodies.smallMv} pow<=${tuning.goal.bodies.smallPower} (${EVASIVE.map((k) => `keyword:${k}`).join(' or ')} or o:"can't be blocked"))` },
  // Spells that go on one creature to help it, not ones that shrink or kill it.
  'body:one-target': { label: 'one-creature spells',
    test: (c) => /\b(?:Instant|Sorcery)\b/.test(front(c)) && /target creature(?: you control)? (?:gets? \+|gains|can't be blocked|has )|counters? on target creature/i.test(plain(c)) && !/-1\/-1 counters? on target/i.test(c.oracle),
    query: () => '((t:instant or t:sorcery) (o:"target creature gets +" or o:"target creature gains" or o:"target creature you control gains" or o:"target creature you control gets +" or o:"+1/+1 counter on target creature" or o:"target creature can\'t be blocked"))' },
  'body:table-draw': { label: 'everyone draws',
    test: (c) => /\b(?:each|every|that) (?:other )?(?:player|opponent)(?:(?! you )[^.])*\bdraws?\b(?! step)/i.test(plain(c).replace(DRAW_TRIGGER, '')),
    query: () => '(o:"each player draws" or o:"each opponent draws" or o:"that player draws" or (o:"each player" o:"then draws") or otag:wheel)' },
  'body:draw-punish': { label: 'punish drawing',
    test: (c) => (plain(c).match(DRAW_TRIGGER) ?? []).some((x) => /damage|loses?\b|sacrifice|discard/i.test(x)) || /(?:damage|loses? life)[^.]*(?:equal to|for each)[^.]*cards? in (?:that player's|their) hand/i.test(plain(c)),
    query: () => '(o:"whenever an opponent draws" or o:"whenever a player draws" or o:"cards in that player\'s hand" or o:"cards in their hand")' },
};

/**
 * Cards that hand a keyword to your creatures ("haste enablers"), rather than ones that only have it themselves. "It
 * gains haste" about the one creature a card brings back doesn't count.
 */
const GIVES = 'body:gives-';
const GIVEN = ['haste', 'trample', 'flying', 'deathtouch', 'lifelink', 'vigilance', 'menace', 'first strike', 'double strike', 'hexproof', 'indestructible'];
for (const k of GIVEN) {
  const re = new RegExp(`\\b(?:creatures?|permanents?|commanders?)\\b[^.\\n~]*\\b(?:have|has|gains?)\\b[^.\\n]*\\b${k}\\b`, 'i');
  GOAL_READS[`body:gives-${k.replace(' ', '-')}`] = { label: `${k} enablers`,
    test: (c) => re.test(ownName(c).replace(/this creature/gi, '~').replace(/creatures? your opponents control/gi, '')),
    query: () => `(o:"${k}" (o:"creatures you control" or o:"creature you control" or o:"target creature" or o:"equipped creature" or o:"enchanted creature" or o:"creatures have" or o:"creatures gain"))` };
}
/** "haste enablers", "gives trample" -> the feature above. */
export function givesBody(words: string): string | undefined {
  const k = GIVEN.find((x) => new RegExp(`\\b${x}\\b`).test(words));
  return k && /\b(?:enablers?|enabling|givers?|gives?|giving|grants?|granting)\b/.test(words) ? `body:gives-${k.replace(' ', '-')}` : undefined;
}

export function bodyFeatures(c: Card): string[] {
  if (c.isLand) return [];
  let r = reads.get(c);
  if (!r) reads.set(c, (r = Object.keys(GOAL_READS).filter((k) => !k.startsWith(GIVES) && GOAL_READS[k].test(c))));
  return [...sizeFeatures(c), ...r];
}
const reads = new WeakMap<Card, string[]>(); // off the card's own text and size, so they never change

function sizeFeatures(c: Card): string[] {
  const B = tuning.goal.bodies;
  if (c.isLand || !/\bCreature\b/.test(c.typeLine.split(' // ')[0])) return [];
  const out: string[] = [];
  if (c.mv >= B.bigMv) out.push('body:big');
  const cheaper = () => otagsOf(c).includes(CHEAPER) && !c.keywords.some((k) => NOT_PLAYED.some((x) => k.toLowerCase().endsWith(x)));
  if (c.mv >= B.discountMv && (LESS.test(c.oracle) || c.keywords.some((k) => LESS_KEYWORDS.some((l) => k.toLowerCase().startsWith(l))) || cheaper())) out.push('body:discount');
  return out;
}

/** Scryfall search for a body feature. */
export function bodyQuery(f: string): string | null {
  const B = tuning.goal.bodies;
  if (GOAL_READS[f]) return GOAL_READS[f].query();
  if (f === 'body:big') return `(t:creature mv>=${B.bigMv})`;
  if (f === 'body:discount') return `(t:creature mv>=${B.discountMv} otag:${CHEAPER} ${[...NOT_PLAYED, 'typecycling', 'landcycling'].map((k) => `-keyword:${k}`).join(' ')})`;
  return null;
}

/**
 * Words no theme or tag covers, put in quotes in the goal ("outlaw"): `text:outlaw` is every card whose rules text says
 * so. Reminder text doesn't count, the same as Scryfall's own text search.
 */
const textRes = new Map<string, RegExp>();
export function saysText(c: Card, f: string): boolean {
  let re = textRes.get(f);
  if (!re) textRes.set(f, (re = new RegExp('\\b' + f.slice(5).replace(/[^a-z0-9]+/gi, '[^a-z0-9]+'), 'i')));
  return re.test(c.oracle.replace(/\([^)]*\)/g, ''));
}
export const textQuery = (f: string) => `o:"${f.slice(5)}"`;

/** Everything a goal can match on a card: its features plus its body and quoted-word ones (only worked out when the goal has any). */
export function goalFeaturesOn(c: Card, goal: string[]): string[] {
  const says = goal.filter((f) => (f.startsWith('text:') && saysText(c, f)) || (f.startsWith(GIVES) && !c.isLand && !!GOAL_READS[f]?.test(c))), body = goal.some((f) => f.startsWith('body:') && !f.startsWith(GIVES));
  return says.length || body ? [...new Set([...featuresOf(c), ...(body ? bodyFeatures(c) : []), ...says])] : featuresOf(c);
}
