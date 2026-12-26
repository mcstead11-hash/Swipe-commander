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

export function bodyFeatures(c: Card): string[] {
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
  const says = goal.filter((f) => f.startsWith('text:') && saysText(c, f)), body = goal.some((f) => f.startsWith('body:'));
  return says.length || body ? [...new Set([...featuresOf(c), ...(body ? bodyFeatures(c) : []), ...says])] : featuresOf(c);
}
