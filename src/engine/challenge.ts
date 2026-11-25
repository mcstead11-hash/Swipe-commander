import { tuning } from '../config/tuning';
import type { Card, Color } from '../data/types';
import { randomCard } from '../data/cards';
import { featuresOf } from './roles';
import { featureLabel } from './score';

export interface ChallengeFilters {
  colors: Color[]; // empty = any
  exactColors: boolean; // exactly these colors vs. within them
  maxPrice?: number; // commander price cap
}

export function commanderQuery(f: ChallengeFilters): string {
  const parts = ['is:commander', 'legal:commander', '-t:background'];
  if (f.colors.length) parts.push(`id${f.exactColors ? '=' : '<='}${f.colors.join('').toLowerCase()}`);
  if (f.maxPrice) parts.push(`usd<=${f.maxPrice}`);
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
    const c = await randomCard(q);
    if (c) rolls.push(c);
  }
  return { pick: pickLeastPlayed(rolls), rolls };
}

export function pickLeastPlayed(cards: Card[]): Card | undefined {
  return [...cards].sort((a, b) => (b.edhrecRank ?? 1e9) - (a.edhrecRank ?? 1e9))[0];
}

/** A theme: sometimes drawn from the commander's own mechanics, otherwise from the list. */
export function rollTheme(commander: Card | undefined, rng = Math.random, avoid = ''): string {
  const own = commander ? featuresOf(commander).filter((x) => x.startsWith('theme:') && x !== 'theme:etb' && x !== 'theme:draw') : [];
  if (own.length && rng() < tuning.challenge.themeFromCommander) {
    const t = featureLabel(own[Math.floor(rng() * own.length)]).replace(/ cards$/, '');
    if (t !== avoid) return t;
  }
  const list = tuning.challenge.themes.filter((t) => t !== avoid);
  return list[Math.floor(rng() * list.length)];
}
