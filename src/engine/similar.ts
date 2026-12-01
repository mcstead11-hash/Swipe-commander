import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { steeringFeatures, otagsOf, indexStamp } from './roles';
import { isWeakOtag } from './themes';

/**
 * "More like this": how much a card resembles a card you marked 🎯.
 * Blends shared features (types, creature types, keywords, roles, themes)
 * with shared oracle-text phrases, so it catches mechanics no theme tag covers.
 */

const STOP = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'or', 'you', 'your', 'it', 'its', 'that', 'this', 'is', 'are', 'on', 'in', 'for', 'with', 'from', 'at', 'as', 'be', 'if', 'may', 'each', 'until', 'end', 'turn', 'card', 'cards', 'control', 'target', '~', '#']);

function prep(card: Card): string {
  let t = card.oracle.replace(/\([^)]*\)/g, ' '); // reminder text
  for (const face of card.name.split(' // ')) t = t.split(face).join('~');
  return t.replace(/\b(this (creature|artifact|enchantment|card|saga))\b/gi, '~');
}

function clean(t: string): string {
  return t
    .replace(/\{[^}]+\}/g, ' ')
    .replace(/[+-]?\d+\/[+-]?\d+|\b\d+\b|\bx\b/gi, '#')
    .toLowerCase()
    .replace(/[^a-z#~'\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function oracleText(card: Card): string {
  return clean(prep(card));
}

function shingles(text: string, n = 3): Set<string> {
  const w = text.split(' ').filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) {
    const g = w.slice(i, i + n);
    if (g.filter((x) => !STOP.has(x)).length >= 1) out.add(g.join(' '));
  }
  return out;
}

export interface Profile { name: string; features: Set<string>; phrases: Set<string> }
const cache = new Map<string, Profile>();

export function profile(card: Card): Profile {
  const key = card.name + '#' + otagsOf(card).length;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = {
    name: card.name,
    features: new Set(steeringFeatures(card)),
    phrases: shingles(oracleText(card)),
  };
  cache.set(key, p);
  return p;
}

function jaccard(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
}

/** 0..1. Phrase overlap is measured against the smaller text so short cards can still match. */
export function cardSimilarity(a: Card, b: Card): number {
  const A = profile(a), B = profile(b);
  const feat = jaccard(A.features, B.features);
  let shared = 0;
  for (const x of A.phrases) if (B.phrases.has(x)) shared++;
  const phr = A.phrases.size && B.phrases.size ? Math.min(1, shared / Math.min(A.phrases.size, B.phrases.size) * 1.5) : 0;
  const S = tuning.lookingFor;
  const base = Math.min(1, S.featureShare * feat + S.phraseShare * phr);
  const tb = otagsOf(b);
  if (!tb.length) return base;
  const ta = new Set(otagsOf(a));
  // Broad tags (death-trigger) say little about what a card does: they count for less, and a card with
  // only one or two tags can't be "like" another on a single shared tag.
  const wt = (t: string) => (isWeakOtag(t) ? S.weakOtagWeight : 1);
  const sharedTags = tb.filter((t) => ta.has(t)).reduce((x, t) => x + wt(t), 0);
  const tagShare = sharedTags / Math.max(S.otagMinWeight, tb.reduce((x, t) => x + wt(t), 0));
  return Math.min(1, S.otagShare * Math.min(1, tagShare * 2) + (1 - S.otagShare) * base);
}

/** Best match among your 🎯 cards, and which one it was. */
/** Similarity of a card to each 🎯 target, remembered (cards and targets don't change between swipes). */
const simCache = new WeakMap<Card, { v: number; m: Map<Card, number> }>();
function similarityCached(card: Card, t: Card) {
  const stamp = indexStamp(); // otags arriving changes similarity: start over
  let e = simCache.get(card);
  if (!e || e.v !== stamp) simCache.set(card, (e = { v: stamp, m: new Map() }));
  const m = e.m;
  let v = m.get(t);
  if (v === undefined) m.set(t, (v = cardSimilarity(card, t)));
  return v;
}

export function lookingForMatch(card: Card, targets: Card[]): { value: number; target?: Card } {
  let best = 0, target: Card | undefined;
  for (const t of targets) {
    if (t.name === card.name) continue;
    const v = similarityCached(card, t);
    if (v > best) { best = v; target = t; }
  }
  return { value: best, target };
}

/** Short readable phrases that say what a card does (for "Steers toward" and searches). */
export function keyPhrases(card: Card, max = 3): string[] {
  const clauses = prep(card)
    .split(/[.;:\n•—]|\/\/|, then |\bwhenever\b|\bwhen\b|\bif you do\b/i)
    .map(clean)
    .map((c) => c.replace(/^(~ )?(enters|attacks)( the battlefield)?\s*,?\s*/, '').replace(/^[\s,]+|[\s,]+$/g, ''))
    .filter((c) => c.split(' ').length >= 3 && c.split(' ').length <= 16 && !/^(i|ii|iii|iv)( |$)/.test(c));
  return [...new Set(clauses)].slice(0, max);
}

/** A Scryfall o:"..." query for one key phrase: its most specific 2-3 word run. */
export function phraseQuery(phrase: string): string | null {
  const w = phrase.split(' ').filter((x) => !['~', '#'].includes(x));
  let best: string[] | null = null, bestScore = 0;
  for (let n = 3; n >= 2; n--) {
    for (let i = 0; i + n <= w.length; i++) {
      const g = w.slice(i, i + n);
      const score = g.filter((x) => !STOP.has(x)).length + n * 0.1;
      if (score > bestScore && g.filter((x) => !STOP.has(x)).length >= 2) { best = g; bestScore = score; }
    }
  }
  return best ? `o:"${best.join(' ')}"` : null;
}
