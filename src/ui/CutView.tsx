import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { useStats } from './hooks';
import { cutOrder, listOver, refineOrder } from '../engine/cut';
import { cached, isBasic } from '../data/cards';
import { isStarPick } from '../engine/swipe';
import { peerIndex } from '../engine/quality';
import { scoreCard } from '../engine/score';
import { KeyHint, SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { Cap } from './Cap';
import { Loader } from './Loader';
import { Guide } from './Guide';
import { Icon } from './Icons';

/**
 * Cut mode: the deck is over 100, so the Swipe tab shows the deck's own cards, the ones most worth cutting
 * first (engine/cut.ts). Swipe left to cut (it goes to the Maybe Deck), right to keep. Back to normal at 100.
 * With `onRefill` it's Refine (Matt 2026-12-31): the whole deck at any size, no number to hit, stop whenever.
 */
export function CutView({ onOpenDeck, onDone, onRefill }: { onOpenDeck?: () => void; onDone?: () => void; onRefill?: () => void }) {
  const refine = !!onRefill;
  const { deck, stats } = useStats();
  const { pool, poolCards, baseline, settings, identity, cutCard, keepCard, undo, updateDeck, updateSettings, loading: poolLoading, deckReady, loadProgress } = useStore();
  const loading = poolLoading && !deckReady; // the pool of new cards can keep loading: cutting only needs the deck's own
  const [details, setDetails] = useState(false);
  const peers = useMemo(() => peerIndex(poolCards, pool), [poolCards, pool]);
  const all = useMemo(() => (deck && stats ? (refine ? refineOrder : cutOrder)(deck, stats, baseline, pool, peers, identity) : []), [deck, stats, baseline, pool, peers, identity, refine]);
  // The card on screen stays until you decide on it, even when prices or tags arriving in the background reorder the
  // rest. Until the deck's play data is in, there's no fair order yet: wait for it rather than suggest a guess.
  const pin = useRef<string>();
  // Refine's Lands switch: off leaves lands out, except one you flagged or Undo just brought back. Flipping it never moves you off a spell.
  const noLands = refine && !!settings.refineNoLands;
  const order = noLands ? all.filter((p) => !p.card.isLand || p.flagged || p.card.name === pin.current) : all;
  const hasLands = refine && (all.some((p) => p.card.isLand) || !!deck?.cards.some((c) => c.board === 'main' && !isBasic(c.name) && cached(c.name)?.isLand));
  const setLands = (on: boolean) => {
    if (!on && cur?.card.isLand) pin.current = undefined;
    updateSettings({ refineNoLands: !on });
  };
  const pinned = pin.current ? order.find((p) => p.card.name === pin.current) : undefined;
  const cur = pinned ?? (loading ? undefined : order[0]);
  if (cur) pin.current = cur.card.name;
  // A new card on top closes any open details sheet.
  useEffect(() => setDetails(false), [cur?.card.name]);
  // Refine: what this visit did, so Undo never reaches back past it, and whether it picked up an unfinished pass.
  const [cuts, setCuts] = useState(0);
  const [from] = useState(deck?.history.length ?? 0);
  const [resumed, setResumed] = useState(refine && !!deck?.refineKept?.length);
  const startOver = () => { pin.current = undefined; setResumed(false); updateDeck({ refineKept: undefined }); };
  // A finished pass is forgotten on the way out, so the next one looks at every card again.
  const finished = useRef(false);
  finished.current = refine && !loading && !cur;
  useEffect(() => () => { if (finished.current) updateDeck({ refineKept: undefined }, deck?.id); }, [deck?.id, updateDeck]);
  if (!deck || !stats) return null;
  const over = listOver(deck);
  // Upgrade's "Help Me Find Cuts": a full deck, no number to hit. Cut as many as you like, then refill.
  const free = !!onDone;
  const cutSoFar = Math.max(0, 100 - stats.size);
  const decide = (dir: string) => {
    if (!cur) return;
    pin.current = undefined;
    if (dir === 'left') { cutCard(cur.card.name); setCuts(cuts + 1); }
    else keepCard(cur.card.name, refine);
  };
  const last = deck.history[deck.history.length - 1];
  const canUndo = !refine || (deck.history.length > from && (last?.kind === 'cut' || last?.kind === 'keep'));
  const back = () => {
    if (!canUndo) return;
    if (last?.kind === 'cut') setCuts(Math.max(0, cuts - 1));
    pin.current = last?.kind === 'cut' || last?.kind === 'keep' ? last.name : undefined; // the card that comes back
    undo();
  };
  const full = cur && details ? scoreCard(cur.card, pool.get(cur.card.name), { deck, stats, baseline, settings, peers, identity }) : undefined;
  const scored = full && { ...full, reasons: [] }; // its grades, not the reasons it was once suggested
  return (
    <div className="swipe-view cut-view">
      {!free && <Guide key={refine ? 'refine' : 'cut'} id={refine ? 'refine' : 'cut'} />}
      <div className="swipe-top">
        {refine ? <span className="cut-count"><b>{order.length}</b> left{hasLands ? '' : ' to check'}</span> : free ? <span className="cut-count"><b>{cutSoFar}</b> cut</span> : <span className="cut-count"><b>{over}</b> to cut</span>}
        {hasLands && (
          <label className="toggle refine-lands" title="Include lands">
            <input type="checkbox" checked={!noLands} onChange={(e) => setLands(e.target.checked)} />
            <span>Lands</span>
          </label>
        )}
        {onOpenDeck && (
          <button className="deck-jump" onClick={onOpenDeck} title="Open your deck list">
            <span>Deck</span><b>{stats.size}/100</b><span className="muted">›</span>
          </button>
        )}
      </div>
      <p className="cut-intro muted small">
        {refine ? (resumed ? <>Picking up where you left off. <button className="link" onClick={startOver}>Start Over</button></> : `${all.some((p) => p.flagged) ? 'Your flagged cards, then oldest first' : 'Oldest cards first'}. Left cuts to your Maybe Deck, right keeps. Stop anytime.`) : free ? 'Suggested cuts first. Left cuts to your Maybe Deck, right keeps.' : 'You pick what goes. Suggested cuts come first: left cuts to your Maybe Deck, right keeps.'}
      </p>
      <SwipeStack
        idOf={(c) => `${c.name}:${order.find((p) => p.card.name === c.name)?.qty ?? 0}`} // the same basic comes back with one fewer copy: a fresh card, not the one that flew off
        card={cur?.card}
        upcoming={cur ? order.filter((p) => p !== cur).slice(0, 2).map((p) => p.card) : []}
        allowUp={false}
        labels={{ left: 'Cut', right: 'Keep' }}
        tag={!refine || !cur ? undefined : cur.flagged ? <><Icon name="flag" size={13} /> Flagged</> : isStarPick(deck, cur.card.name) ? '★ Star Pick' : undefined}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => decide(dir)}
        onUndo={back}
        overlay={loading ? <Loader progress={loadProgress} what="cut feed" onRetry={() => void useStore.getState().openDeck()} /> :
          <div className="empty-note">
            {noLands && hasLands ? 'That\'s everything but the lands.' : refine || free ? 'That\'s the whole deck.' : `You kept everything that was left. Still ${over} over.`}
            <button className="btn ghost" onClick={refine ? startOver : () => updateDeck({ cutKept: undefined })}>Go Through Again</button>
            {onOpenDeck && !free && <button className="link" onClick={onOpenDeck}>{refine ? 'See Your Deck' : 'Cut From the Deck List'}</button>}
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
        <Cap label="Undo"><button className="round small" onClick={back} aria-label="Undo" title="Undo" disabled={!canUndo}>↺</button></Cap>
        <Cap label="Keep"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Keep" title="Keep it (swipe right)" disabled={!cur}>✓</button></Cap>
      </div>
      <KeyHint left="Cut" right="Keep" maybe={false} />
      {refine && cuts > 0 && stats.size < 100 && <button className="btn wide cut-done" onClick={onRefill}>Swipe for Replacements</button>}
      {free && <button className="btn wide cut-done" disabled={!cutSoFar} onClick={onDone}>{cutSoFar ? `Done Cutting · Find ${cutSoFar} Replacement${cutSoFar > 1 ? 's' : ''}` : 'Cut a Card to Continue'}</button>}
      {details && cur && (
        <Sheet side onClose={() => setDetails(false)}>
          <CardDetails card={cur.card} scored={scored} actions={
            <>
              <div className="details-swipe">
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>✂ Cut</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right'); }}>✓ Keep</button>
              </div>
              <button className="btn ghost back-to-swipe" onClick={() => setDetails(false)}>{refine ? 'Back to Refining' : 'Back to Cutting'}</button>
            </>
          } />
        </Sheet>
      )}
    </div>
  );
}
