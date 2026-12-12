import type { Card } from '../data/types';
import { isBasicLand } from './budget';

const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/**
 * How many copies of a card a Commander deck may run: basics and "any number of cards named …" have no cap,
 * "up to seven cards named Seven Dwarves" style cards cap at their number, everything else is a one-of.
 */
export function maxCopies(card: Card): number {
  if (isBasicLand(card)) return Infinity;
  const t = card.oracle || '';
  if (/any number of cards named/i.test(t)) return Infinity;
  const m = t.match(/up to (\w+) cards named/i);
  if (m) { const n = WORDS[m[1].toLowerCase()] ?? Number(m[1]); if (n > 1) return n; }
  return 1;
}

export const canHaveMany = (card: Card) => maxCopies(card) > 1;
