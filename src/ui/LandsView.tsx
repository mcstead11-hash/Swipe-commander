import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { landTarget, suggestedLands, fmt } from '../engine/stats';
import { LandTarget } from './LandTarget';
import { ManaSymbol } from './Mana';
import { useStats, useFeed } from './hooks';
import { KeyHint, SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { FinishOffer } from './FinishOffer';
import { Cap } from './Cap';
import { cached, isBasic } from '../data/cards';
import { CardList } from './CardList';
import { deckBasicNeeds, type NeedGroup } from '../engine/basicNeeds';
import { autoFillBasics } from '../engine/basicFill';

const BASICS: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

export function LandsView({ note, onBack, onHideNote }: { note?: boolean; onBack?: () => void; onHideNote?: () => void } = {}) {
  const { deck, stats } = useStats();
  const { identity, swipe, undo, setQty, updateDeck } = useStore();
  const feed = useFeed({ kind: 'lands' });
  const [details, setDetails] = useState(false);
  const [showNeeds, setShowNeeds] = useState(false);
  const [needCard, setNeedCard] = useState<string | null>(null);
  // `stats` too: it refreshes when card data finishes loading.
  const needs = useMemo(() => (deck ? deckBasicNeeds(deck, identity) : null), [deck, stats, identity]);
  if (!deck || !stats || !needs) return null;
  const want = landTarget(stats);
  const ranked = feed.ranked.filter((s) => !isBasic(s.card.name));
  const cur = feed.current;
  const basics = identity.length ? identity.map((c) => BASICS[c]) : ['Wastes'];
  const qty = (n: string) => deck.cards.find((c) => c.name === n && c.board === 'main')?.qty || 0;

  const autoBasics = () => {
    const fill = autoFillBasics(basics, identity, stats, want, Object.fromEntries(basics.map((b) => [b, qty(b)])));
    for (const b of basics) if (fill[b] !== qty(b)) setQty(b, fill[b]);
  };

  const short = needs.any.short || identity.some((c) => needs.types[c]?.short);
  const needGroup = (title: string, g: NeedGroup, found: string, basicOnly?: string[]) => (
    <section key={title} className="need-group">
      <h5>{title} <span className={'small ' + (g.short ? 'short' : 'muted')}>{g.cards.length} card{g.cards.length === 1 ? '' : 's'} · {g.lands} {found} in deck</span></h5>
      <CardList cards={g.cards} onOpen={setNeedCard} tag={basicOnly && { names: basicOnly, label: 'Basic Only' }} />
    </section>
  );
  const openNeed = needCard ? cached(needCard) : undefined;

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
        <div className="land-top">
          <div className="land-summary">
            <LandTarget value={deck.landTarget} suggested={suggestedLands(stats)} onChange={(n) => updateDeck({ landTarget: n })} have={fmt(stats.lands)} />
            {stats.mdfcs > 0 && <div className="muted small">Includes {stats.mdfcs} spell/land card{stats.mdfcs > 1 ? 's' : ''}</div>}
          </div>
          {needs.total > 0 && (
            <button className={'chip small needs-basics' + (short ? ' short' : '')} onClick={() => setShowNeeds(true)}>
              {needs.total} Need{needs.total === 1 ? 's' : ''} Basics ›
            </button>
          )}
        </div>
        <div className="basics">
          {basics.map((b, i) => (
            <div key={b} className="basic">
              <span>{b}{!!needs.types[identity[i]] && <small className="muted">{needs.types[identity[i]]!.cards.length} need{needs.types[identity[i]]!.cards.length === 1 ? 's' : ''} it</small>}</span>
              <button onClick={() => setQty(b, qty(b) - 1)}>−</button>
              <b>{qty(b)}</b>
              <button onClick={() => setQty(b, qty(b) + 1)}>+</button>
            </div>
          ))}
          <button className="btn ghost small" onClick={autoBasics}>Auto-Fill Basics</button>
        </div>
        <div className="muted small land-sources">
          <span>Sources:</span>
          {identity.length ? identity.map((c) => <span key={c} className="src-color"><ManaSymbol s={c} className="inline" /> {fmt(stats.sources[c])} ({stats.pips[c]} pips)</span>) : <span>colorless</span>}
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
          <Cap label="Skip"><button className="round" onClick={() => swipeVia('left')} aria-label="Skip" disabled={!cur}>✕</button></Cap>
          <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo">↺</button></Cap>
          <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!cur}>?</button></Cap>
          <Cap label="Add"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" disabled={!cur}>✓</button></Cap>
        </div>
        <KeyHint />
      </div>
      <FinishOffer paused={details || showNeeds} />
      {details && cur && <Sheet onClose={() => setDetails(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
      {showNeeds && needs.total > 0 && (
        <Sheet onClose={() => setShowNeeds(false)} title="Cards That Need Basics">
          {identity.some((c) => needs.types[c]) && <p className="muted small">Duals with the type, like Hallowed Fountain, work too, except for Basic Only cards.</p>}
          {identity.map((c) => needs.types[c] && needGroup(BASICS[c], needs.types[c]!, needs.types[c]!.lands === 1 ? 'land' : 'lands', needs.types[c]!.basicOnly))}
          {needs.any.cards.length > 0 && needGroup('Any Basic', needs.any, needs.any.lands === 1 ? 'basic' : 'basics')}
        </Sheet>
      )}
      {openNeed && <Sheet onClose={() => setNeedCard(null)}><CardDetails card={openNeed} /></Sheet>}
    </div>
  );
}
