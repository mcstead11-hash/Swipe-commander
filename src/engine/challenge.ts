import { commanderQueryFor } from './pauper';
import { currency } from './budget';
import { ruleHides } from './rules';
import { definingThemes, isBroadTheme, themeLabel, themeOfWord } from './themes';
import { caresAboutType } from './roles';
import { ownCreatureTypes, tribePlural } from './tribes';
import { TRIBE_TYPES } from '../config/themes';
import { commanderThemes } from '../sources/edhrec';
import { tuning } from '../config/tuning';
import type { Card, Color } from '../data/types';
import { randomCard, search, partnerKind } from '../data/cards';

export interface ChallengeFilters {
  colors: Color[]; // empty = any
  exactColors: boolean; // exactly these colors vs. within them
  maxPrice?: number; // commander price cap
  pauper?: boolean; // Pauper Commander: roll uncommon commanders (engine/pauper.ts)
}

export function commanderQuery(f: ChallengeFilters): string {
  // Backgrounds can roll too: the partner wheel then finds a creature that chooses one.
  const parts = f.pauper ? [commanderQueryFor(true)] : ['is:commander', 'legal:commander'];
  parts.push('-is:meldresult'); // a meld pair's combined back would come up as an empty roll
  if (f.colors.length) parts.push(`id${f.exactColors ? '=' : '<='}${f.colors.join('').toLowerCase()}`);
  if (f.maxPrice) parts.push(`${currency()}<=${f.maxPrice}`);
  return parts.join(' ');
}

/** Rolls random commanders (tuning.challenge.rollsPerPick) and keeps the least played; with 1 it is plain random. */
export async function rollCommander(f: ChallengeFilters): Promise<Card | undefined> {
  return (await rollCommanders(f)).pick;
}

/** Same, but also returns every roll (the losers make good reel decoys). */
export async function rollCommanders(f: ChallengeFilters): Promise<{ pick?: Card; rolls: Card[] }> {
  const q = commanderQuery(f);
  const rolls: Card[] = [];
  for (let i = 0; i < Math.max(1, tuning.challenge.rollsPerPick); i++) {
    let c = await randomCard(q);
    // Your own rules cover rolled commanders too; if they rule everything out, the last roll stands.
    for (let tries = 1; c && ruleHides(c) && tries < tuning.rules.commanderRolls; tries++) c = (await randomCard(q)) ?? c;
    if (c) rolls.push(c);
  }
  return { pick: pickLeastPlayed(rolls), rolls };
}

export function pickLeastPlayed(cards: Card[]): Card | undefined {
  return [...cards].sort((a, b) => (b.edhrecRank ?? 1e9) - (a.edhrecRank ?? 1e9))[0];
}

/** Everything a theme name stands for: its slug, our theme key and the wheel themes that mean it. Two themes are the same when these overlap. */
function meanings(label: string, slug = ''): string[] {
  const words = [slug, themeOfWord(label) || ''].filter(Boolean);
  const wheel = Object.entries(tuning.challenge.themeMeans).filter(([name, list]) => name === label || words.some((w) => list.includes(w)));
  return [...words, ...wheel.map(([name]) => 'wheel:' + name)];
}

/**
 * What a commander's #1 theme means (see meanings): the most-built theme on EDHREC that is a real theme. When EDHREC
 * has none we can't tell which is #1, so every main theme in the card's own text counts. `ranked` is EDHREC's list, most-built first.
 */
export function topThemeOf(commander: Card, ranked: { label: string; slug: string }[]): string[] {
  const top = ranked.find((t) => !tuning.challenge.notThemes.includes(t.slug) && !t.slug.endsWith('-companion'));
  if (!top) {
    const own = definingThemes(commander).filter((k) => !isBroadTheme(k)).flatMap((k) => meanings(themeLabel(k), k));
    return [...own, ...(ownCreatureTypes(commander).some((t) => caresAboutType(commander, t)) ? meanings('One creature type') : [])];
  }
  const types = [...TRIBE_TYPES, ...(commander.typeLine.split(' — ')[1] || '').split(' // ')[0].split(/\s+/).filter(Boolean)];
  const tribe = types.some((t) => tribePlural(t).toLowerCase() === top.label.toLowerCase());
  return [...meanings(top.label, top.slug), ...(tribe ? meanings('One creature type') : [])];
}

/** topThemeOf, asking EDHREC but never holding a spin up for long. */
export async function topTheme(commander: Card): Promise<string[]> {
  const late = new Promise<[]>((r) => setTimeout(() => r([]), tuning.challenge.topThemeWaitMs));
  return topThemeOf(commander, await Promise.race([commanderThemes([commander.name]), late]));
}

/** Is this wheel theme the #1 theme `top` stands for? */
export const isTopTheme = (theme: string, top: string[]) => meanings(theme).some((m) => top.includes(m));

/** A theme: sometimes drawn from the commander's own mechanics, otherwise from the list. Never one of the `tops` (#1 themes). */
export function rollTheme(commander: Card | undefined, rng = Math.random, avoid = '', tops: string[] = []): string {
  const own = commander ? definingThemes(commander).map(themeLabel).filter((t) => !isTopTheme(t, tops)) : [];
  if (own.length && rng() < tuning.challenge.themeFromCommander) {
    const t = own[Math.floor(rng() * own.length)];
    if (t !== avoid) return t;
  }
  const list = tuning.challenge.themes.filter((t) => t !== avoid && !isTopTheme(t, tops));
  return list[Math.floor(rng() * list.length)];
}

/**
 * Scryfall query for the legal second commanders of `c`, or null if it has no
 * partner-style mechanic. Color and price filters apply, except to Partner with
 * (the named card is the only legal match).
 */
export function partnerQuery(c: Card, f: ChallengeFilters, withFilters = true): string | null {
  const pk = partnerKind(c);
  if (!pk) return null;
  const parts = [pk.query, f.pauper ? commanderQueryFor(true) : 'legal:commander', `-!"${c.name}"`];
  if (withFilters && pk.kind !== 'partnerWith') {
    if (f.colors.length) parts.push(`id<=${f.colors.join('').toLowerCase()}`);
    if (f.maxPrice) parts.push(`${currency()}<=${f.maxPrice}`);
  }
  return parts.join(' ');
}

/** Every legal partner for `c` (falls back to ignoring filters when they leave none). */
export async function partnerPool(c: Card, f: ChallengeFilters): Promise<Card[]> {
  const q = partnerQuery(c, f);
  if (!q) return [];
  const pool = await search(q);
  const allowed = pool.filter((x) => !ruleHides(x));
  if (allowed.length) return allowed;
  if (pool.length) return pool;
  const wide = await search(partnerQuery(c, f, false)!);
  const ok = wide.filter((x) => !ruleHides(x));
  return ok.length ? ok : wide;
}

/** A random partner from the pool, avoiding the current one when there's a choice. */
export function pickPartner(pool: Card[], rng = Math.random, avoid = ''): Card | undefined {
  const list = pool.length > 1 ? pool.filter((p) => p.name !== avoid) : pool;
  return list[Math.floor(rng() * list.length)];
}

/** A random partner whose own #1 theme isn't `theme`; undefined when none of the ones tried fits. */
export async function pickPartnerFor(pool: Card[], theme: string, avoid = '', top = topTheme, rng = Math.random): Promise<Card | undefined> {
  let left = pool.length > 1 ? pool.filter((p) => p.name !== avoid) : pool;
  for (let i = 0; left.length && i < tuning.challenge.topThemeTries; i++) {
    const p = pickPartner(left, rng)!;
    if (!isTopTheme(theme, await top(p))) return p;
    left = left.filter((x) => x !== p);
  }
  return undefined;
}

export interface Spin { pick?: Card; partner?: Card; rolls: Card[]; tops: string[]; clash: boolean }
/**
 * Rolls a commander (and its partner, when it can have one) with their #1 themes. When a `theme` stays on its
 * wheel, rolls again until it isn't the #1 for either; `clash` = nothing fit, so the theme has to change too.
 */
export async function spinCommander(f: ChallengeFilters, theme = '', roll = rollCommanders, top = topTheme): Promise<Spin> {
  const rolls: Card[] = [];
  let last: Spin = { rolls, tops: [], clash: false };
  for (let i = 0; i < (theme ? tuning.challenge.topThemeTries : 1); i++) {
    const r = await roll(f);
    rolls.push(...r.rolls);
    if (!r.pick) break;
    const tops = await top(r.pick);
    last = { pick: r.pick, rolls, tops, clash: !!theme && isTopTheme(theme, tops) };
    if (last.clash) continue;
    const pool = partnerKind(r.pick) ? await partnerPool(r.pick, f) : [];
    if (!pool.length) return last;
    const partner = theme ? await pickPartnerFor(pool, theme, '', top) : pickPartner(pool);
    if (partner) return { ...last, partner, tops: [...tops, ...(await top(partner))] };
    last.clash = true;
  }
  return last;
}
