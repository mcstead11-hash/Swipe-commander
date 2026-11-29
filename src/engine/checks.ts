import { tuning } from '../config/tuning';
import type { Card, Settings } from '../data/types';
import { rolesOf, spellText } from './roles';
import type { DeckStats } from './stats';

/* Guided mode checks (tuning.checks): win conditions, answers to indestructible threats and lands,
 * graveyard hate. Notes only: they never block a card. */

export interface CheckRow { key: string; label: string; hint: string; want: number; count: number; ok: boolean; cards: Card[] }

const compiled = tuning.checks.list.map((c) => ({ ...c, res: c.patterns.map((p) => new RegExp(p, 'i')) }));

/** Guided mode is on unless you turned it off. */
export const guidedOn = (settings?: Pick<Settings, 'guided'>) => settings?.guided !== false;

/** Which checks a card helps pass. */
export function checksOf(card: Card): string[] {
  if (card.isLand && !/\/\//.test(card.oracle)) return compiled.filter((c) => c.key === 'landAnswer' && c.res.some((re) => re.test(card.oracle))).map((c) => c.key);
  const text = spellText(card).replace(/\([^)]*\)/g, '');
  const roles = rolesOf(card);
  return compiled.filter((c) => (c.role ? roles.includes(c.role) : c.res.some((re) => re.test(text)))).map((c) => c.key);
}

/** The deck's checks, from its main-deck cards (lands too: Field of Ruin answers a land). */
export function deckChecks(cards: Card[]): CheckRow[] {
  return compiled.map((c) => {
    const hits = cards.filter((x) => checksOf(x).includes(c.key));
    return { key: c.key, label: c.label, hint: c.hint, want: c.want, count: hits.length, ok: hits.length >= c.want, cards: hits };
  });
}

const failedCache = new WeakMap<DeckStats, Set<string>>();
/** Failed checks worth nudging toward: Guided mode on and the deck far enough along (cached per stats). */
export function failedChecks(stats: DeckStats, settings: Pick<Settings, 'guided'> | undefined, deckCards: () => Card[]): Set<string> {
  if (!guidedOn(settings) || stats.nonland.length < tuning.checks.fromSpells) return new Set();
  let hit = failedCache.get(stats);
  if (!hit) {
    hit = new Set(deckChecks(deckCards()).filter((r) => !r.ok).map((r) => r.key));
    failedCache.set(stats, hit);
  }
  return hit;
}
