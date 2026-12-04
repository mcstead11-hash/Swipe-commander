import type { Card } from '../data/types';
import { definingThemes, themeLabel } from './themes';
import { chipKey, featureLabel } from './score';

/**
 * What the 🎯 sheet tells you about a card: its real themes (Proliferate), then any other Scryfall tags
 * it has (Removal), each idea named once. Oracle phrases still steer but aren't listed (they read as raw text).
 */
export function lookingForSummary(card: Card, otags: string[]): { themes: string[]; tags: string[] } {
  const keys = definingThemes(card);
  const seen = new Set<string>(keys);
  const tags: string[] = [];
  for (const t of otags) {
    const k = chipKey('otag:' + t);
    if (seen.has(k)) continue;
    seen.add(k);
    tags.push(featureLabel('otag:' + t));
  }
  return { themes: keys.map(themeLabel), tags };
}
