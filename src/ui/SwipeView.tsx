import { hasBudget, priceLabel, priceTone } from '../engine/budget';
import { useEffect, useState } from 'react';
import { tuning } from '../config/tuning';
import { Loader } from './Loader';
import { useStore, useDeck } from '../state/store';
import { chipLabel, chipKey } from '../engine/score';
import { useFeed, type FeedFilter } from './hooks';
import { declinePrompt } from '../engine/steer';
import { KeyHint, SwipeStack, swipeVia, useLongPress } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { SpiceControl } from './Spice';
import { BudgetPill } from './Budget';
import { useStats } from './hooks';
import { landsNeeded } from '../engine/landFeed';
import { halfwayDue } from '../engine/halfway';
import { HalfwayCheck } from './Halfway';
import { ComboSheet } from './ComboSheet';

export function SwipeView({ filter, header, onOpenDeck, onOpenLands, onEditVision }: { filter: FeedFilter; header?: React.ReactNode; onOpenDeck?: () => void; onOpenLands?: () => void; onEditVision?: () => void }) {
  const feed = useFeed(filter);
  const { swipe, undo, loading, loadProgress, loadMore, superLike, updateDeck } = useStore();
  const { stats } = useStats();
  const deck = useDeck();
  const side = feed.side;
  // yes: add to goal. no (✕): stop prioritizing it. undefined: timed out. ✕ and timeout both count against showing it again.
  const addSide = (yes?: boolean) => {
    if (!deck || !side) return;
    const v = deck.vision || { picks: [], features: [] };
    const others = (deck.dismissedThemes || []).filter((f) => f !== side.feature);
    updateDeck(yes
      ? { vision: { ...v, goalFeatures: [...(v.goalFeatures || []), side.feature], offThemes: v.offThemes?.filter((f) => chipKey(f) !== chipKey(side.feature)) }, dismissedThemes: others }
      : { themePrompts: declinePrompt(deck, side.feature), ...(yes === false ? { dismissedThemes: [...others, side.feature] } : {}) });
  };
  const [details, setDetails] = useState(false);
  const [comboOpen, setComboOpen] = useState<string>(); // card name whose combo readout is open
  // Halfway through the spells: once per deck, a look at what the deck is about so far (tuning.halfway).
  const [halfway, setHalfway] = useState(false);
  const halfwayNow = filter.kind === 'main' && !!deck && !!stats && !details && !comboOpen && !loading && halfwayDue(deck, stats);
  useEffect(() => {
    if (!halfwayNow) return;
    setHalfway(true);
    updateDeck({ halfwayCheck: true });
  }, [halfwayNow]);
  // Spells are full: the rest of the deck is lands. Hidden with ✕ until the number changes.
  const needLands = filter.kind === 'main' && stats ? landsNeeded(stats) : undefined;
  const [hideLandsAt, setHideLandsAt] = useState<number>();
  // Hidden extras: hold Skip = definitely not, hold Add (or swipe up) = definitely yes.
  const skipPress = useLongPress(() => swipeVia('left'), () => swipeVia('left', true));
  const addPress = useLongPress(() => swipeVia('right'), () => swipeVia('right', true));
  const cur = feed.current;
  const flags = cur ? feed.flagsFor(cur.card) : [];
  const comboText = cur ? feed.comboFor(cur.card) : '';
  // One pill when a combo also trips the bracket: "⚠ ∞ with X"
  const merged = !!comboText && flags.includes('Two-card combo');
  const pillFlags = merged ? flags.filter((f) => f !== 'Two-card combo') : flags;
  const combo = merged ? '⚠ ' + comboText : comboText;
  // Budget decks only: the price, quietly, on the card's corner.
  const price = cur && deck && stats && hasBudget(deck) ? { text: priceLabel(cur.card), pricey: priceTone(cur.card, deck, stats) === 'pricey' } : undefined;
  return (
    <div className="swipe-view">
      {header}
      <div className="swipe-top">
        <SpiceControl />
        {deck?.budgetDeck && stats ? <BudgetPill deck={deck} stats={stats} /> : null}
        {onOpenDeck && (
          <button className="deck-jump" onClick={onOpenDeck} title="Open your deck list">
            <span>📚 Deck</span><b>{stats?.size ?? 0}/100</b><span className="muted">›</span>
          </button>
        )}
      </div>
      {needLands !== undefined && onOpenLands && hideLandsAt !== needLands && (
        <div className="lands-nudge" role="status">
          <span>Your spells are full. This deck needs {needLands} more {needLands === 1 ? 'land' : 'lands'}.</span>
          <button className="link" onClick={onOpenLands}>Add Lands</button>
          <button className="link muted" onClick={() => setHideLandsAt(needLands)} aria-label="Hide">✕</button>
        </div>
      )}
      <SwipeStack
        card={cur?.card}
        upcoming={feed.next.map((n) => n.card)}
        flags={pillFlags}
        combo={combo}
        onCombo={cur ? () => setComboOpen(cur.card.name) : undefined}
        price={price}
        tag={feed.fromMaybe ? 'From your Maybe pile' : undefined}
        onTap={() => setDetails(true)}
        upStrong
        onUndo={undo}
        onSwipe={(dir, strong) => cur && swipe(cur.card.name, dir, strong)}
        overlay={
          loading ? <Loader progress={loadProgress} /> : <div className="empty-note">
            {'Nothing left in this feed.'}
            {!loading && filter.kind !== 'lands' && <button className="btn ghost" onClick={() => loadMore()}>Find More</button>}
          </div>
        }
      />
      {filter.kind === 'main' && deck?.importRead?.length && !side ? (
        <div className="side-theme">
          <span>Reading your deck: {deck.importRead.join(', ')}</span>
          <button className="link muted" onClick={() => updateDeck({ importRead: undefined })} aria-label="Hide">✕</button>
          <div className="side-timer" style={{ animationDuration: `${tuning.steering.suggestSeconds}s` }}
            onAnimationEnd={() => updateDeck({ importRead: undefined })} />
        </div>
      ) : null}
      {side && (
        <div className="side-theme">
          <span>You keep picking {chipLabel(side.feature)}.</span>
          <button className="link" onClick={() => addSide(true)}>Add to Goal</button>
          <button className="link muted" onClick={() => addSide(false)} aria-label="No thanks">✕</button>
          <div key={side.feature} className="side-timer" style={{ animationDuration: `${tuning.steering.suggestSeconds}s` }}
            onAnimationEnd={() => addSide()} />
        </div>
      )}
      <div className="swipe-buttons">
        <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo last swipe" title="Undo last swipe">↺</button></Cap>
        <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" title="Skip this card (swipe left). Hold: never show it again" disabled={!cur}>✕</button></Cap>
        <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" title="Put it in the maybe pile" disabled={!cur}>?</button></Cap>
        <Cap label="Add"><button className="round yes" {...addPress} aria-label="Add" title="Add to deck (swipe right). Hold or swipe up: definitely yes, more like this" disabled={!cur}>✓</button></Cap>
      </div>
      <KeyHint up="Definitely Yes" />
      {halfway && stats && <HalfwayCheck stats={stats} onClose={() => setHalfway(false)} onRedo={onEditVision} />}
      {comboOpen && deck && cur?.card.name === comboOpen && (
        <ComboSheet combos={feed.combosFor(cur.card)} card={comboOpen} onClose={() => setComboOpen(undefined)}
          have={new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)])} />
      )}
      {details && cur && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={cur.card} scored={cur} flags={flags} actions={
            <>
              <div className="details-swipe">
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>✕ Skip</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right'); }}>✓ Add</button>
                <button className="btn" onClick={() => { setDetails(false); superLike(cur.card.name, true); }}>🎯 Add + More Like This</button>
              </div>
              <button className="btn ghost back-to-swipe" onClick={() => setDetails(false)}>Back to Swiping</button>
            </>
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
