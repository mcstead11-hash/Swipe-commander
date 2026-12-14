import { useEffect, useState } from 'react';
import type { Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached } from '../data/cards';
import { useStore } from '../state/store';
import { checkDeck, usePending, useReturns } from '../state/returns';
import { dropKey, freshKey, pillText, type PriceDrop } from '../engine/returns';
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
  const lead = names.slice(0, 2).join(', ') + (names.length > 2 ? ` and ${names.length - 2} more` : '');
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
            <span className="muted small">{sets.length === 1 ? `From ${sets[0]}: ` : ''}{lead}</span>
          </div>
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

/** Home: quiet "3 new" / "2 cheaper" pills on a deck row. Tapping opens the deck's Overview. */
export function ReturnPills({ deck, onOpen }: { deck: Deck; onOpen: () => void }) {
  const settings = useStore((s) => s.settings);
  const p = pillText(usePending(deck, settings));
  if (!p.fresh && !p.drops) return null;
  const title = [p.fresh && 'New cards fit this deck', p.drops && 'Cards you want got cheaper'].filter(Boolean).join(' · ');
  return (
    <button className="deck-pill returns-pill" title={title} onClick={(e) => { e.stopPropagation(); onOpen(); }}>
      {p.fresh && <span>✨ {p.fresh}</span>}
      {p.drops && <span>↓ {p.drops}</span>}
    </button>
  );
}
