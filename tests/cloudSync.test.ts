import { describe, expect, it } from 'vitest';
import { changedDeckRows, cloudSettings, latestStamp, rowsToSnapshot } from '../src/engine/cloudSync';
import { accounts, accountsOn } from '../src/config/accounts';
import type { Deck, Settings } from '../src/data/types';

const deck = (id: string, updatedAt: number) => ({ id, name: id, commanders: [], cards: [], updatedAt, createdAt: 0 } as unknown as Deck);

describe('account sync helpers', () => {
  it('first sync sends every local deck, later ones only edits and deletes', () => {
    const decks = [deck('a', 100), deck('b', 300)];
    expect(changedDeckRows(decks, {}, 0).map((r) => r.id)).toEqual(['a', 'b']);
    const rows = changedDeckRows(decks, { gone: 400, old: 50 }, 200);
    expect(rows.map((r) => r.id)).toEqual(['b', 'gone']);
    expect(rows[1]).toMatchObject({ data: null, deleted_at: 400 });
  });

  it('pulled tombstones become deletes the merge already honors', () => {
    const snap = rowsToSnapshot([
      { id: 'a', data: deck('a', 5), updated_at: 5, deleted_at: null },
      { id: 'x', data: null, updated_at: 9, deleted_at: 9 },
    ], null);
    expect(snap.decks.map((d) => d.id)).toEqual(['a']);
    expect(snap.settings.deletedDecks).toEqual({ x: 9 });
  });

  it('never sends GitHub tokens or sync bookkeeping up', () => {
    const s = { collectionOn: true, collection: [], globalAffinity: {}, pickCounts: {}, gistToken: 't', gistId: 'g', lastSync: 1, profileName: 'M' } as Settings;
    const out = cloudSettings(s);
    expect(out).not.toHaveProperty('gistToken');
    expect(out).not.toHaveProperty('gistId');
    expect(out).not.toHaveProperty('lastSync');
    expect(out.profileName).toBe('M');
  });

  it('keeps the newest server stamp', () => {
    expect(latestStamp([{ synced_at: '2026-12-12T10:00:00+00:00' }, { synced_at: '2026-12-12T11:00:00+00:00' }], '2026-12-12T09:00:00+00:00')).toBe('2026-12-12T11:00:00+00:00');
    expect(latestStamp([], 'p')).toBe('p');
  });

  it('stays hidden until a provider is set up, and holds no secret key', () => {
    const emailOff = { ...accounts.email, ready: false };
    expect(accountsOn({ ...accounts, email: emailOff, providers: accounts.providers.map((p) => ({ ...p, ready: false })) })).toBe(false);
    expect(accountsOn({ ...accounts, email: emailOff, providers: [{ id: 'google', label: 'Google', ready: true }] })).toBe(true);
    expect(accounts.key.startsWith('sb_publishable_')).toBe(true);
  });
});

describe('SwipeForge email accounts', () => {
  it('count as accounts being on, and need a real minimum password', () => {
    const none = accounts.providers.map((p) => ({ ...p, ready: false }));
    expect(accountsOn({ ...accounts, providers: none, email: { ...accounts.email, ready: true } })).toBe(true);
    expect(accountsOn({ ...accounts, providers: none, email: { ...accounts.email, ready: false } })).toBe(false);
    expect(accounts.email.minPassword).toBeGreaterThanOrEqual(8);
  });
});

import { squareCrop } from '../src/ui/avatarImage';
describe('profile photo crop', () => {
  it('takes the centered square', () => {
    expect(squareCrop(400, 300)).toEqual({ sx: 50, sy: 0, side: 300 });
    expect(squareCrop(300, 500)).toEqual({ sx: 0, sy: 100, side: 300 });
  });
});

import { logEvent, pendingEvents, clearEvents, deckContext } from '../src/engine/events';
describe('activity log', () => {
  it('carries deck context but no deck name or personal data', () => {
    clearEvents();
    const d = { id: 'd1', name: 'My Secret Deck', commanders: ['Atraxa'], cards: [{ name: 'Sol Ring', qty: 1, board: 'main' }], spice: 3, bracket: 3, mode: 'build' } as unknown as Deck;
    logEvent('swipe', d, { card: 'Sol Ring', data: { dir: 'right' } });
    const e = pendingEvents()[0];
    expect(e).toMatchObject({ kind: 'swipe', deck_id: 'd1', commander: 'Atraxa', card: 'Sol Ring' });
    expect(e.data).toMatchObject({ dir: 'right', spice: 3, bracket: 3, size: 2 });
    expect(JSON.stringify(e)).not.toContain('My Secret Deck');
    expect(deckContext(undefined)).toEqual({});
    clearEvents();
  });
});
