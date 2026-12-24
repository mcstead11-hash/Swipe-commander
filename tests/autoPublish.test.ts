import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckCard } from '../src/data/types';
import { deck } from './fixtures';

// Finished decks publish themselves, unless Private (Matt 2026-12-24).
const calls: string[] = [];
let onPublish: (listed: boolean) => void = () => undefined;
let failing = false;
const account = { status: 'signedIn', user: { id: 'u1', username: 'matt' } as { id: string; username?: string }, syncedAt: 1 };
vi.mock('../src/state/account', () => ({
  useAccount: Object.assign(() => undefined, { getState: () => account }),
  publishShare: async () => { if (failing) throw new Error('offline'); calls.push('share'); return 'abcDEF12'; },
  publishDeck: async (_: string, listed: boolean) => { if (failing) throw new Error('offline'); calls.push(listed ? 'list' : 'unlist'); onPublish(listed); },
}));
vi.mock('../src/ui/Share', () => ({ shareThemes: () => ['Tokens'] }));
vi.mock('../src/data/cards', async (orig) => ({ ...(await orig<object>()), getCards: async () => new Map() }));

const { builtHere, publishesOnFinish, setWaiting, showsPrivate, waitingDecks } = await import('../src/engine/autoPublish');
const { runWaiting, setPrivate } = await import('../src/ui/autoPublish');
const { useStore } = await import('../src/state/store');

const main = (qty: number, addedBy: DeckCard['addedBy'], name = addedBy as string): DeckCard => ({ name, qty, board: 'main', addedBy });
const done = (extra = {}) => deck({ id: 'd1', commanders: ['Boss'], cards: [main(99, 'swipe')], ...extra });
const cur = () => useStore.getState().decks.find((d) => d.id === 'd1');
const wait = (shown = true, uid = 'u1') => setWaiting('d1', { uid, what: 'publish', shown });

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) });
  calls.length = 0; failing = false; onPublish = () => undefined;
  useStore.setState({ decks: [done()], currentDeckId: undefined });
});
afterEach(() => vi.unstubAllGlobals());

describe('which decks publish', () => {
  it('ones built here, not imported or forked lists, private or already published ones', () => {
    expect(publishesOnFinish(done())).toBe(true);
    expect(builtHere({ cards: [main(70, 'import'), main(29, 'swipe')] })).toBe(false);
    expect(builtHere({ cards: [main(30, 'import'), main(69, 'swipe')] })).toBe(true);
    expect(publishesOnFinish(done({ private: true }))).toBe(false);
    expect(publishesOnFinish(done({ published: true }))).toBe(false);
  });
  it('the Private switch tells the truth about decks finished before this', () => {
    expect(showsPrivate(done(), 100)).toBe(true);
    expect(showsPrivate(done(), 60)).toBe(false);
    expect(showsPrivate(done({ published: true }), 100)).toBe(false);
    expect(showsPrivate(done({ revealSeen: 1 }), 100, true)).toBe(false);
  });
});

describe('publishing', () => {
  it('goes in Browse once its heads-up was shown', async () => {
    wait(false); await runWaiting();
    expect(calls).toEqual([]);
    wait(); await runWaiting();
    expect(calls).toEqual(['share', 'list']);
    expect(cur()).toMatchObject({ published: true, shareId: 'abcDEF12' });
    expect(waitingDecks()).toEqual({});
  });
  it('never a private deck, or one waiting under another account', async () => {
    wait(); await setPrivate(cur()!, true); await runWaiting();
    wait(true, 'someone-else'); await runWaiting();
    expect(calls).toEqual([]);
  });
  it('comes back out when made private while it is being sent', async () => {
    onPublish = (listed) => { if (listed) useStore.getState().updateDeck({ private: true }, 'd1'); };
    wait(); await runWaiting();
    expect(calls).toEqual(['share', 'list', 'unlist']);
    expect(cur()?.published).toBeFalsy();
  });
  it('waits when offline', async () => {
    failing = true; wait(); await runWaiting();
    expect(cur()?.published).toBeFalsy();
    failing = false; await runWaiting();
    expect(cur()?.published).toBe(true);
  });
  it('says so when a public deck could not be taken down', async () => {
    useStore.setState({ decks: [done({ published: true, shareId: 'abcDEF12' })] });
    failing = true;
    await expect(setPrivate(cur()!, true)).rejects.toThrow();
    expect(cur()).toMatchObject({ published: true });
    expect(cur()?.private).toBeFalsy();
    failing = false; await setPrivate(cur()!, true);
    expect(cur()?.published).toBeFalsy();
  });
  it('a deleted deck leaves Browse', async () => {
    useStore.setState({ decks: [done({ published: true, shareId: 'abcDEF12' })] });
    useStore.getState().deleteDeck('d1');
    await vi.waitFor(() => expect(calls).toEqual(['unlist']));
    await vi.waitFor(() => expect(waitingDecks()).toEqual({}));
  });
});
