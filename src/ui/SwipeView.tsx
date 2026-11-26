import { useState } from 'react';
import { Loader } from './Loader';
import { useStore, useDeck } from '../state/store';
import { featureLabel } from '../engine/score';
import { useFeed, type FeedFilter } from './hooks';
import { SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { SpiceControl } from './Spice';
import { LookingForSheet } from './LookingFor';

export function SwipeView({ filter, header }: { filter: FeedFilter; header?: React.ReactNode }) {
  const feed = useFeed(filter);
  const { swipe, undo, loading, loadMore, superLike, updateDeck } = useStore();
  const deck = useDeck();
  const side = feed.side;
  const addSide = (yes: boolean) => {
    if (!deck || !side) return;
    const v = deck.vision || { picks: [], features: [] };
    updateDeck(yes
      ? { vision: { ...v, goalFeatures: [...(v.goalFeatures || []), side.feature] } }
      : { dismissedThemes: [...(deck.dismissedThemes || []), side.feature] });
  };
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
      {side && (
        <div className="side-theme">
          <span>You keep picking {featureLabel(side.feature)}.</span>
          <button className="link" onClick={() => addSide(true)}>Add to goal</button>
          <button className="link muted" onClick={() => addSide(false)} aria-label="No thanks">✕</button>
        </div>
      )}
      <div className="swipe-buttons">
        <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo last swipe" title="Undo last swipe">↺</button></Cap>
        <Cap label="Skip"><button className="round" onClick={() => swipeVia('left')} aria-label="Skip" title="Skip this card (swipe left)" disabled={!cur}>✕</button></Cap>
        <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" title="Put it in the maybe pile (swipe up)" disabled={!cur}>?</button></Cap>
        <Cap label="Add"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" title="Add to deck (swipe right)" disabled={!cur}>✓</button></Cap>
        <Cap label="Find"><button className="round small" onClick={() => setLookingFor(true)} aria-label="What I'm looking for" title="Search a card and get more like it">🎯</button></Cap>
        <Cap label="Spice"><SpiceControl /></Cap>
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

/** Icon button with a tiny caption underneath. */
export function Cap({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="cap">{children}<span>{label}</span></div>;
}
