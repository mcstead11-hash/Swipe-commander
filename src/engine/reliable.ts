import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { rolesOf, otagsOf, spellText } from './roles';

/**
 * Reliable vs conditional (Matt 2026-12-08): two kinds of Ramp, Removal and Card Draw, nothing finer.
 * Reliable counts as 1, conditional counts as tuning.reliability.conditional (half).
 *
 * - Ramp is reliable when it taps for mana (rocks, dorks), fetches a land onto the battlefield (Cultivate,
 *   Burnished Hart, Solemn), doubles mana, or makes mana or Treasure again and again. Extra land drops and
 *   lands from hand (Zell Dincht, PuPu UFO), ramp off opponents' lands or catching up (Deep Gnome Terramancer,
 *   Archaeomancer's Map), rituals, one-shot Treasure and cost reducers are conditional. Engines that fire in
 *   normal play (combat damage, a creature dying: Professional Face-Breaker) are reliable.
 * - Removal is reliable when it takes any creature or permanent. Attackers or blockers only, power, toughness
 *   or mana value limits, one noncreature type (artifact only), small fixed damage or -N/-N, fight/bite, or
 *   "if you control" conditions are conditional.
 * - Card Draw (already real card advantage only) is conditional only when it depends on being behind
 *   (an opponent has more cards or lands). Combat and death draw engines are reliable.
 * Board wipes keep their own full-wipe rule. A card we can't read stays reliable: the count never drops by guesswork.
 */

const R = () => tuning.reliability;

/** Rules lines, reminder text and ability words ("Landfall — ", "Mold Earth — ", saga chapters) dropped. */
function lines(card: Card): string[] {
  return spellText(card).replace(/\([^)]*\)/g, '').split('\n')
    .map((l) => l.trim().replace(/^(?:[A-Z][\w',’ -]*|[IVX, ]+) — /, '').replace(/^• /, ''))
    .filter(Boolean);
}

/** The "when / whenever / at" part of a triggered line, up to the first comma. Empty for other lines. */
const triggerOf = (line: string) => (/^(?:whenever|when|at)\b/i.test(line) ? line.split(',')[0] : '');
const OPP_LANDS = /\blands?\b[^,]*\b(?:an opponent|opponents?)\b|\bopponents?\b[^,]*\blands?\b/i;
const CATCH_UP = /\bcontrols? more (?:lands|creatures|artifacts)\b[^.]*\bthan you\b|\bmore cards in (?:hand|their hand) than you\b/i;
/**
 * A line that only happens off opponents' lands or when you're behind (catching up). Engines that trigger in
 * normal play (one or more creatures deal combat damage, a creature dies, a land enters) are reliable
 * (Matt 2026-12-08: Professional Face-Breaker isn't conditional).
 */
function conditionalLine(line: string): boolean {
  const t = triggerOf(line);
  return CATCH_UP.test(line) || (!!t && OPP_LANDS.test(t));
}

/* ---------- Ramp ---------- */
const TAP_MANA = /(?:^|")\s*([^:"]*\{T\}[^:"]*):\s*add\b/i; // {T}: Add {G}; quoted for Cryptolith Rite
const LOYALTY_MANA = /^[+−-]?\d+:\s*add\b/i;
const LAND_SEARCH = /search your library for [^.]*onto the battlefield/i;
const DOUBLER = /tapped for mana, [^.]*adds? (?:an )?additional|twice as much (?:of that )?mana|double the amount of mana|adds? (?:one )?additional (?:mana|\{)/i;
const REPEATS = /^(?:whenever|at the beginning of)\b/i;
const MAKES = /\badd\b|\bcreate\b[^.]*\btreasure\b/i;
const RELIABLE_TAGS = ['mana-rock', 'mana-dork', 'mana-doubler', 'mana-doubling'];

function reliableRamp(card: Card): boolean {
  const spell = /\b(?:Instant|Sorcery)\b/.test(card.typeLine);
  const ls = lines(card);
  let read = false;
  for (const l of ls) {
    const cond = conditionalLine(l);
    if (LAND_SEARCH.test(l)) { read = true; if (!cond) return true; continue; }
    if (spell) { if (MAKES.test(l)) read = true; continue; } // rituals
    const tap = TAP_MANA.exec(l);
    if (tap) { read = true; if (!/sacrifice/i.test(tap[1]) && !cond) return true; continue; }
    if (LOYALTY_MANA.test(l) || DOUBLER.test(l)) return true;
    if (REPEATS.test(l) && MAKES.test(l)) { read = true; if (!cond) return true; continue; }
    if (MAKES.test(l) || /additional lands?|land card from your hand|costs? \{\d+\} less|cost \{\d+\} less/i.test(l)) read = true;
  }
  if (read) return false;
  // Nothing we can read as ramp (otag only): trust Scryfall's rock and dork tags, otherwise stay reliable.
  const tags = otagsOf(card);
  return RELIABLE_TAGS.some((t) => tags.includes(t)) || !tags.some((t) => ['extra-land', 'ritual', 'cost-reducer'].includes(t));
}

/* ---------- Removal ---------- */
const REMOVES = /\b(?:destroy|exile|return)s? (?:up to (?:one|\w+) )?(?:other |another )?target\b|\bdeals? (?:\d+|x) damage to (?:any |up to \w+ )?(?:other |another )?target\b|\btarget (?:player|opponent) sacrifices\b|\btarget [^.]*\bgets? [-−](?:\d+|x)\/[-−]|\bfights?\b|\bdeals damage equal to its power to\b/i;
const TARGET = /\btarget ([^.;:]*)/i;
const NARROW = /\b(?:attacking|blocking|tapped)\b|\bwith (?:flying|power|toughness|mana value|converted mana cost)\b|\b(?:power|toughness|mana value|converted mana cost) \d+ or (?:less|greater)\b|\bthat (?:dealt|attacked|blocked)\b/i;
const ONE_TYPE = /^(?:artifact|enchantment|planeswalker|land|aura|equipment|vehicle|battle|token)s?\b(?!,? (?:or|and)\b|,)/i;
const NEEDS = /\bif you (?:control|have|cast|attacked|gained)\b|\bonly if\b/i;

function reliableRemoval(card: Card): boolean {
  let read = false;
  for (const l of lines(card)) {
    if (!REMOVES.test(l)) continue;
    read = true;
    if (conditionalLine(l) || NEEDS.test(l)) continue;
    if (/\bfights?\b|\bdeals damage equal to its power to\b/i.test(l)) continue; // needs your creature to win
    const fixed = /\bdeals? (\d+) damage\b|\bgets? [-−](\d+)\/[-−]/i.exec(l);
    if (fixed && Number(fixed[1] || fixed[2]) < R().fixedFrom) continue; // small burn or -N/-N: toughness decides
    const target = (TARGET.exec(l)?.[1] || '').replace(/^(?:non\w+ )+/i, '');
    if (NARROW.test(target) || ONE_TYPE.test(target)) continue;
    return true;
  }
  return !read;
}

/* ---------- Card Draw ---------- */
const DRAWS = /\bdraws? (?:up to )?(?:\w+ )?(?:additional )?cards?\b|\bexile the top [^.]*\byou may (?:play|cast)/i;
function reliableDraw(card: Card): boolean {
  let read = false;
  for (const l of lines(card)) {
    if (!DRAWS.test(l) || /cycling\b/i.test(l)) continue;
    read = true;
    if (!conditionalLine(l)) return true;
  }
  return !read;
}

const CHECK: Record<string, (c: Card) => boolean> = { ramp: reliableRamp, removal: reliableRemoval, draw: reliableDraw };

/** Whether the card would fill this role reliably, if it fills it at all (no role check; tests use it). */
export const reliableAs = (card: Card, role: string) => !CHECK[role] || CHECK[role](card);

const cache = new WeakMap<Card, { roles: readonly string[]; out: string[] }>();
/** The roles this card fills only conditionally (counted as half). Only Ramp, Removal and Card Draw. */
export function conditionalRoles(card: Card): string[] {
  const roles = rolesOf(card);
  const hit = cache.get(card);
  if (hit && hit.roles === roles) return hit.out;
  const out = card.isLand ? [] : R().roles.filter((r) => roles.includes(r) && CHECK[r] && !CHECK[r](card));
  cache.set(card, { roles, out });
  return out;
}

export const isConditional = (card: Card, role: string) => conditionalRoles(card).includes(role);

/** How much this card counts toward a role: 1, or half when it only fills it conditionally. */
export const roleWeight = (card: Card, role: string) => (isConditional(card, role) ? R().conditional : 1);
