import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { rolesOf, otagsOf } from './roles';

/**
 * Big mana (tuning.bigMana, Matt 2026-12-01): a deck full of 6+ drops or X spells wants more ramp, and bigger
 * ramp (land ramp, mana doublers, rocks that tap for 2+), to reach the mana it needs. A nudge, never a rule.
 */

export interface BigMana {
  need: number; // 0-1, how top-heavy the deck is
  top: number; // non-ramp spells at topMv+
  x: number; // spells with {X} in their cost
  extraRamp: number; // ramp target goes up by this
}

export const NO_BIG_MANA: BigMana = { need: 0, top: 0, x: 0, extraRamp: 0 };

export const hasXCost = (c: Card) => /\{X\}/.test(c.manaCost.split(' // ')[0] || '');

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** How top-heavy the deck is, from its nonland spells (one entry per card name) and commanders. */
export function bigManaOf(nonland: readonly Card[], commanders: readonly Card[] = []): BigMana {
  const B = tuning.bigMana;
  const spells = nonland.filter((c) => !rolesOf(c).includes('ramp'));
  if (spells.length < B.minSpells) return NO_BIG_MANA;
  const avg = spells.reduce((s, c) => s + c.mv, 0) / spells.length;
  const top = spells.filter((c) => c.mv >= B.topMv).length;
  const x = spells.filter((c) => hasXCost(c) && c.mv < B.topMv).length; // a 6+ X spell already counts as a big spell
  const share = (top + B.xWeight * x) / spells.length;
  const base = Math.max((avg - B.avgFrom) / (B.avgFull - B.avgFrom), (share - B.shareFrom) / (B.shareFull - B.shareFrom));
  const need = clamp01(clamp01(base) + (commanders.some(hasXCost) ? B.commanderX : 0));
  return { need, top, x: spells.filter(hasXCost).length, extraRamp: Math.round(need * B.extraRamp) };
}

export type RampSize = 'big' | 'land' | 'small' | 'other';

const BIG = [
  /add (?:two|three|four|five|x|that much|an amount of)\b[^.]*mana/i,
  /add (?:\{[WUBRGC]\}){2,}/i, // Thran Dynamo, Sol Ring, Gilded Lotus-style symbols
  /add [^.]*\bfor each\b/i, // Gaea's Cradle, Cabal Coffers, Nykthos
  /(?:adds?|produces?) (?:an )?additional\b[^.]*mana/i, // Mana Reflection, Zendikar Resurgent, Heartbeat of Spring
  /tapped for mana, (?:its controller )?adds? (?:an )?additional/i,
  /twice as much (?:of that )?mana|double the amount of mana/i,
  /untap all lands you control/i,
  /search your library for (?:up to )?(?:two|three|x|that many)\b[^.]*lands?[^.]*put them onto the battlefield/i, // Explosive Vegetation, Skyshroud Claim (not Cultivate)
  /put (?:two|three|x|any number of) [^.]*land cards? [^.]*onto the battlefield/i,
];
const LAND = [
  /search your library for [^.]*\blands?\b[^.]*onto the battlefield/i,
  /put (?:a|an|that|up to one) [^.]*land card[^.]*onto the battlefield/i,
  /play (?:an|two|\w+) additional lands?/i,
  /you may put a land card from your hand onto the battlefield/i,
];

/** What kind of ramp a card is: big (2+ mana or 2+ lands), land (a land onto the battlefield), small (a dork, a Signet, a one-shot). */
export function rampSize(card: Card): RampSize {
  if (card.isLand || !rolesOf(card).includes('ramp')) return 'other';
  // Lines that pay generic mana to make mana (Signets: {1}, {T}: Add {W}{U}) only net one.
  const text = card.oracle.replace(/\([^)]*\)/g, '').split('\n').filter((l) => !/^\{\d+\}, \{T\}:/.test(l)).join('\n');
  const tags = otagsOf(card);
  const oneShot = /\b(?:Instant|Sorcery)\b/.test(card.typeLine) && !/search your library/i.test(text); // rituals
  if (oneShot) return 'small';
  if (BIG.some((re) => re.test(text)) || tags.some((t) => t === 'mana-doubler' || t === 'mana-doubling')) return 'big';
  if (LAND.some((re) => re.test(text)) || tags.some((t) => t === 'land-ramp' || t === 'extra-land')) return 'land';
  return 'small';
}

/** Score signal for ramp in a top-heavy deck: positive for big and land ramp, a little negative for small ramp. */
export function bigRampSignal(card: Card, bm: BigMana): number {
  if (bm.need <= 0) return 0;
  const B = tuning.bigMana;
  const size = rampSize(card);
  if (size === 'big') return bm.need;
  if (size === 'land') return bm.need * B.landShare;
  if (size === 'small') return bm.need * B.smallPenalty;
  return 0;
}

/** "6 big spells and 3 X spells" for reasons and notes. */
export function bigManaWords(bm: BigMana): string {
  const parts: string[] = [];
  if (bm.top) parts.push(`${bm.top} spell${bm.top === 1 ? '' : 's'} at ${tuning.bigMana.topMv}+ mana`);
  if (bm.x) parts.push(`${bm.x} X spell${bm.x === 1 ? '' : 's'}`);
  return parts.join(' and ') || 'a high curve';
}
