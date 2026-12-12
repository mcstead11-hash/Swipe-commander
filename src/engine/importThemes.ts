import { tuning } from '../config/tuning';
import type { Deck, DeckVision } from '../data/types';
import { deckThemes } from './analytics';
import { defaultThemesOn, themeFeaturesOf, type ThemeOption } from './direction';
import { chipKey } from './score';

/**
 * An imported deck to finish (Matt 2026-12-12): read its themes from the cards already in it and
 * make them the deck's vision chips, the same way the vision screen does: the strongest two on
 * (a third if nearly as strong), the rest offered greyed out. Nothing if the list shows no theme.
 */
export function importVision(deck: Deck): { vision: DeckVision; on: string[] } | undefined {
  const opts: ThemeOption[] = deckThemes(deck).slice(0, tuning.direction.themeOptions).map((t) => {
    const fs = new Set<string>();
    for (const c of t.cards) for (const f of themeFeaturesOf(c)) if (chipKey(f) === t.key) fs.add(f);
    return { key: t.key, label: t.label, features: [...fs], weight: t.count, starred: false };
  }).filter((o) => o.features.length);
  if (!opts.length) return undefined;
  const on = defaultThemesOn(opts);
  const v = deck.vision || { picks: [], features: [] };
  const pick = (want: boolean) => opts.filter((o) => on.has(o.key) === want);
  return {
    vision: {
      ...v,
      features: [...new Set([...v.features, ...pick(true).flatMap((o) => o.features)])],
      offThemes: [...new Set([...(v.offThemes || []), ...pick(false).flatMap((o) => o.features)])],
    },
    on: pick(true).map((o) => o.label),
  };
}
