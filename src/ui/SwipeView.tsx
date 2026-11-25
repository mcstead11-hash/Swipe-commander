import { useState } from 'react';
import { Loader } from './Loader';
import { useStore } from '../state/store';
import { useFeed, type FeedFilter } from './hooks';
import { SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { SpiceControl } from './Spice';
import { LookingForSheet } from './LookingFor';

export function SwipeView({ filter, header }: { filter: FeedFilter; header?: React.ReactNode }) {
  const feed = useFeed(filter);
  const { swipe, undo, loading, loadMore, superLike } = useStore();
  const [lookingFor, setLookingFor] = useState(false);
  const [details, setDetails] = useState(false);
  const cur = feed.current;
  const flags = cur ? feed.flagsFor(cur.card) : [];
  const comboText = cur ? feed.comboFor(cur.card) : '';
  // One pill when a combo also trips the bracket: "⚠ ∞ with X"
  const merged = !!comboText && flags.includes('Two-card combo');
  const pillFlags = merged ? flags.filter((f) => f !== 'Two-card combo') : flags;
  const combo = merged ? '⚠ ' + comboText : comboText;
  return (
    <div className="swipe-view">
      {header}
      <SwipeStack
        card={cur?.card}
        upcoming={feed.next.map((n) => n.card)}
        flags={pillFlags}
        combo={combo}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => cur && swipe(cur.card.name, dir)}
        overlay={
          loading ? <Loader /> : <div className="empty-note">
            {'Nothing left in this feed.'}
            {!loading && filter.kind !== 'lands' && <button className="btn ghost" onClick={() => loadMore()}>Find more</button>}
          </div>
        }
      />
      <div className="swipe-buttons">
        <button className="round small" onClick={undo} aria-label="Undo">↺</button>
        <button className="round" onClick={() => swipeVia('left')} aria-label="Skip" disabled={!cur}>✕</button>
        <button className="round small maybe-btn" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!cur}>Maybe</button>
        <button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" disabled={!cur}>✓</button>
        <button className="round small" onClick={() => setLookingFor(true)} aria-label="What I'm looking for">🎯</button>
        <SpiceControl />
      </div>
      {lookingFor && <LookingForSheet onClose={() => setLookingFor(false)} />}
      {details && cur && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={cur.card} scored={cur} flags={flags} actions={
            <button className="btn" onClick={() => { setDetails(false); superLike(cur.card.name, true); }}>🎯 Add + more like this</button>
          } />
        </Sheet>
      )}
    </div>
  );
}
