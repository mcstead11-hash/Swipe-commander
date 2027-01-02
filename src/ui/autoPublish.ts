import { useEffect } from 'react';
import type { Deck } from '../data/types';
import { getCards } from '../data/cards';
import { shareSnapshot, shareThemes } from '../engine/share';
import { setWaiting, waitingDecks } from '../engine/autoPublish';
import { readMyShare } from '../engine/publicDecks';
import { useStore } from '../state/store';
import { publishDeck, publishShare, useAccount } from '../state/account';
import { noteShared } from './reshare';

/** The network side of auto-publish and the Private switch (rules in engine/autoPublish.ts). */

const find = (id: string) => useStore.getState().decks.find((d) => d.id === id);
const patch = (id: string, p: Partial<Deck>) => useStore.getState().updateDeck(p, id);
const count = (d: Deck) => d.commanders.length + d.cards.filter((c) => c.board === 'main' && !d.commanders.includes(c.name)).reduce((n, c) => n + c.qty, 0);

/** The account can publish: signed in for real, with a username. */
export const useBuilder = () => useAccount((s) => (s.status === 'signedIn' && s.user?.username ? s.user : undefined));

/** Signed in for real, with or without a username. */
export const useMember = () => useAccount((s) => (s.status === 'signedIn' ? s.user : undefined));

/** Take a deck out of Browse. Its share link, primer and likes stay. */
async function unlist(id: string) {
  try { await publishDeck(id, false); } catch (e) { if (!/not shared/.test(String(e))) throw e; }
}

/** Put a deck in Browse now. If it's made private or deleted on the way, it comes straight back out. */
export async function publishNow(id: string): Promise<void> {
  const gone = () => { const d = find(id); return !d || !!d.private; };
  const deck = find(id);
  if (!deck || gone()) return;
  await getCards([...deck.commanders, ...deck.cards.map((c) => c.name)]); // top themes read from the cards
  if (gone()) return;
  const cur = find(id)!;
  const shareId = await publishShare(id, shareSnapshot(cur, shareThemes(cur)));
  if (find(id)) patch(id, cur.linkOff ? { shareId, linkOff: undefined } : { shareId });
  if (gone()) return;
  const got = readMyShare(await publishDeck(id, true));
  if (gone()) { await unlist(id); return; }
  patch(id, { published: got?.listed === false ? undefined : true }); // false: SwipeForge took it down
  noteShared(id);
}

/** Finished decks that aren't in Browse and weren't set to Private: what Publish All sends. */
export const finishedUnpublished = (decks: Deck[]) => decks.filter((d) => !d.published && !d.private && count(d) === 100);
export async function publishAll() {
  for (const d of finishedUnpublished(useStore.getState().decks)) await publishNow(d.id);
}

let running: Promise<void> | undefined;
/** Work through the waiting list. Anything that can't reach the server stays on it for next time. */
export function runWaiting(): Promise<void> {
  running ??= (async () => {
    for (const [id, w] of Object.entries(waitingDecks())) {
      if (w.uid !== useAccount.getState().user?.id) continue;
      try {
        if (w.what === 'unlist') { await unlist(id); setWaiting(id, undefined); continue; }
        const d = find(id);
        if (!d || d.private || d.published) { setWaiting(id, undefined); continue; }
        if (!w.shown || count(d) !== 100) continue;
        await publishNow(id);
        // Deleted meanwhile: the list now holds its "unlist", which must stay.
        if (waitingDecks()[id]?.what === 'publish') setWaiting(id, undefined);
      } catch { /* offline: next time */ }
    }
  })().finally(() => { running = undefined; });
  return running;
}

/** A deck whose delete was undone: call off taking it out of Browse, or put it back if that already happened. */
export async function relist(id: string) {
  setWaiting(id, undefined);
  await running;
  const deck = find(id);
  if (!deck?.published) return;
  try { await publishNow(id); } catch {
    const uid = useAccount.getState().user?.id;
    patch(id, { published: undefined });
    if (uid) setWaiting(id, { uid, what: 'publish', shown: true });
  }
}

/** Runs the waiting list when the reveal closes, on start-up and when the connection returns; only once synced, so a Private set elsewhere counts. */
export function useAutoPublish(hold: boolean, online: boolean) {
  const uid = useBuilder()?.id;
  const synced = useAccount((s) => !!s.syncedAt);
  useEffect(() => { if (!hold && uid && synced && online) void runWaiting(); }, [hold, uid, synced, online]);
}

/** The Private switch. Throws when a published deck couldn't be taken down, leaving it marked public. */
export async function setPrivate(deck: Deck, on: boolean) {
  if (!on) { patch(deck.id, { private: undefined }); return; }
  patch(deck.id, { private: true });
  if (!deck.published && !(deck.shareId && useAccount.getState().status === 'signedIn')) return;
  try {
    await unlist(deck.id);
    patch(deck.id, { published: undefined });
  } catch (e) {
    if (deck.published) patch(deck.id, { private: undefined });
    throw e;
  }
}
