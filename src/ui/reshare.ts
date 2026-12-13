import { useEffect, useRef } from 'react';
import type { Deck } from '../data/types';

/**
 * Shared decks stay up to date as you edit: when you leave a shared deck (Home, another screen or
 * another deck) after changing it, its share is sent again in the background. The cards are loaded
 * at that point, so the top themes come out right.
 */
const KEY = 'sf-shared-at';
const read = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export function noteShared(deckId: string, at = Date.now()) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [deckId]: at })); } catch { /* private mode */ }
}

export function useReshareOnLeave(deck: Deck | undefined) {
  const last = useRef<Deck>();
  useEffect(() => {
    const prev = last.current;
    last.current = deck;
    if (!prev?.shareId || prev.id === deck?.id) return;
    void (async () => {
      try {
        const [{ shareSnapshot }, { shareThemes }, { publishShare }, { useStore }] = await Promise.all([
          import('../engine/share'), import('./Share'), import('../state/account'), import('../state/store'),
        ]);
        const cur = useStore.getState().decks.find((d) => d.id === prev.id);
        if (!cur?.shareId) return; // stopped sharing or deleted meanwhile
        if ((read()[cur.id] ?? 0) >= cur.updatedAt) return; // no edits since the last share
        await publishShare(cur.id, shareSnapshot(cur, shareThemes(cur)));
        noteShared(cur.id);
      } catch { /* offline: next time */ }
    })();
  }, [deck?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}
