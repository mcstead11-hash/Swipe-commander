import { useCallback, useEffect, useState } from 'react';
import type { Deck } from '../data/types';
import { tokenMakers, tokensFor, type DeckToken, type DeckTokens } from '../data/tokens';
import { Pic } from './picture';
import { Sheet } from './Sheets';

/** A deck's tokens: null while loading. `retry` asks again after a failed or stuck load. */
export function useDeckTokens(deck: Deck | null | undefined, background = false): [DeckTokens | null, () => void] {
  const key = deck ? tokenMakers(deck).join('|') : '';
  const [got, setGot] = useState<DeckTokens | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!key) return;
    let live = true;
    tokensFor(key.split('|'), { background }).then((t) => { if (live) setGot(t); }).catch(() => { if (live) setGot({ tokens: [], start: {}, ok: false }); });
    return () => { live = false; };
  }, [key, background, round]);
  return [got, useCallback(() => { setGot(null); setRound((r) => r + 1); }, [])];
}

/** "2/2", or nothing for tokens without power and toughness. */
export const tokenSize = (t: DeckToken) => (t.card.power != null && t.card.toughness != null ? `${t.card.power}/${t.card.toughness}` : '');

/** Deck tab: the tokens this deck makes, so you know what to bring. Shows nothing when there are none. */
export function TokenStrip({ deck }: { deck: Deck }) {
  const [got] = useDeckTokens(deck, true);
  const [open, setOpen] = useState<string | null>(null);
  if (!got?.tokens.length) return null;
  const shown = got.tokens.find((t) => t.id === open);
  return (
    <section className="deck-group token-group">
      <h3 className="group-head"><span>Tokens</span><span className="group-count">{got.tokens.length}</span></h3>
      <div className="token-strip">
        {got.tokens.map((t) => (
          <button key={t.id} className="token-tile" onClick={() => setOpen(t.id)} aria-label={`${t.card.name} token ${tokenSize(t)}`.trim()}>
            <Pic src={t.card.images[0]} alt="" loading="lazy" decoding="async" draggable={false} fallback={<span className="sc-fallback">{t.card.name} {tokenSize(t)}</span>} />
          </button>
        ))}
      </div>
      {shown && (
        <Sheet onClose={() => setOpen(null)} title={shown.card.name}>
          <div className="token-big"><Pic src={shown.card.images[0]} alt={shown.card.name} fallback={<p>{shown.card.typeLine} {tokenSize(shown)}<br />{shown.card.oracle}</p>} /></div>
          <p className="token-by"><span className="muted">Made by</span> {shown.makers.join(', ')}</p>
        </Sheet>
      )}
    </section>
  );
}
