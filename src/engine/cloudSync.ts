import type { Baseline, CardPackage, Deck, FavoriteDeck, Settings } from '../data/types';

/**
 * Pure helpers for account sync (state/account.ts does the network part).
 * Each deck is its own row, so a sync only sends decks edited since the last push.
 * Everything else (favorites, packages, baseline, settings) travels as one state blob.
 */

export interface DeckRow { id: string; data: Deck | null; updated_at: number; deleted_at: number | null; synced_at?: string }
export interface StateBlob { favorites: FavoriteDeck[]; packages: CardPackage[]; baseline?: Baseline; settings: Partial<Settings> }

/** Device-only settings that never go to the cloud: GitHub tokens and sync bookkeeping. */
const LOCAL_ONLY: (keyof Settings)[] = ['gistToken', 'gistId', 'lastSync'];

export function cloudSettings(s: Settings): Partial<Settings> {
  const out: Partial<Settings> = { ...s };
  for (const k of LOCAL_ONLY) delete out[k];
  return out;
}

/** Rows to upsert: decks edited after `since`, plus tombstones for decks deleted after it. */
export function changedDeckRows(decks: Deck[], deleted: Record<string, number> | undefined, since: number): DeckRow[] {
  const rows: DeckRow[] = decks.filter((d) => d.updatedAt > since).map((d) => ({ id: d.id, data: d, updated_at: d.updatedAt, deleted_at: null }));
  const live = new Set(decks.map((d) => d.id));
  for (const [id, at] of Object.entries(deleted || {})) {
    if (at > since && !live.has(id)) rows.push({ id, data: null, updated_at: at, deleted_at: at });
  }
  return rows;
}

/** Turn pulled rows + state into the snapshot shape mergeSnapshot already understands. */
export function rowsToSnapshot(rows: DeckRow[], state: { data: StateBlob; saved_at: number } | null) {
  const deletedDecks: Record<string, number> = { ...(state?.data.settings.deletedDecks || {}) };
  const decks: Deck[] = [];
  for (const r of rows) {
    if (r.deleted_at) deletedDecks[r.id] = Math.max(r.deleted_at, deletedDecks[r.id] || 0);
    else if (r.data) decks.push(r.data);
  }
  return {
    version: 1,
    savedAt: state?.saved_at ?? 0,
    decks,
    favorites: state?.data.favorites || [],
    packages: state?.data.packages || [],
    baseline: state?.data.baseline,
    settings: { ...(state?.data.settings || {}), deletedDecks } as Settings,
  };
}

/** Latest server stamp among pulled rows, so the next pull asks only for newer ones. */
export function latestStamp(rows: { synced_at?: string }[], prev?: string): string | undefined {
  let best = prev;
  for (const r of rows) if (r.synced_at && (!best || r.synced_at > best)) best = r.synced_at;
  return best;
}
