import { useState } from 'react';
import { useStore } from '../state/store';
import { useFeed, type FeedFilter } from './hooks';
import { SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { SpiceControl } from './Spice';

export function SwipeView({ filter, header }: { filter: FeedFilter; header?: React.ReactNode }) {
  const feed = useFeed(filter);
  const { swipe, undo, loading, loadMore } = useStore();
  const [details, setDetails] = useState(false);
  const cur = feed.current;
  const flags = cur ? feed.flagsFor(cur.card) : [];
  return (
    <div className="swipe-view">
      {header}
      <SwipeStack
        card={cur?.card}
        upcoming={feed.next.map((n) => n.card)}
        flags={flags}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => cur && swipe(cur.card.name, dir)}
        overlay={
          <div className="empty-note">
            {loading || 'Nothing left in this feed.'}
            {!loading && filter.kind !== 'lands' && <button className="btn ghost" onClick={() => loadMore()}>Find more</button>}
          </div>
        }
      />
      <div className="swipe-buttons">
        <button className="round small" onClick={undo} aria-label="Undo">↺</button>
        <button className="round" onClick={() => swipeVia('left')} aria-label="Skip" disabled={!cur}>✕</button>
        <button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!cur}>☆</button>
        <button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" disabled={!cur}>✓</button>
        <SpiceControl />
      </div>
      {details && cur && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={cur.card} scored={cur} flags={flags} />
        </Sheet>
      )}
    </div>
  );
}
