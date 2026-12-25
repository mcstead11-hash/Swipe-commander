import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { useStats } from './hooks';
import { cutOrder, overBy } from '../engine/cut';
import { peerIndex } from '../engine/quality';
import { scoreCard } from '../engine/score';
import { KeyHint, SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { Cap } from './SwipeView';
import { Loader } from './Loader';

/**
 * Cut mode: the deck is over 100, so the Swipe tab shows the deck's own cards, the ones most worth cutting
 * first (engine/cut.ts). Swipe left to cut (it goes to the Maybe Deck), right to keep. Back to normal at 100.
 */
export function CutView({ onOpenDeck, onDone }: { onOpenDeck?: () => void; onDone?: () => void }) {
  const { deck, stats } = useStats();
  const { pool, poolCards, baseline, settings, identity, cutCard, keepCard, undo, updateDeck, loading, loadProgress } = useStore();
  const [details, setDetails] = useState(false);
  const peers = useMemo(() => peerIndex(poolCards, pool), [poolCards, pool]);
  const order = useMemo(() => (deck && stats ? cutOrder(deck, stats, baseline, pool, peers, identity) : []), [deck, stats, baseline, pool, peers, identity]);
  // The card on screen stays until you decide on it, even when prices or tags arriving in the background reorder the
  // rest. Until the deck's play data is in, there's no fair order yet: wait for it rather than suggest a guess.
  const pin = useRef<string>();
  const pinned = pin.current ? order.find((p) => p.card.name === pin.current) : undefined;
  const cur = pinned ?? (loading ? undefined : order[0]);
  if (cur) pin.current = cur.card.name;
  // A new card on top closes any open details sheet.
  useEffect(() => setDetails(false), [cur?.card.name]);
  if (!deck || !stats) return null;
  const over = overBy(stats);
  // Upgrade's "Help Me Find Cuts": a full deck, no number to hit. Cut as many as you like, then refill.
  const free = !!onDone;
  const cutSoFar = Math.max(0, 100 - stats.size);
  const decide = (dir: string) => {
    if (!cur) return;
    pin.current = undefined;
    if (dir === 'left') cutCard(cur.card.name);
    else keepCard(cur.card.name);
  };
  const back = () => {
    const last = deck.history[deck.history.length - 1];
    pin.current = last?.kind === 'cut' || last?.kind === 'keep' ? last.name : undefined; // the card that comes back
    undo();
  };
  const full = cur && details ? scoreCard(cur.card, pool.get(cur.card.name), { deck, stats, baseline, settings, peers, identity }) : undefined;
  const scored = full && { ...full, reasons: [] }; // its grades, not the reasons it was once suggested
  return (
    <div className="swipe-view cut-view">
      <div className="swipe-top">
        {free ? <span className="cut-count"><b>{cutSoFar}</b> cut</span> : <span className="cut-count"><b>{over}</b> to cut</span>}
        {onOpenDeck && (
          <button className="deck-jump" onClick={onOpenDeck} title="Open your deck list">
            <span>📚 Deck</span><b>{stats.size}/100</b><span className="muted">›</span>
          </button>
        )}
      </div>
      <p className="cut-intro muted small">
        {free ? 'Suggested cuts first. Left cuts to your Maybe Deck, right keeps.' : 'You pick what goes. Suggested cuts come first: left cuts to your Maybe Deck, right keeps.'}
      </p>
      <SwipeStack
        idOf={(c) => `${c.name}:${order.find((p) => p.card.name === c.name)?.qty ?? 0}`} // the same basic comes back with one fewer copy: a fresh card, not the one that flew off
        card={cur?.card}
        upcoming={cur ? order.filter((p) => p !== cur).slice(0, 2).map((p) => p.card) : []}
        allowUp={false}
        labels={{ left: 'Cut', right: 'Keep' }}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => decide(dir)}
        onUndo={back}
        overlay={loading ? <Loader progress={loadProgress} what="cut feed" onRetry={() => void useStore.getState().openDeck()} /> :
          <div className="empty-note">
            {free ? 'That\'s the whole deck.' : `You kept everything that was left. Still ${over} over.`}
            <button className="btn ghost" onClick={() => updateDeck({ cutKept: undefined })}>Go Through Again</button>
            {onOpenDeck && !free && <button className="link" onClick={onOpenDeck}>Cut From the Deck List</button>}
          </div>
        }
      />
      {cur && (
        <div className="cut-why muted small" aria-live="polite">
          {cur.qty > 1 ? `${cur.qty} in the deck · ` : ''}{cur.why}
        </div>
      )}
      <div className="swipe-buttons">
        <Cap label="Cut"><button className="round" onClick={() => swipeVia('left')} aria-label="Cut" title="Cut it to the Maybe Deck (swipe left)" disabled={!cur}>✂</button></Cap>
        <Cap label="Undo"><button className="round small" onClick={back} aria-label="Undo" title="Undo">↺</button></Cap>
        <Cap label="Keep"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Keep" title="Keep it (swipe right)" disabled={!cur}>✓</button></Cap>
      </div>
      <KeyHint left="Cut" right="Keep" maybe={false} />
      {free && <button className="btn wide cut-done" disabled={!cutSoFar} onClick={onDone}>{cutSoFar ? `Done Cutting · Find ${cutSoFar} Replacement${cutSoFar > 1 ? 's' : ''}` : 'Cut a Card to Continue'}</button>}
      {details && cur && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={cur.card} scored={scored} actions={
            <>
              <div className="details-swipe">
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>✂ Cut</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right'); }}>✓ Keep</button>
              </div>
              <button className="btn ghost back-to-swipe" onClick={() => setDetails(false)}>Back to Cutting</button>
            </>
          } />
        </Sheet>
      )}
    </div>
  );
}
