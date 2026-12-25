import { commanderQueryFor } from './pauper';
import { currency } from './budget';
import { ruleHides } from './rules';
import { definingThemes, themeLabel } from './themes';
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

/** A theme: sometimes drawn from the commander's own mechanics, otherwise from the list. */
export function rollTheme(commander: Card | undefined, rng = Math.random, avoid = ''): string {
  const own = commander ? definingThemes(commander) : [];
  if (own.length && rng() < tuning.challenge.themeFromCommander) {
    const t = themeLabel(own[Math.floor(rng() * own.length)]);
    if (t !== avoid) return t;
  }
  const list = tuning.challenge.themes.filter((t) => t !== avoid);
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
