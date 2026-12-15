import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached, getCards } from '../data/cards';
import { useStore } from '../state/store';
import { checkDeck, usePending, useReturns } from '../state/returns';
import { dropKey, fitWhy, freshKey, pillText, themeWeights, type FreshCard, type PriceDrop } from '../engine/returns';
import { chipLabel } from '../engine/score';
import { CardImage } from './SwipeStack';
import { maxCardPrice, money } from '../engine/budget';
import { buyLinks, enabled } from '../engine/monetization';
import { Sheet, CardDetails } from './Sheets';

const BOARD: Record<string, string> = { maybe: 'Maybe', side: 'Sideboard', main: 'Not owned' };

/**
 * Overview: "New for This Deck" (new cards that fit, swipe through them) and "Cheaper Now" (cards you want
 * that dropped in price). Renders nothing when there's neither.
 */
export function ForThisDeck({ deck, stats, onSwipeFresh }: { deck: Deck; stats: DeckStats; onSwipeFresh: (names: string[]) => void }) {
  const settings = useStore((s) => s.settings);
  const moveBoard = useStore((s) => s.moveBoard);
  const dismiss = useReturns((s) => s.dismiss);
  const { fresh, drops } = usePending(deck, settings);
  const [open, setOpen] = useState<string>();
  // Check the open deck (at most every few hours; the searches are cached for a day).
  useEffect(() => { void checkDeck(deck, settings); }, [deck.id]);
  if (!fresh.length && !drops.length) return null;
  const cur = settings.currency === 'eur' ? 'eur' : 'usd';
  const sets = [...new Set(fresh.map((f) => f.setName).filter(Boolean))] as string[];
  const names = fresh.map((f) => f.name);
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
            <b>✨ {fresh.length} new {fresh.length === 1 ? 'card fits' : 'cards fit'} this deck</b>
            {sets.length === 1 && <span className="muted small">From {sets[0]}</span>}
          </div>
          <FreshList deck={deck} fresh={fresh} onOpen={setOpen} />
          <div className="row">
            <button className="btn" onClick={() => onSwipeFresh(names)}>Swipe Them</button>
            <button className="link muted" onClick={() => dismiss(names.map(freshKey))}>Not Now</button>
          </div>
        </div>
      )}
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

/** The new cards, each with its picture, set and why it fits. Tap one for its details. */
function FreshList({ deck, fresh, onOpen }: { deck: Deck; fresh: FreshCard[]; onOpen: (name: string) => void }) {
  const [, setLoaded] = useState(0);
  // Home may not have the deck's or the new cards' data yet: load it so pictures and reasons show.
  useEffect(() => {
    let live = true;
    const main = deck.cards.filter((c) => c.board === 'main').map((c) => c.name);
    void getCards([...fresh.map((f) => f.name), ...main], { background: true }).then(() => live && setLoaded((n) => n + 1)).catch(() => undefined);
    return () => { live = false; };
  }, [deck.id, fresh.map((f) => f.name).join('|')]);
  const weights = deck.cards.some((c) => cached(c.name)) ? themeWeights(deck, cached) : undefined;
  return (
    <ul className="returns-new">
      {fresh.map((f) => {
        const c = cached(f.name);
        return (
          <li key={f.name}>
            <button className="returns-card" onClick={() => onOpen(f.name)}>
              {c ? <CardImage card={c} className="thumb" /> : <span className="thumb returns-noimg" />}
              <span className="returns-name">
                <b>{f.name}</b>
                {f.setName && <span className="muted small">{f.setName}</span>}
                <span className="small returns-why">{whyText(f, deck, weights)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Home: quiet "3 new" / "2 cheaper" pills on a deck row. Tapping shows the new cards (and price drops)
 * right there, each with why it fits; Swipe Them opens the deck straight into swiping them.
 */
export function ReturnPills({ deck, onOpen }: { deck: Deck; onOpen: (swipeNew?: string[]) => void }) {
  const settings = useStore((s) => s.settings);
  const dismiss = useReturns((s) => s.dismiss);
  const pend = usePending(deck, settings);
  const [sheet, setSheet] = useState(false);
  const [card, setCard] = useState<string>();
  const p = pillText(pend);
  if (!p.fresh && !p.drops && !sheet) return null;
  const title = [p.fresh && 'New cards fit this deck', p.drops && 'Cards you want got cheaper'].filter(Boolean).join(' · ');
  const { fresh, drops } = pend;
  const names = fresh.map((f) => f.name);
  const cur = settings.currency === 'eur' ? 'eur' : 'usd';
  const close = () => { setSheet(false); setCard(undefined); };
  const openCard = card ? cached(card) : undefined;
  return (
    <>
      {(p.fresh || p.drops) && (
        <button className="deck-pill returns-pill" title={title} aria-label={title} onClick={(e) => { e.stopPropagation(); setSheet(true); }}>
          {p.fresh && <span>✨ {p.fresh}</span>}
          {p.drops && <span>↓ {p.drops}</span>}
        </button>
      )}
      {sheet && (
        // On document.body: inside the deck row, the row's styles and clipping broke the sheet on phones.
        // Taps inside it must still not reach the deck row behind it (React bubbles through portals).
        createPortal(<div onClick={(e) => e.stopPropagation()}>
          <Sheet onClose={close} title={openCard ? undefined : deck.name}>
            {openCard ? (
              <>
                <button className="link" onClick={() => setCard(undefined)}>‹ Back</button>
                <CardDetails card={openCard} />
              </>
            ) : (
              <section className="returns returns-sheet" aria-label="New for this deck">
                {fresh.length > 0 && (
                  <>
                    <h5>✨ {fresh.length} new {fresh.length === 1 ? 'card fits' : 'cards fit'} this deck</h5>
                    <div className="row">
                      <button className="btn" onClick={() => { close(); onOpen(names); }}>Swipe {fresh.length === 1 ? 'It' : 'Them'}</button>
                      <button className="link muted" onClick={() => { dismiss(names.map(freshKey)); if (!drops.length) close(); }}>Not Now</button>
                    </div>
                    <FreshList deck={deck} fresh={fresh} onOpen={setCard} />
                  </>
                )}
                {drops.length > 0 && (
                  <>
                    <h5>Cheaper Now</h5>
                    <ul className="returns-drops">
                      {drops.map((d) => (
                        <li key={d.name}>
                          <button className="returns-name" onClick={() => setCard(d.name)}>
                            <b>{d.name}</b>
                            <span className="muted small">{BOARD[d.board]}</span>
                          </button>
                          <span className="returns-price"><s className="muted">{money(d.was, cur)}</s> {money(d.now, cur)}</span>
                        </li>
                      ))}
                    </ul>
                    <button className="link" onClick={() => { close(); onOpen(); }}>Open Deck</button>
                  </>
                )}
              </section>
            )}
          </Sheet>
        </div>, document.body)
      )}
    </>
  );
}
