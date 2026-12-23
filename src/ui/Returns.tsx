import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck, SwipeDir } from '../data/types';
import { deckStats, type DeckStats } from '../engine/stats';
import { cached, getCards } from '../data/cards';
import { useStore } from '../state/store';
import { checkDeck, usePending, useReturns } from '../state/returns';
import { tuning } from '../config/tuning';
import { dropKey, fitWhy, freshKey, themeWeights, type FreshCard, type PriceDrop } from '../engine/returns';
import { cutOrder, cutsFor } from '../engine/cut';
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
export function ForThisDeck({ deck, stats }: { deck: Deck; stats: DeckStats }) {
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
            <b>✨ {count(fresh.length)} {fresh.length === 1 ? 'fits' : 'fit'} this deck</b>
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
      {review && <NewCardsSheet deck={deck} first={review} onClose={() => setReview(undefined)} />}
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
 * there, ready to swipe. Only cheaper cards: the same bar opens that list.
 */
export function NewCardsBar({ deck, onOpen }: { deck: Deck; onOpen: () => void }) {
  const settings = useStore((s) => s.settings);
  const { fresh, drops } = usePending(deck, settings);
  const [sheet, setSheet] = useState(false);
  const pictures = useCards(fresh.slice(0, 3).map((f) => f.name));
  if (!fresh.length && !drops.length && !sheet) return null;
  const cheaper = drops.length ? `${drops.length} cheaper` : '';
  return (
    <>
      {(fresh.length > 0 || drops.length > 0) && (
        <button className="new-bar" onClick={(e) => { e.stopPropagation(); setSheet(true); }}>
          {pictures.length > 0 && <span className="new-bar-cards" aria-hidden>{pictures.map((c) => <CardImage key={c.name} card={c} className="mini" />)}</span>}
          <span className="new-bar-text">
            {fresh.length > 0 && <b>✨ {count(fresh.length)} {fresh.length === 1 ? 'fits' : 'fit'}</b>}
            {cheaper && <span className="muted">↓ {cheaper}</span>}
          </span>
          <Icon name="chevron" size={18} />
        </button>
      )}
      {sheet && <NewCardsSheet deck={deck} onClose={() => setSheet(false)} onOpenDeck={() => { setSheet(false); onOpen(); }} />}
    </>
  );
}

/**
 * The new cards, one at a time: swipe like anywhere else (right adds, left skips, down is Maybe), from Home or Overview,
 * without loading the whole deck first. When the deck is full, right swaps the card in for a suggested cut, which you
 * can change; the cut goes to the Maybe Deck.
 */
function NewCardsSheet({ deck, first, onClose, onOpenDeck }: { deck: Deck; first?: string; onClose: () => void; onOpenDeck?: () => void }) {
  const { settings, baseline, pool, currentDeckId, decideNew } = useStore();
  const dismiss = useReturns((s) => s.dismiss);
  const { fresh, drops } = usePending(deck, settings);
  const [at, setAt] = useState(first); // jumped to from the list, or brought back by Undo
  const [view, setView] = useState<'swipe' | 'list' | 'cut'>('swipe');
  const [details, setDetails] = useState<string>();
  const [out, setOut] = useState<{ card: string; cut: string | null }>(); // your own choice of cut for this card (null = none)
  const [done, setDone] = useState<{ name: string; note: string; undo: () => void }[]>([]);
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
  const stats = useMemo(() => deckStats(deck), [deck, load]);
  const size = deck.commanders.length + deck.cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0);
  const full = size >= 100;
  const order = useMemo(() => (full && load === 'ok' ? cutOrder(deck, stats, baseline, currentDeckId === deck.id ? pool : new Map()) : []), [deck, stats, baseline, full, load]);
  const cuts = card && full ? cutsFor(card, deck, order, { stats, baseline, pool: currentDeckId === deck.id ? pool : undefined }) : [];
  const cut = card && out?.card === card.name ? cuts.find((c) => c.card.name === out.cut) : cuts[0];
  // A full deck's cut is worked out from its own cards: wait for them rather than add a 101st card by surprise.
  const waiting = full && load === 'busy';
  const act = (dir: SwipeDir, strong?: boolean) => {
    if (!card) return;
    const undo = decideNew(deck.id, card.name, dir, { strong, out: dir === 'right' ? cut?.card.name : undefined });
    const note = dir === 'left' ? `Skipped ${card.name}` : dir === 'up' ? `${card.name} is in your Maybe pile` : cut ? `${card.name} in, ${cut.card.name} out` : `Added ${card.name}`;
    setDone((d) => [...d, { name: card.name, note, undo }]);
    setAt(undefined);
  };
  const undo = () => {
    const last = done[done.length - 1];
    if (!last) return;
    last.undo();
    setDone(done.slice(0, -1));
    setAt(last.name);
  };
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
    ) : view === 'cut' && card ? (
      <>
        {back}
        <h5>Take Out for {card.name}</h5>
        <ul className="returns-new">
          {cuts.map((c) => (
            <li key={c.card.name}>
              <button className="returns-card" onClick={() => { setOut({ card: card.name, cut: c.card.name }); setView('swipe'); }}>
                <CardImage card={c.card} className="thumb" />
                <span className="returns-name"><b>{c.card.name}{c === cut ? ' ✓' : ''}</b><span className="muted small">{c.why}</span></span>
              </button>
            </li>
          ))}
        </ul>
        <button className="btn ghost wide" onClick={() => { setOut({ card: card.name, cut: null }); setView('swipe'); }}>Add Without a Cut</button>
      </>
    ) : (
      <>
        {fresh.length > 0 && (
          <div className="new-head">
            <span className="muted small">{count(fresh.length)} left</span>
            {fresh.length > 1 && <button className="link small" onClick={() => setView('list')}>See All</button>}
            <button className="link muted small" onClick={() => { dismiss(names.map(freshKey)); onClose(); }}>Not Now</button>
          </div>
        )}
        {cur ? (
          <>
            {/* Dragging the card down is Maybe, so it mustn't pull the sheet down too. */}
            <div className="swap-stage new-stage" onTouchStart={(e) => e.stopPropagation()}>
              <SwipeStack card={waiting ? undefined : card} upcoming={nextCard ? [nextCard] : []} upStrong labels={cut ? { right: 'Swap In' } : undefined}
                onTap={() => setDetails(cur.name)} onUndo={undo} onSwipe={act}
                overlay={load === 'busy' ? <Loader what="new cards" onRetry={() => setTries((n) => n + 1)} />
                  : <div className="empty-note">This card didn't load.<button className="btn ghost" onClick={() => setTries((n) => n + 1)}>Retry</button></div>} />
            </div>
            <div className="new-why">{whyText(cur, deck, weights)}{cur.setName && <span className="muted"> · {cur.setName}</span>}</div>
            {full && card && !waiting && (
              <button className="new-cut" onClick={() => setView('cut')}>
                {cut ? <><CardImage card={cut.card} className="mini" /><span><span className="muted small">Takes out</span><b>{cut.card.name}</b><span className="muted small new-cut-why">{cut.why}</span></span></> : <span><b>No cut</b><span className="muted small">The deck goes to {size + 1} cards</span></span>}
                <span className="accent small">Change</span>
              </button>
            )}
          </>
        ) : <div className="empty-note">That's every new card for this deck.{onOpenDeck && <button className="btn" onClick={onOpenDeck}>Open Deck</button>}</div>}
        {done.length > 0 && <div className="new-note muted small" role="status">{done[done.length - 1].note}</div>}
        {(cur || done.length > 0) && (
          <div className="swipe-buttons">
            <div className="cap"><button className="round" {...skipPress} aria-label="Skip" disabled={!card || waiting}>✕</button><span>Skip</span></div>
            <div className="cap"><button className="round small" onClick={undo} aria-label="Undo" disabled={!done.length}>↺</button><span>Undo</span></div>
            <div className="cap"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!card || waiting}>?</button><span>Maybe</span></div>
            <div className="cap"><button className="round yes" {...addPress} aria-label={cut ? 'Swap In' : 'Add'} disabled={!card || waiting}>✓</button><span>{cut ? 'Swap In' : 'Add'}</span></div>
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
