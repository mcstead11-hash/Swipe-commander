import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import type { Combo } from '../sources/spellbook';

/**
 * Only 2-3 card combos (and only infinite ones, if configured). Every piece must be a named card:
 * a combo that also needs "a permanent castable for {C}" can't be confirmed from the list, so it's left out.
 */
export function relevantCombos(combos: Combo[]): Combo[] {
  return combos.filter((c) =>
    c.legal !== false && !c.templates &&
    c.cards.length >= 2 && c.cards.length <= tuning.combos.maxCards &&
    (!tuning.combos.infiniteOnly || c.produces.some((p) => /infinite/i.test(p))));
}

export const comboMode = (deck: Deck) => deck.comboMode ?? tuning.combos.default;

/** Card name -> combos it would complete with what's already in the deck (incl. commanders). */
export function comboPieces(almost: Combo[], deck: Deck): Map<string, Combo[]> {
  const have = new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)]);
  const out = new Map<string, Combo[]>();
  for (const combo of relevantCombos(almost)) {
    const missing = combo.cards.filter((n) => !have.has(n));
    if (missing.length !== 1) continue;
    out.set(missing[0], [...(out.get(missing[0]) || []), combo]);
  }
  return out;
}

/** Short badge text, e.g. "∞ with Kiki-Jiki + Zealous Conscripts". */
export function comboBadge(name: string, combos: Combo[] | undefined): string {
  if (!combos?.length) return '';
  const partners = combos[0].cards.filter((n) => n !== name);
  return `∞ with ${partners.join(' + ')}${combos.length > 1 ? ` (+${combos.length - 1} more)` : ''}`;
}
