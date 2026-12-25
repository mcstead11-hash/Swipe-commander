import { useStore } from './store';
import type { CardPackage, Deck, FavoriteDeck } from '../data/types';
import { carrySaved, newerPackage, SAVED_ID } from '../engine/lists';
import { untouched } from '../config/templates';
import { mergeRejected } from '../engine/rejected';

/**
 * Desktop sync through a private GitHub Gist. Your phone and desktop both
 * push/pull one JSON file. Decks merge by last-edited time.
 * Also supports a plain backup file download/upload.
 */

const FILE = 'swipe-commander.json';

function snapshot() {
  const { decks, favorites, packages, baseline, settings } = useStore.getState();
  const { gistToken: _t, gistId: _g, ...safeSettings } = settings;
  return { version: 1, savedAt: Date.now(), decks, favorites, packages, baseline, settings: safeSettings };
}

export type Snap = ReturnType<typeof snapshot>;

function mergeById<T extends { id: string }>(a: T[], b: T[], newer: (x: T, y: T) => T): T[] {
  const m = new Map(a.map((x) => [x.id, x]));
  for (const y of b) m.set(y.id, m.has(y.id) ? newer(m.get(y.id)!, y) : y);
  return [...m.values()];
}

/**
 * Merge another copy (gist, backup file or account) into this device.
 * how.settingsNewer: whether the remote settings win (default: remote saved after our last gist sync).
 * how.stamp: false leaves lastSync alone (account sync keeps its own bookkeeping).
 * Returns true when this device's Saved list has cards the other copy's doesn't, so it needs a push.
 */
export function mergeSnapshot(remote: Snap, how: { settingsNewer?: boolean; stamp?: boolean } = {}) {
  const s = useStore.getState();
  // Deletes on either device win over older copies of that deck.
  const deletedDecks: Record<string, number> = { ...(remote.settings?.deletedDecks || {}) };
  for (const [id, at] of Object.entries(s.settings.deletedDecks || {})) deletedDecks[id] = Math.max(at, deletedDecks[id] || 0);
  const decks = mergeById<Deck>(s.decks, remote.decks || [], (x, y) => (y.updatedAt > x.updatedAt ? y : x))
    .filter((d) => !(deletedDecks[d.id] && d.updatedAt <= deletedDecks[d.id]))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const favorites = mergeById<FavoriteDeck>(s.favorites, remote.favorites || [], (x) => x);
  // A fresh device starts with the ready-made lists. Someone who already has an account keeps their own, not those.
  const theirs = new Set((remote.packages || []).map((p) => p.id));
  const mine = remote.savedAt ? s.packages.filter((p) => theirs.has(p.id) || !untouched(p)) : s.packages;
  const newerRemote = how.settingsNewer ?? remote.savedAt > (s.settings.lastSync || 0);
  // A device that hasn't updated yet still keeps Free Swipe's saved cards in settings: they go on the Saved list.
  const packages = carrySaved(mergeById<CardPackage>(mine, remote.packages || [], newerPackage), newerRemote ? remote.settings?.freeSaved : undefined);
  s.replaceAll({
    decks,
    favorites,
    packages,
    baseline: newerRemote && remote.baseline ? remote.baseline : s.baseline,
    settings: {
      ...s.settings,
      ...(newerRemote ? remote.settings : {}),
      freeSaved: undefined,
      deletedDecks,
      rejected: mergeRejected(s.settings.rejected, remote.settings?.rejected),
      gistId: s.settings.gistId,
      gistToken: s.settings.gistToken,
      lastSync: how.stamp === false ? s.settings.lastSync : Date.now(),
    },
  });
  const onList = new Set(remote.packages?.find((p) => p.id === SAVED_ID)?.cards);
  return !!packages.find((p) => p.id === SAVED_ID)?.cards.some((n) => !onList.has(n));
}

async function gh(path: string, token: string, init?: RequestInit) {
  const res = await fetch('https://api.github.com' + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);
  return res.json();
}

/** Pull, merge, then push. Creates the gist on first sync. */
export async function syncNow(): Promise<string> {
  const { settings, updateSettings } = useStore.getState();
  const token = settings.gistToken;
  if (!token) return 'Add a GitHub token first.';
  let gistId = settings.gistId;
  if (gistId) {
    const g = await gh(`/gists/${gistId}`, token);
    const file = g.files?.[FILE];
    if (file) {
      const content = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
      mergeSnapshot(JSON.parse(content));
    }
  }
  const body = { description: 'Swipe Commander sync', public: false, files: { [FILE]: { content: JSON.stringify(snapshot()) } } };
  if (gistId) await gh(`/gists/${gistId}`, token, { method: 'PATCH', body: JSON.stringify(body) });
  else gistId = (await gh('/gists', token, { method: 'POST', body: JSON.stringify(body) })).id;
  updateSettings({ gistId, lastSync: Date.now() });
  return 'Synced.';
}

export function downloadBackup() {
  const blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `swipe-commander-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

export async function restoreBackup(file: File) {
  mergeSnapshot(JSON.parse(await file.text()));
}
