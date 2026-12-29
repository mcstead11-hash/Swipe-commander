import { overSize } from '../engine/rulebreaker';
import { Cap } from './Cap';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './back';
import type { Deck, SwipeDir } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached, getCards } from '../data/cards';
import { useStore } from '../state/store';
import { checkDeck, usePending, useReturns } from '../state/returns';
import { tuning } from '../config/tuning';
import { dropKey, fitWhy, freshKey, themeWeights, type FreshCard, type PriceDrop } from '../engine/returns';
import { chipLabel } from '../engine/score';
import { CardImage, SwipeStack, swipeVia, useLongPress } from './SwipeStack';
import { maxCardPrice, money } from '../engine/budget';
import { buyLinks, enabled } from '../engine/monetization';
import { Sheet, CardDetails } from './Sheets';
import { Loader } from './Loader';
import { Icon } from './Icons';

const BOARD: Record<string, string> = { maybe: 'Maybe', side: 'Sideboard', main: 'Not owned' };
const count = (n: number, one = 'new card') => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Overview: "New for This Deck" (new cards that fit; tap one to decide on it) and "Cheaper Now" (cards you want
 * that dropped in price). Renders nothing when there's neither.
 */
export function ForThisDeck({ deck, stats, onCut }: { deck: Deck; stats: DeckStats; onCut: () => void }) {
  const settings = useStore((s) => s.settings);
  const moveBoard = useStore((s) => s.moveBoard);
  const dismiss = useReturns((s) => s.dismiss);
  const { fresh, drops } = usePending(deck, settings);
  const [open, setOpen] = useState<string>();
  const [review, setReview] = useState<string>(); // the new-card sheet, opened at this card
  const pictures = useCards(fresh.slice(0, tuning.returns.freshMax).map((f) => f.name));
  // Check the open deck (at most every few hours; the searches are cached for a day).
  useEffect(() => { void checkDeck(deck, settings); }, [deck.id]);
  if (!fresh.length && !drops.length && !review) return null;
  const cur = settings.currency === 'eur' ? 'eur' : 'usd';
  const sets = [...new Set(fresh.map((f) => f.setName).filter(Boolean))] as string[];
  // A Maybe card that was over your per-card cap and now isn't.
  const fitsNow = (d: PriceDrop) => {
    if (!deck.budgetCard && !deck.budgetDeck) return false;
    const c = cached(d.name);
    if (!c) return false;
    const cap = maxCardPrice(deck, stats, { isLand: c.isLand });
    return d.was > cap && d.now <= cap;
  };
  const buy = (name: string) => (enabled('buyLinks') ? buyLinks([{ name, qty: 1 }], cur)[0] : undefined);
  const openCard = open ? cached(open) : undefined;
  return (
    <section className="returns" aria-label="New for this deck">
      {fresh.length > 0 && (
        <div className="returns-fresh">
          <div className="returns-text">
            <b className="with-icon"><Icon name="spark" size={16} /> {count(fresh.length)} {fresh.length === 1 ? 'fits' : 'fit'} this deck</b>
            {sets.length === 1 && <span className="muted small">From {sets[0]}</span>}
          </div>
          <div className="returns-strip">
            {pictures.map((c) => <button key={c.name} onClick={() => setReview(c.name)} aria-label={c.name}><CardImage card={c} className="mini" /></button>)}
          </div>
          <div className="row">
            <button className="btn" onClick={() => setReview(fresh[0].name)}>Look Through Them</button>
            <button className="link muted" onClick={() => dismiss(fresh.map((f) => freshKey(f.name)))}>Not Now</button>
          </div>
        </div>
      )}
      {review && <NewCardsSheet deck={deck} first={review} onClose={() => setReview(undefined)} onCut={() => { setReview(undefined); onCut(); }} />}
      {drops.length > 0 && (
        <>
          <h5>Cheaper Now</h5>
          <ul className="returns-drops">
            {drops.map((d) => {
              const link = buy(d.name);
              return (
                <li key={d.name}>
                  <button className="returns-name" onClick={() => setOpen(d.name)}>
                    <b>{d.name}</b>
                    <span className="muted small">{BOARD[d.board]}{fitsNow(d) ? ' · fits your budget now' : ''}</span>
                  </button>
                  <span className="returns-price"><s className="muted">{money(d.was, cur)}</s> {money(d.now, cur)}</span>
                  {d.board !== 'main' && <button className="link" onClick={() => moveBoard(d.name, 'main', d.board)}>Add</button>}
                  {link && <a className="link" href={link.url} target="_blank" rel="noopener sponsored">Buy</a>}
                  <button className="link muted" aria-label={`Hide ${d.name}`} onClick={() => dismiss([dropKey(d)])}>✕</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {openCard && <Sheet onClose={() => setOpen(undefined)}><CardDetails card={openCard} /></Sheet>}
    </section>
  );
}

/** "Fits your Landfall and Tokens themes": the deck themes a new card matches. */
function whyText(f: FreshCard, deck: Deck, weights: Map<string, number> | undefined): string {
  const c = cached(f.name);
  const keys = c && weights?.size ? fitWhy(c, weights) : [];
  const labels = [...new Set((keys.length ? keys : f.why ?? []).map(chipLabel))].slice(0, 3);
  if (!labels.length) return deck.vision?.features?.length ? 'Shares a mechanic your deck is built around' : 'Shares a mechanic with your deck';
  const list = labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0];
  return `Fits your ${list} ${labels.length > 1 ? 'themes' : 'theme'}`;
}

/** These cards once their data is here (it may not be on Home), in the same order. */
function useCards(names: string[]) {
  const [, setLoaded] = useState(0);
  const key = names.join('|');
  useEffect(() => {
    if (names.every((n) => cached(n))) return;
    let live = true;
    void getCards(names, { background: true }).then(() => live && setLoaded((n) => n + 1)).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return names.map((n) => cached(n)).filter((c): c is NonNullable<typeof c> => !!c);
}

/**
 * Home: a full-width bar under a deck ("3 new cards fit", with their pictures). Tapping it opens the cards right
 * there, ready to swipe. Only cheaper cards: the same bar opens that list. Home itself holds the sheet: a deck's row
 * moves (or leaves the list) as its card count changes, which would close a sheet living inside it.
 */
export function NewCardsBar({ deck, onReview }: { deck: Deck; onReview: () => void }) {
  const settings = useStore((s) => s.settings);
  const { fresh, drops } = usePending(deck, settings);
  const pictures = useCards(fresh.slice(0, 3).map((f) => f.name));
  if (!fresh.length && !drops.length) return null;
  const cheaper = drops.length ? `${drops.length} cheaper` : '';
  return (
    <button className="new-bar" onClick={(e) => { e.stopPropagation(); onReview(); }}>
      {pictures.length > 0 && <span className="new-bar-cards" aria-hidden>{pictures.map((c) => <CardImage key={c.name} card={c} className="mini" />)}</span>}
      <span className="new-bar-text">
        {fresh.length > 0 && <b className="with-icon"><Icon name="spark" size={16} /> {count(fresh.length)} {fresh.length === 1 ? 'fits' : 'fit'}</b>}
        {cheaper && <span className="muted">↓ {cheaper}</span>}
      </span>
      <Icon name="chevron" size={18} />
    </button>
  );
}

/**
 * The new cards, one at a time: swipe like anywhere else (right adds, left skips, down is Maybe), from Home or Overview,
 * without loading the whole deck first. Nothing comes out here, even past 100: after the last new card, a deck that's
 * over goes to its cut flow (`onCut`, ui/CutView.tsx), where you say keep or cut to each suggestion (Matt 2026-12-24).
 */
export function NewCardsSheet({ deck, first, onClose, onCut, onOpenDeck }: { deck: Deck; first?: string; onClose: () => void; onCut: () => void; onOpenDeck?: () => void }) {
  const { settings, currentDeckId, decideNew, openDeck } = useStore();
  const dismiss = useReturns((s) => s.dismiss);
  const { fresh, drops } = usePending(deck, settings);
  const [at, setAt] = useState(first); // jumped to from the list, or brought back by Undo
  const [view, setView] = useState<'swipe' | 'list'>('swipe');
  const [details, setDetails] = useState<string>();
  // Newest sheet part first: the card open on it, then its list.
  useBack((view === 'list' ? 1 : 0) + (details ? 1 : 0), () => (details ? setDetails(undefined) : setView('swipe')));
  const [done, setDone] = useState<{ name: string; note: string; added: boolean; undo: () => void }[]>([]);
  const [load, setLoad] = useState<'busy' | 'ok'>('busy');
  const [tries, setTries] = useState(0);
  const names = fresh.map((f) => f.name);
  useEffect(() => {
    let live = true;
    setLoad('busy');
    // The new cards first, so the first one shows without waiting for the deck's own cards.
    const main = deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
    void getCards(names).then(() => getCards([...deck.commanders, ...main])).catch(() => undefined).then(() => { if (live) setLoad('ok'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id, tries]);
  const cur = fresh.find((f) => f.name === at) ?? fresh[0];
  const card = cur && cached(cur.name);
  const next = fresh.find((f) => f !== cur);
  const nextCard = next && cached(next.name);
  const weights = useMemo(() => (load === 'ok' ? themeWeights(deck, cached) : undefined), [deck, load]);
  const size = deck.commanders.length + deck.cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0);
  const over = overSize(deck, size);
  const added = done.some((d) => d.added);
  const act = (dir: SwipeDir, strong?: boolean) => {
    if (!card) return;
    const undo = decideNew(deck.id, card.name, dir, strong);
    const note = dir === 'left' ? `Skipped ${card.name}` : dir === 'up' ? `${card.name} is in your Maybe pile` : `Added ${card.name}`;
    setDone((d) => [...d, { name: card.name, note, added: dir === 'right', undo }]);
    // The cut flow needs the deck's play data: start loading it now, so it's ready when the new cards are done.
    if (dir === 'right' && overSize(deck, size + names.length) > 0 && currentDeckId !== deck.id) void openDeck(deck.id);
    setAt(undefined);
  };
  const undo = () => {
    const last = done[done.length - 1];
    if (!last) return;
    last.undo();
    setDone(done.slice(0, -1));
    setAt(last.name);
  };
  // Through them all with the deck over 100: on to the cuts, once the last swipe has played (Undo in between stays here).
  const finished = !cur && added && over > 0;
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(onCut, tuning.returns.toCutsMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);
  const skipPress = useLongPress(() => swipeVia('left'), () => swipeVia('left', true));
  const addPress = useLongPress(() => swipeVia('right'), () => swipeVia('right', true));
  const detailCard = details ? cached(details) : undefined;
  const money$ = settings.currency === 'eur' ? 'eur' : 'usd';
  const back = <button className="link" onClick={() => { setDetails(undefined); setView('swipe'); }}>‹ Back</button>;
  const body = detailCard ? <>{back}<CardDetails card={detailCard} /></>
    : view === 'list' ? (
      <>
        {back}
        <ul className="returns-new">
          {fresh.map((f) => {
            const c = cached(f.name);
            return (
              <li key={f.name}>
                <button className="returns-card" onClick={() => { setAt(f.name); setView('swipe'); }}>
                  {c ? <CardImage card={c} className="thumb" /> : <span className="thumb returns-noimg" />}
                  <span className="returns-name"><b>{f.name}</b>{f.setName && <span className="muted small">{f.setName}</span>}<span className="small returns-why">{whyText(f, deck, weights)}</span></span>
                </button>
              </li>
            );
          })}
        </ul>
      </>
    ) : (
      <>
        {fresh.length > 0 && (
          <div className="new-head">
            <span className="muted small">{count(fresh.length)} left</span>
            {fresh.length > 1 && <button className="link small" onClick={() => setView('list')}>See All</button>}
            <button className="link muted small" onClick={() => { dismiss(names.map(freshKey)); if (added && over) onCut(); else onClose(); }}>Not Now</button>
          </div>
        )}
        {cur ? (
          <>
            {/* Dragging the card down is Maybe, so it mustn't pull the sheet down too. */}
            <div className="swap-stage new-stage" onTouchStart={(e) => e.stopPropagation()}>
              <SwipeStack card={card} upcoming={nextCard ? [nextCard] : []} upStrong
                onTap={() => setDetails(cur.name)} onUndo={undo} onSwipe={act}
                overlay={load === 'busy' ? <Loader what="new cards" onRetry={() => setTries((n) => n + 1)} />
                  : <div className="empty-note">This card didn't load.<button className="btn ghost" onClick={() => setTries((n) => n + 1)}>Retry</button></div>} />
            </div>
            <div className="new-why">{whyText(cur, deck, weights)}{cur.setName && <span className="muted"> · {cur.setName}</span>}</div>
          </>
        ) : <div className="empty-note">That's every new card for this deck.{over > 0 ? <button className="btn" onClick={onCut}>Choose Cuts</button> : onOpenDeck && <button className="btn" onClick={onOpenDeck}>Open Deck</button>}</div>}
        {cur && over > 0 && (
          <button className="new-cut" onClick={onCut}>
            <span><b>{size}/100 · {over} to cut</b><span className="muted small">You pick them after the new cards</span></span>
            <span className="accent small">Cut Now</span>
          </button>
        )}
        {done.length > 0 && <div className="new-note muted small" role="status">{done[done.length - 1].note}</div>}
        {(cur || done.length > 0) && (
          <div className="swipe-buttons">
            <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" disabled={!card}>✕</button></Cap>
            <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo" disabled={!done.length}>↺</button></Cap>
            <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!card}>?</button></Cap>
            <Cap label="Add"><button className="round yes" {...addPress} aria-label="Add" disabled={!card}>✓</button></Cap>
          </div>
        )}
        {drops.length > 0 && (
          <>
            <h5>Cheaper Now</h5>
            <ul className="returns-drops">
              {drops.map((d) => (
                <li key={d.name}>
                  <button className="returns-name" onClick={() => setDetails(d.name)}><b>{d.name}</b><span className="muted small">{BOARD[d.board]}</span></button>
                  <span className="returns-price"><s className="muted">{money(d.was, money$)}</s> {money(d.now, money$)}</span>
                </li>
              ))}
            </ul>
            {onOpenDeck && cur && <button className="link" onClick={onOpenDeck}>Open Deck</button>}
          </>
        )}
      </>
    );
  // On document.body: inside a deck row, the row's styles and clipping broke the sheet on phones. Taps inside it must
  // still not reach the row behind it (React bubbles through portals).
  return createPortal(
    <div className="new-sheet" onClick={(e) => e.stopPropagation()}>
      <Sheet onClose={onClose} title={view === 'swipe' && !detailCard ? deck.name : undefined}>{body}</Sheet>
    </div>, document.body);
}
