import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { steeringFeatures } from './roles';

/**
 * "More like this": how much a card resembles a card you marked 🎯.
 * Blends shared features (types, creature types, keywords, roles, themes)
 * with shared oracle-text phrases, so it catches mechanics no theme tag covers.
 */

const STOP = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'or', 'you', 'your', 'it', 'its', 'that', 'this', 'is', 'are', 'on', 'in', 'for', 'with', 'from', 'at', 'as', 'be', 'if', 'may', 'each', 'until', 'end', 'turn', 'card', 'cards', 'control', 'target', '~', '#']);

export function oracleText(card: Card): string {
  const first = card.name.split(' // ')[0];
  return card.oracle
    .replace(/\([^)]*\)/g, ' ') // reminder text
    .split(first).join('~')
    .replace(/\b(this (creature|artifact|enchantment|card))\b/gi, '~')
    .replace(/\{[^}]+\}/g, ' ')
    .replace(/[+-]?\d+\/[+-]?\d+|\b\d+\b|\bx\b/gi, '#')
    .toLowerCase()
    .replace(/[^a-z#~'\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  const hit = cache.get(card.name);
  if (hit && hit.name === card.name) return hit;
  const p = {
    name: card.name,
    features: new Set(steeringFeatures(card)),
    phrases: shingles(oracleText(card)),
  };
  cache.set(card.name, p);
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
  return Math.min(1, S.featureShare * feat + S.phraseShare * phr);
}

/** Best match among your 🎯 cards, and which one it was. */
export function lookingForMatch(card: Card, targets: Card[]): { value: number; target?: Card } {
  let best = 0, target: Card | undefined;
  for (const t of targets) {
    if (t.name === card.name) continue;
    const v = cardSimilarity(card, t);
    if (v > best) { best = v; target = t; }
  }
  return { value: best, target };
}

/** Short readable phrases that say what a card does (for "Steers toward" and searches). */
export function keyPhrases(card: Card, max = 3): string[] {
  const clauses = oracleText(card)
    .split(/[.;:\n•—]|, then |\bwhenever\b|\bwhen\b/)
    .map((c) => c.replace(/^[\s,]+|[\s,]+$/g, ''))
    .filter((c) => c.split(' ').length >= 2 && c.split(' ').length <= 9 && c !== '~' && !/^(flying|trample|haste|vigilance|reach|deathtouch|lifelink)\b/.test(c));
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
