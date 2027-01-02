import { useEffect, useRef } from 'react';
import type { Deck } from '../data/types';
import { linksItself } from '../engine/share';
import { useAccount } from '../state/account';

/**
 * A deck's link, kept ready while the deck is open (Matt 2027-01-02): people share by copying the address bar, so an
 * open deck gets a link without tapping Share (which decks: `linksItself`), and App puts it in the address. Edits are
 * sent after a pause and when you leave, so the link shows the deck as it is. Nothing lists these links: only
 * someone given the address can open the deck.
 */
const KEY = 'sf-shared-at';
/** Long enough that swiping along doesn't send every card. */
const PAUSE_MS = 4000;
/** A deck with no link yet: soon after it opens, since the address may be copied right away. */
const FIRST_MS = 300;
const read = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export function noteShared(deckId: string, at = Date.now()) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [deckId]: at })); } catch { /* private mode */ }
}

/** What was last sent this visit, so a skip or a setting that changes nothing in the link isn't sent again. */
const sent = new Map<string, string>();

async function send(deckId: string): Promise<void> {
  try {
    const [{ shareSnapshot, shareThemes }, { publishShare, unpublishShare }, { useStore }, { getCards }] = await Promise.all([
      import('../engine/share'), import('../state/account'), import('../state/store'), import('../data/cards'),
    ]);
    const find = () => useStore.getState().decks.find((d) => d.id === deckId);
    const wanted = (d?: Deck): d is Deck => !!d && !d.linkOff && (!!d.shareId || linksItself(d));
    let cur = find();
    if (!wanted(cur)) return;
    if (cur.shareId && (read()[deckId] ?? 0) >= cur.updatedAt) return; // no edits since the last time
    await getCards([...cur.commanders, ...cur.cards.map((c) => c.name)]).catch(() => undefined); // the top themes are read off the cards
    cur = find();
    if (!wanted(cur)) return;
    const at = Date.now();
    const snap = shareSnapshot(cur, shareThemes(cur)), says = JSON.stringify(snap);
    if (!cur.shareId || sent.get(deckId) !== says) {
      const id = await publishShare(deckId, snap);
      const now = find();
      // Stop Sharing (or, for a brand-new link, Private) was turned on while it was on its way.
      if (now && (now.linkOff || (!now.shareId && now.private))) { await unpublishShare(deckId); return; }
      if (now && now.shareId !== id) useStore.getState().updateDeck({ shareId: id }, deckId);
      sent.set(deckId, says);
    }
    noteShared(deckId, at);
  } catch { /* offline: on the next edit or visit */ }
}

export function useDeckLink(deck: Deck | undefined) {
  const online = useAccount((s) => s.status === 'signedIn' || s.status === 'guest'); // has an account to keep the link under
  const wants = !!deck && (!!deck.shareId || linksItself(deck));
  const first = !deck?.shareId;
  useEffect(() => {
    if (!online || !wants) return;
    const t = setTimeout(() => void send(deck!.id), first ? FIRST_MS : PAUSE_MS);
    return () => clearTimeout(t);
  }, [online, wants, first, deck?.id, deck?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useRef<Deck>();
  useEffect(() => {
    const prev = last.current;
    last.current = deck;
    if (prev?.shareId && prev.id !== deck?.id) void send(prev.id);
  }, [deck?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}
