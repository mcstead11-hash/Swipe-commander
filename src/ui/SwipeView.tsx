import { hasBudget, priceLabel, priceTone } from '../engine/budget';
import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { Loader } from './Loader';
import { useStore, useDeck } from '../state/store';
import { chipLabel, deckFeatureCounts } from '../engine/score';
import { useFeed, type FeedFilter } from './hooks';
import { answerPrompt } from '../engine/sidePrompt';
import { KeyHint, SwipeStack, swipeVia, useLongPress } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { SpiceControl } from './Spice';
import { BudgetPill } from './Budget';
import { useStats, useOnline } from './hooks';
import { emptyFeedText } from '../engine/outage';
import { landsNeeded } from '../engine/landFeed';
import { halfwayDue } from '../engine/halfway';
import { HalfwayCheck } from './Halfway';
import { ComboSheet } from './ComboSheet';
import { asksHowMany, maxCopies, quickCounts } from '../engine/copies';
import type { Card } from '../data/types';
import { tribePlural } from '../engine/tribes';
import { adminOn, addEntry, describeShown } from '../engine/steerLog';
import { momentum } from '../engine/steer';
import { cached } from '../data/cards';
import { SteerLogSheet } from './SteerLog';
import { lazyNamed, Lazy } from './lazy';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');

export function SwipeView({ filter, header, onOpenDeck, onOpenLands, onEditVision }: { filter: FeedFilter; header?: React.ReactNode; onOpenDeck?: () => void; onOpenLands?: () => void; onEditVision?: () => void }) {
  const feed = useFeed(filter);
  const { swipe, undo, loading, loadProgress, loadMore, superLike, updateDeck, openDeck, failedSources } = useStore();
  const loadFailed = useStore((s) => s.loadWarning && !s.poolCards.length);
  const online = useOnline();
  const { stats } = useStats();
  const deck = useDeck();
  const side = feed.side;
  // Only Add to Goal changes the deck's themes; ✕ and timing out just count as a decline (engine/steer.ts answerPrompt).
  const addSide = (answer: 'yes' | 'no' | 'timeout') => {
    if (deck && side) updateDeck(answerPrompt(deck, side.feature, answer));
  };
  // A card-type or role feed running low (few battles in the pool, or you've swiped most board wipes) searches for more
  // of that kind by itself. A search that finds nothing new stops it until Find More is tapped.
  const narrow = filter.kind === 'type' || filter.kind === 'role' ? filter : undefined;
  const narrowKey = narrow && narrow.kind + ':' + (narrow.kind === 'type' ? narrow.type : narrow.role);
  const noMore = useRef<string>();
  const findMore = () => {
    noMore.current = narrowKey;
    void loadMore(narrow).then((n) => { if (n > 0 && noMore.current === narrowKey) noMore.current = undefined; });
  };
  const left = feed.ranked.length;
  useEffect(() => {
    if (narrowKey && !loading && online && noMore.current !== narrowKey && left < tuning.feed.narrowFillBelow) findMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrowKey, loading, online, left]);
  const [details, setDetails] = useState(false);
  const [comboOpen, setComboOpen] = useState<string>(); // card name whose combo readout is open
  // Halfway through the spells: once per deck, a look at what the deck is about so far (tuning.halfway).
  const [halfway, setHalfway] = useState(false);
  const [finishing, setFinishing] = useState(false); // opened from the Halfway sheet only, never a button on this screen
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
  // A card a deck can run many of (Relentless Rats) shows a How Many? strip under it; Add puts in that many at once.
  const many = cur && asksHowMany(cur.card) ? cur.card : undefined;
  const [copies, setCopies] = useState({ name: '', n: 1 });
  const count = many && copies.name === many.name ? copies.n : 1;
  // Admin-only steering log (engine/steerLog.ts): why each card came up. Off for everyone else.
  const admin = adminOn();
  const [logOpen, setLogOpen] = useState(false);
  useEffect(() => {
    if (!admin || !cur || !deck) return;
    const extra: string[] = [];
    if (filter.kind === 'role') extra.push(`(${filter.role} feed)`);
    if (filter.kind === 'type') extra.push(`(${filter.type} feed)`);
    const skip = deck.skips?.[cur.card.name];
    if (skip) extra.push(`It's back after you skipped it ${(deck.swipeCount ?? 0) - skip.at} swipes ago.`);
    if (deck.vision?.passed?.includes(cur.card.name)) extra.push('It\'s back after you passed on it as a signpost.');
    if (side) extra.push(`(The "You keep picking ${chipLabel(side.feature)}" prompt is up.)`);
    const pool = useStore.getState().poolCards;
    addEntry(describeShown(cur, deck, feed.ranked, feed.fromMaybe ? { reason: 'maybe' } : feed.whyPicked(cur.card.name), extra,
      { momentum: momentum(deck, pool), deckFeatures: deckFeatureCounts(deck, cached) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, cur?.card.name]);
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
        {admin && deck && <button className="log-pill" onClick={() => setLogOpen(true)} title="Steering log (admin)">🛠 Log</button>}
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
        onSwipe={(dir, strong) => {
          if (!cur) return;
          swipe(cur.card.name, dir, strong, dir === 'right' && many ? count : undefined);
        }}
        overlay={
          loading ? <Loader progress={loadProgress} what="deck feed" onRetry={() => void openDeck()} /> : <div className="empty-note">
            {loadFailed || !online ? emptyFeedText(failedSources, online) : 'Nothing left in this feed.'}
            {loadFailed && online
              ? <button className="btn ghost" onClick={() => void openDeck()}>Retry</button>
              : !loading && filter.kind !== 'lands' && online && <button className="btn ghost" onClick={findMore}>Find More</button>}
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
      {many && <HowManyStrip card={many} qty={count} onSet={(n) => setCopies({ name: many.name, n })} />}
      {side && !many && (
        <div className="side-theme">
          <span>You keep picking {side.feature.startsWith('sub:') ? tribePlural(side.feature) : chipLabel(side.feature)}.</span>
          <button className="link" onClick={() => addSide('yes')}>Add to Goal</button>
          <button className="link muted" onClick={() => addSide('no')} aria-label="No thanks">✕</button>
          <div key={side.feature} className="side-timer" style={{ animationDuration: `${tuning.steering.suggestSeconds}s` }}
            onAnimationEnd={(e) => { if (e.target === e.currentTarget) addSide('timeout'); }} />
        </div>
      )}
      <div className="swipe-buttons">
        <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" title="Skip this card (swipe left). Hold: never show it again" disabled={!cur}>✕</button></Cap>
        <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo last swipe" title="Undo last swipe">↺</button></Cap>
        <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" title="Put it in the maybe pile" disabled={!cur}>?</button></Cap>
        <Cap label="Add"><button className="round yes" {...addPress} aria-label={count > 1 ? `Add ${count} copies` : 'Add'} title="Add to deck (swipe right). Hold or swipe up: definitely yes, more like this" disabled={!cur}>✓</button></Cap>
      </div>
      <KeyHint up="Love It" />
      {logOpen && deck && <SteerLogSheet deckId={deck.id} onClose={() => setLogOpen(false)} />}
      {halfway && stats && <HalfwayCheck stats={stats} onClose={() => setHalfway(false)} onRedo={onEditVision} onFinish={() => setFinishing(true)} />}
      {finishing && <Lazy quiet><FinishSheet onClose={() => setFinishing(false)} /></Lazy>}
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

/** Copies to add for a many-copies card on screen: tap a number or step it. Nothing is added until the card is added. */
export function HowManyStrip({ card, qty, onSet }: { card: Card; qty: number; onSet: (n: number) => void }) {
  const max = maxCopies(card);
  // A count between the quick picks (from − / +) sits in order among them, lit.
  const quick = quickCounts(max, tuning.feed.howMany.picks);
  const picks = quick.includes(qty) ? quick : [...quick, qty].sort((a, b) => a - b);
  return (
    <div className="side-theme how-many" role="group" aria-label={`Copies of ${card.name}`}>
      <span>How Many?</span>
      <button className="round small" aria-label="Remove one copy" disabled={qty <= 1} onClick={() => onSet(qty - 1)}>−</button>
      {picks.map((n) => (
        <button key={n} className={'how-many-pick' + (n === qty ? ' on' : '')} aria-pressed={n === qty} onClick={() => onSet(n)}>{n}</button>
      ))}
      <button className="round small" aria-label="Add one copy" disabled={qty >= max} onClick={() => onSet(qty + 1)}>+</button>
    </div>
  );
}

/** Icon button with a tiny caption underneath. */
export function Cap({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="cap">{children}<span>{label}</span></div>;
}
