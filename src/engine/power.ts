import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { rolesOf, bracketFlagsOf } from './roles';
import { isTutor } from './phase';
import { isFastManaGameChanger } from './gameChangers';

/* Bracket power: what makes a card strong in the Commander Brackets sense, and how much
 * the deck's bracket wants it (tuning.bracketPower). Never hides a card; it only nudges. */

export type PowerTag = 'gameChanger' | 'fastMana' | 'tutor' | 'freeSpell' | 'cheapInteraction' | 'clunky';

export const POWER_LABELS: Record<PowerTag, string> = {
  gameChanger: 'Game Changer', fastMana: 'fast mana', tutor: 'efficient tutor', freeSpell: 'free spell',
  cheapInteraction: 'cheap interaction', clunky: 'expensive',
};

const MAKES_MANA = /\badd (\{[WUBRGC]\}|one mana|mana|two mana|three mana|x mana|an amount)/i;
const MAKES_TWO = /\badd (\{[WUBRGC]\}\{[WUBRGC]\}|two mana|three mana|\{C\}\{C\})/i;
const FREE = /rather than pay this spell's mana cost|cast this spell without paying its mana cost/i;

const tagCache = new Map<string, { tag: PowerTag; share: number }[]>();

/** Power tags for a card, each with a share 0-1 (a 3-mana tutor counts for less than a 1-mana one). */
export function powerTags(card: Card): { tag: PowerTag; share: number }[] {
  const hit = tagCache.get(card.name);
  if (hit) return hit;
  const P = tuning.bracketPower;
  const out: { tag: PowerTag; share: number }[] = [];
  if (!card.isLand) {
    const roles = rolesOf(card);
    if (card.gameChanger) out.push({ tag: 'gameChanger', share: 1 });
    const mana = roles.includes('ramp') || MAKES_MANA.test(card.oracle);
    if (mana && !/search your library/i.test(card.oracle) && (card.mv <= P.fastManaMv || (card.mv === 2 && MAKES_TWO.test(card.oracle)))) out.push({ tag: 'fastMana', share: 1 });
    if (isTutor(card)) out.push({ tag: 'tutor', share: card.mv <= P.tutorMv ? 1 : card.mv <= P.tutorMv + 1 ? 0.6 : 0.3 });
    if (FREE.test(card.oracle)) out.push({ tag: 'freeSpell', share: 1 });
    if ((roles.includes('removal') || roles.includes('counter')) && card.mv <= P.cheapMv) out.push({ tag: 'cheapInteraction', share: 1 });
    if (card.mv >= P.clunkyMv) out.push({ tag: 'clunky', share: 1 });
  }
  if (tagCache.size > 5000) tagCache.clear();
  tagCache.set(card.name, out);
  return out;
}

/** A card the bracket system treats as strong (anything but "clunky"). */
export const isPowerCard = (card: Card) => powerTags(card).some((t) => t.tag !== 'clunky');

export const bracketOf = (deck: Deck) => Math.min(5, Math.max(1, Math.round(deck.bracket || 3)));

/**
 * Matt 2026-12-21: a bracket that allows no fast-mana Game Changers (1-3, tuning.brackets) never suggests one
 * (Mox Opal, Ancient Tomb, Gaea's Cradle...) in any feed, signpost round, Finish fill or come-back list.
 * The one exception to "flag, never hide": a manual search add still works and gets the bracket flag.
 */
export const bracketHides = (card: Pick<Card, 'name'>, deck: Pick<Deck, 'bracket' | 'format'>) =>
  deck.format !== 'pauper' && tuning.brackets[bracketOf(deck as Deck)].fastManaGameChangers === 0 && isFastManaGameChanger(card.name);

/**
 * How much this deck's bracket wants the card: positive = favored, negative = pushed down.
 * `room` says whether the deck still has room under its bracket for more Game Changers / tutors
 * (past the limit those cards are flagged, so they get no boost on top).
 */
export function bracketPower(card: Card, deck: Deck, room: { gameChangers: boolean; tutors: boolean; fastManaGameChangers?: boolean } = { gameChangers: true, tutors: true }, onThemeTutor = false): { value: number; top?: PowerTag } {
  const P = tuning.bracketPower;
  const w = P.levels[bracketOf(deck)]?.tags || {};
  // A fast-mana Game Changer past the bracket's fast-mana limit (any at 3, a 4th at 4) gets no boost.
  const fastGcFull = card.gameChanger && isFastManaGameChanger(card.name) && room.fastManaGameChangers === false;
  let value = 0, best = 0, top: PowerTag | undefined;
  for (const { tag, share } of powerTags(card)) {
    let v = (w[tag] ?? 0) * share;
    if (v > 0 && ((tag === 'gameChanger' && !room.gameChangers) || (tag === 'tutor' && !room.tutors) || fastGcFull)) v = 0;
    // Low brackets: a tutor that finds the deck's own theme shows off what the deck does, so it isn't pushed down.
    if (v < 0 && tag === 'tutor' && onThemeTutor && bracketOf(deck) <= P.onThemeTutorsUpTo) v = 0;
    value += v;
    if (Math.abs(v) > Math.abs(best)) { best = v; top = tag; }
  }
  return { value: Math.min(P.maxBoost, value), top };
}

/**
 * A bracket guess for an imported list, by the 2026-12-14 rules: mass land denial, more than 6 Game
 * Changers or more than 3 fast-mana ones = 5; any fast-mana Game Changer or more than 3 Game Changers = 4;
 * else the default 3. Combos aren't known yet at import, so they don't count here.
 */
export function inferBracket(cards: Card[]): number {
  const gc = cards.filter((c) => c.gameChanger);
  const fast = gc.filter((c) => isFastManaGameChanger(c.name)).length;
  const B = tuning.brackets;
  if (cards.some((c) => bracketFlagsOf(c).includes('massLandDenial')) || gc.length > B[4].gameChangers || fast > B[4].fastManaGameChangers) return 5;
  if (gc.length > B[3].gameChangers || fast > B[3].fastManaGameChangers) return 4;
  return 3;
}

/** One line on how the bracket steers picks (shown under the bracket chips). */
export function bracketHint(bracket: number): string {
  return ({
    1: 'No Game Changers. Power pushed way down.',
    2: 'No Game Changers or two-card combos.',
    3: 'Up to 3 Game Changers, none of them fast mana.',
    4: 'Up to 6 Game Changers, 3 fast mana. Combos OK.',
    5: 'No limits. Fast and efficient favored.',
  } as Record<number, string>)[bracket] || '';
}
