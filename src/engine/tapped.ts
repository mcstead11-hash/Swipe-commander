import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';

/**
 * Does a land come into play tapped? (Matt 2026-12-08)
 * - 'tapped': always (triomes, gain lands, bounce lands, guildgates).
 * - 'maybe': only sometimes, so mostly untapped: check lands, fast lands, slow lands, reveal lands,
 *   shocks and other "pay life or it enters tapped" lands.
 * - 'untapped': no "enters tapped" line at all (basics, fetches, pain lands, utility lands).
 * Reads the land face only: for a spell // land card, that's the back.
 */
export type Tapped = 'tapped' | 'maybe' | 'untapped';

const cache = new Map<string, Tapped>();

export function landEntry(card: Card): Tapped | undefined {
  if (!card.isLand && !card.isMdfcLand) return undefined;
  const key = card.name + '|' + card.oracle;
  let v = cache.get(key);
  if (!v) cache.set(key, (v = classify(card)));
  return v;
}

function classify(card: Card): Tapped {
  const faces = card.oracle.split(/\n\/\/\n/);
  let text = card.isMdfcLand ? faces[faces.length - 1] : faces[0];
  for (const n of card.name.split(' // ')) if (n) text = text.split(n).join('~');
  // Each sentence that says this land (not some other permanent) enters tapped.
  const sentences = text.split(/(?<=\.)\s+|\n/);
  let always = false, sometimes = false;
  for (const s of sentences) {
    if (!/(?:^|\s)(?:~|this land|it) enters(?: the battlefield)? tapped\b/i.test(s)) continue;
    if (/\bunless\b/i.test(s) || /^\s*if\b/i.test(s)) sometimes = true;
    else always = true;
  }
  // "As ~ enters, you may pay 2 life. If you don't, it enters tapped." reads as a plain "it enters tapped" otherwise.
  if (always && /\byou may (?:pay|reveal)\b[^.]*\.\s*if you don't/i.test(text)) { always = false; sometimes = true; }
  return always ? 'tapped' : sometimes ? 'maybe' : 'untapped';
}

/**
 * How many tapped lands the deck has, for steering: always-tapped lands count 1, sometimes-tapped ones
 * tuning.lands.untapped.maybeCounts, spell // land cards at their land value.
 */
export function tappedWeight(deck: Deck): number {
  const U = tuning.lands.untapped;
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    const e = c && landEntry(c);
    if (!e || e === 'untapped') continue;
    n += dc.qty * (e === 'tapped' ? 1 : U.maybeCounts) * (c!.isMdfcLand ? tuning.lands.mdfcLandValue : 1);
  }
  return n;
}

/** 0..1: how hard to lean toward untapped lands, from 0 at `startAt` tapped lands to 1 at `fullAt`. */
export function untappedPressure(tapped: number): number {
  const U = tuning.lands.untapped;
  if (!U.on) return 0;
  return Math.max(0, Math.min(1, (tapped - U.startAt) / Math.max(1e-9, U.fullAt - U.startAt)));
}

/** +1 for a land that's always untapped, down to -1 for one that's always tapped. */
export function untappedness(card: Card): number {
  const e = landEntry(card);
  if (!e) return 0;
  return e === 'untapped' ? 1 : e === 'tapped' ? -1 : 1 - 2 * tuning.lands.untapped.maybeCounts;
}

/** The Deck tab's count (Matt): lands that always enter tapped vs lands that can come in untapped (shocks count as untapped),
 *  plus how many spell // land MDFCs back the land count (they sit in their spell groups, a full land each). */
export function tappedSplit(deck: Pick<Deck, 'cards' | 'commanders'>): { tapped: number; untapped: number; mdfc: number } {
  let tapped = 0, untapped = 0, mdfc = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (c?.isMdfcLand && !deck.commanders.includes(dc.name)) mdfc += dc.qty;
    if (!c?.isLand) continue;
    if (landEntry(c) === 'tapped') tapped += dc.qty; else untapped += dc.qty;
  }
  return { tapped, untapped, mdfc };
}
