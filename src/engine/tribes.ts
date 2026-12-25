import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { featuresOf, caresAboutType } from './roles';
import { chipInGoal, toggleGoalChip, goalFeatures } from './goal';

/**
 * Tribal decks: which creature type. When the goal says Tribal (or typal/kindred), the goal step and Overview show a
 * "Which creature type?" row. A picked type goes into the goal text as its plural ("Advisors"), which goalFeatures
 * reads as sub:advisor, so its cards lead the feed and the goal search pulls them in.
 */
export const wantsTribe = (goal: string) => /\b(?:tribal|typal|kindred|one creature type|creature types?)\b/i.test(goal);

const IRREGULAR: Record<string, string> = { elf: 'Elves', dwarf: 'Dwarves', wolf: 'Wolves', werewolf: 'Werewolves', fungus: 'Fungi', homunculus: 'Homunculi',
  merfolk: 'Merfolk', kithkin: 'Kithkin', moonfolk: 'Moonfolk', sheep: 'Sheep', ox: 'Oxen', mouse: 'Mice', octopus: 'Octopuses', fish: 'Fish', djinn: 'Djinn',
  efreet: 'Efreet', samurai: 'Samurai', ninja: 'Ninjas', azra: 'Azra', aetherborn: 'Aetherborn', phyrexian: 'Phyrexians', faerie: 'Faeries', zombie: 'Zombies', lich: 'Liches',
  dryad: 'Dryads', man: 'Men', hero: 'Heroes' };

/** "advisor" -> "Advisors", "elf" -> "Elves", "sphinx" -> "Sphinxes". */
export function tribePlural(type: string): string {
  const t = type.toLowerCase().replace(/^sub:/, '');
  if (IRREGULAR[t]) return IRREGULAR[t];
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  if (/(?:s|x|z|ch|sh)$/.test(t)) return cap + 'es';
  if (/[^aeiou]y$/.test(t)) return cap.slice(0, -1) + 'ies';
  return cap + 's';
}

/** Creature types on a card's own type line (creature or kindred cards only). */
export function ownCreatureTypes(c: Card): string[] {
  if (!/\b(?:Creature|Kindred|Tribal)\b/.test(c.typeLine)) return [];
  return [...new Set(featuresOf(c).filter((f) => f.startsWith('sub:')))];
}

export interface TribeOption { sub: string; label: string; count: number; commander: boolean }

/**
 * Creature types to offer, best first: types your commander is or cares about, then types already in the deck,
 * then how many cards of the type your commander's pool has. Types with too few cards are left out.
 */
export function tribeOptions(commanders: Card[], pool: Card[], deckCards: Card[] = []): TribeOption[] {
  const T = tuning.goal.tribe;
  const count = new Map<string, number>(), inDeck = new Map<string, number>();
  for (const c of pool) for (const f of ownCreatureTypes(c)) count.set(f, (count.get(f) || 0) + 1);
  for (const c of deckCards) for (const f of ownCreatureTypes(c)) inDeck.set(f, (inDeck.get(f) || 0) + 1);
  const cmd = new Set<string>();
  for (const c of commanders) {
    for (const f of ownCreatureTypes(c)) cmd.add(f); // a Background's own subtype isn't a creature type
    for (const f of count.keys()) if (caresAboutType(c, f)) cmd.add(f);
  }
  const subs = new Set([...count.keys(), ...cmd]);
  return [...subs]
    .map((sub) => ({ sub, label: tribePlural(sub), count: count.get(sub) || 0, commander: cmd.has(sub), deck: inDeck.get(sub) || 0 }))
    .filter((o) => o.commander || o.count >= T.minPool)
    .sort((a, b) => Number(b.commander) - Number(a.commander) || (b.deck * T.deckWeight + b.count) - (a.deck * T.deckWeight + a.count) || a.label.localeCompare(b.label))
    .map(({ sub, label, count: n, commander }) => ({ sub, label, count: n, commander }));
}

/** Creature types the goal already names ("Advisors" -> sub:advisor). */
export function goalTribes(goal: string, pool: Card[]): string[] {
  return goalFeatures(goal, pool).filter((f) => f.startsWith('sub:'));
}

/** Is this type picked in the goal text (plural or singular)? */
export function tribeInGoal(goal: string, sub: string): boolean {
  const t = sub.replace(/^sub:/, '');
  return chipInGoal(goal, tribePlural(t), [t]);
}

/** Tap a creature type: adds its plural to the goal, or takes it out (either spelling). */
export function toggleTribe(goal: string, sub: string): string {
  const t = sub.replace(/^sub:/, '');
  return toggleGoalChip(goal, tribePlural(t), [t]);
}
