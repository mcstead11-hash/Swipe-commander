import { Icon } from './Icons';
import { useEffect, useRef, useState } from 'react';
import { useDeck, useStore } from '../state/store';
import { finishOfferDue } from '../engine/finishOffer';
import { useStats } from './hooks';
import { lazyNamed, Lazy } from './lazy';
import { Sheet } from './Sheets';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');

/** Offers Finish My Deck once when picks dry up, right after a swipe. `paused`: something else is open. */
export function FinishOffer({ paused }: { paused?: boolean }) {
  const deck = useDeck();
  const { stats } = useStats();
  const loading = useStore((s) => s.loading);
  const updateDeck = useStore((s) => s.updateDeck);
  const [open, setOpen] = useState<'offer' | 'finish'>();
  // Only a swipe made here brings it up, not opening a deck you left mid-run.
  const from = useRef({ id: deck?.id, swipes: deck?.swipeCount ?? 0 });
  if (from.current.id !== deck?.id) from.current = { id: deck?.id, swipes: deck?.swipeCount ?? 0 };
  const due = !!deck && !!stats && !paused && !loading && (deck.swipeCount ?? 0) > from.current.swipes && finishOfferDue(deck, stats);
  useEffect(() => {
    if (!due) return;
    setOpen('offer');
    updateDeck({ finishOffer: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due]);
  if (!open || !stats) return null;
  const close = () => setOpen(undefined);
  if (open === 'finish') return <Lazy quiet><FinishSheet onClose={close} /></Lazy>;
  return (
    <Sheet onClose={close} title="Skipping a Lot?">
      <div className="halfway">
        <p>Finish My Deck can fill the last {100 - stats.size}. You review every card first.</p>
        <div className="halfway-actions">
          <button className="btn with-icon" onClick={() => setOpen('finish')}><Icon name="spark" size={18} /> Finish My Deck</button>
          <button className="btn ghost" onClick={close}>Keep Swiping</button>
        </div>
      </div>
    </Sheet>
  );
}
