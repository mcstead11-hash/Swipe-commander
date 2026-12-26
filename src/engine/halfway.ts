import { tuning } from '../config/tuning';
import type { Card, Deck, DeckVision } from '../data/types';
import { cached } from '../data/cards';
import type { DeckStats } from './stats';
import { landTarget } from './stats';
import { deckThemes } from './analytics';
import { visionThemeGroups, themeFeaturesOf } from './direction';
import { chipKey } from './score';

/**
 * The halfway check-in (tuning.halfway): once per deck, when about half the spell slots are filled,
 * show what the deck leans toward so far so you can confirm or adjust the direction. Never blocks:
 * one tap closes it and it doesn't come back.
 */

/** Spells in the deck and the spell slots it has (100 minus commanders minus the land target). */
export function spellProgress(deck: Deck, stats: Pick<DeckStats, 'nonland' | 'avgMv' | 'pickedLands'>): { spells: number; slots: number } {
  const slots = Math.max(1, 100 - deck.commanders.length - landTarget(stats));
  return { spells: stats.nonland.length, slots };
}

/** Is the check-in due now? Building decks only, not shown before, between `at` and `skipPast` of the spells. */
export function halfwayDue(deck: Deck, stats: Pick<DeckStats, 'nonland' | 'avgMv' | 'pickedLands'>): boolean {
  const H = tuning.halfway;
  if (!H.on || deck.halfwayCheck || deck.mode !== 'build') return false;
  const { spells, slots } = spellProgress(deck, stats);
  const share = spells / slots;
  return share >= H.at && share < H.skipPast;
}

export interface HalfwayTheme {
  key: string;
  label: string;
  count: number; // spells in the deck with this theme
  features: string[]; // what turning it on adds to the vision
  on: boolean; // steering the feed now (a vision or goal theme)
  starred: boolean;
  inDeck: boolean; // one of the deck's top themes by its cards
}

/**
 * What the deck is about so far: its top themes from the cards in it, then any theme you chose that
 * the deck isn't showing yet (so "Tokens, 1 card" stands out). On = it steers the feed now.
 */
export function halfwayThemes(deck: Deck, lookup: (n: string) => Card | undefined = cached): HalfwayTheme[] {
  const H = tuning.halfway;
  const v: DeckVision = deck.vision || { picks: [], features: [] };
  const groups = new Map(visionThemeGroups(v).map((g) => [g.key, g]));
  const out: HalfwayTheme[] = [];
  for (const t of deckThemes(deck).slice(0, H.themes)) {
    const g = groups.get(t.key);
    const fs = new Set(g?.features || []);
    for (const c of t.cards) for (const f of themeFeaturesOf(c)) if (chipKey(f) === t.key) fs.add(f);
    out.push({ key: t.key, label: g?.label ?? t.label, count: t.count, features: [...fs], on: !!g?.on, starred: !!g?.starred, inDeck: true });
  }
  for (const g of groups.values()) {
    if (!g.on || out.some((t) => t.key === g.key)) continue;
    out.push({ key: g.key, label: g.label, count: themeCards(deck, g.key, lookup), features: g.features, on: true, starred: g.starred, inDeck: false });
  }
  return out;
}

/** Main-deck spells (commanders aside) with a theme. */
function themeCards(deck: Deck, key: string, lookup: (n: string) => Card | undefined): number {
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = lookup(dc.name);
    if (c && !c.isLand && themeFeaturesOf(c).some((f) => chipKey(f) === key)) n += dc.qty;
  }
  return n;
}

/** Themes you chose that still have few cards: worth a word, never a block. */
export const thinThemes = (ts: HalfwayTheme[]) => ts.filter((t) => t.on && t.count < tuning.halfway.thinBelow);
