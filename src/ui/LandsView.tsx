import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { targets, fmt } from '../engine/stats';
import { ManaSymbol } from './Mana';
import { useStats, useFeed } from './hooks';
import { KeyHint, SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { Cap } from './SwipeView';
import { isBasic } from '../data/cards';

const BASICS: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

export function LandsView({ note, onBack, onHideNote }: { note?: boolean; onBack?: () => void; onHideNote?: () => void } = {}) {
  const { deck, stats } = useStats();
  const { baseline, identity, swipe, undo, setQty } = useStore();
  const feed = useFeed({ kind: 'lands' });
  const [details, setDetails] = useState(false);
  if (!deck || !stats) return null;
  const want = targets(baseline, stats).lands;
  const ranked = feed.ranked.filter((s) => !isBasic(s.card.name));
  const cur = feed.current;
  const basics = identity.length ? identity.map((c) => BASICS[c]) : ['Wastes'];
  const qty = (n: string) => deck.cards.find((c) => c.name === n && c.board === 'main')?.qty || 0;

  const autoBasics = () => {
    const slotsLeft = Math.max(0, Math.round(want - stats.lands + basics.reduce((s, b) => s + qty(b), 0)));
    const totalPips = identity.reduce((s, c) => s + stats.pips[c], 0) || identity.length || 1;
    let left = slotsLeft;
    basics.forEach((b, i) => {
      const c = identity[i];
      const n = i === basics.length - 1 ? left : Math.round((slotsLeft * (c ? stats.pips[c] || 1 : 1)) / totalPips);
      left -= n;
      setQty(b, Math.max(0, n));
    });
  };

  const toGo = Math.max(0, Math.ceil(want - stats.lands - 1e-9));
  return (
    <div className="lands">
      {note && toGo > 0 && (
        <div className="lands-nudge lands-arrived" role="status">
          <span>Your spells are in, so it's land time. {toGo} to go.</span>
          {onBack && <button className="link" onClick={onBack}>Back to Spells</button>}
          {onHideNote && <button className="link muted" onClick={onHideNote} aria-label="Hide">✕</button>}
        </div>
      )}
      <div className="pad tight">
        <div className="land-summary">
          <b>{fmt(stats.lands)}</b> / {want} lands
          {stats.mdfcs > 0 && <div className="muted small">Includes {stats.mdfcs} spell/land card{stats.mdfcs > 1 ? 's' : ''} counted as {fmt(stats.mdfcs * tuning.lands.mdfcLandValue)} land{stats.mdfcs * tuning.lands.mdfcLandValue === 1 ? '' : 's'}</div>}
        </div>
        <div className="basics">
          {basics.map((b) => (
            <div key={b} className="basic">
              <span>{b}</span>
              <button onClick={() => setQty(b, qty(b) - 1)}>−</button>
              <b>{qty(b)}</b>
              <button onClick={() => setQty(b, qty(b) + 1)}>+</button>
            </div>
          ))}
          <button className="btn ghost small" onClick={autoBasics}>Auto-Fill Basics</button>
        </div>
        <div className="muted small">
          Sources: {identity.length ? identity.map((c, i) => <span key={c} className="src-color">{i > 0 && ' · '}<ManaSymbol s={c} className="inline" /> {fmt(stats.sources[c])} ({stats.pips[c]} pips)</span>) : 'colorless'}
        </div>
      </div>
      <div className="swipe-view">
        <SwipeStack
          card={cur?.card}
          upcoming={ranked.filter((r) => r !== cur).slice(0, 3).map((r) => r.card)}
          onTap={() => setDetails(true)}
          onSwipe={(dir) => cur && swipe(cur.card.name, dir)}
          onUndo={undo}
          overlay={<div className="empty-note">No more nonbasic lands to suggest.</div>}
        />
        <div className="swipe-buttons">
          <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo">↺</button></Cap>
          <Cap label="Skip"><button className="round" onClick={() => swipeVia('left')} aria-label="Skip" disabled={!cur}>✕</button></Cap>
          <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!cur}>?</button></Cap>
          <Cap label="Add"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" disabled={!cur}>✓</button></Cap>
        </div>
        <KeyHint up="Maybe" maybe={false} />
      </div>
      {details && cur && <Sheet onClose={() => setDetails(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
    </div>
  );
}
