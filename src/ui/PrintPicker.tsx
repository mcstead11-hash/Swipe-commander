import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Card, Printing } from '../data/types';
import { fetchPrints, toPick, type PrintOption, type PrintPage } from '../data/printSearch';
import { printLabel } from '../data/printings';
import { fold } from '../data/cards';
import { priceLabel, priceOf } from '../engine/budget';
import { useStore } from '../state/store';
import { Sheet } from './Sheets';
import { Loader } from './Loader';
import { Pic } from './picture';

const PAGE = 30; // tiles added at a time: basics have hundreds, and phones run out of memory on that many pictures

/** Every paper printing of a card with its price. Tap one to use it in this deck; Default goes back to the cheapest price. */
export function PrintPicker({ card, picked, onClose }: { card: Card; picked: Printing | null; onClose: () => void }) {
  const setPrinting = useStore((s) => s.setPrinting);
  const [page, setPage] = useState<PrintPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [more, setMore] = useState<'' | 'busy' | 'failed'>('');
  const [sort, setSort] = useState<'new' | 'price'>('new');
  const [q, setQ] = useState('');
  const [count, setCount] = useState(PAGE);

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetchPrints(card.name).then((p) => { if (live) setPage(p); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [card.name, tries]);

  const list = useMemo(() => {
    const words = fold(q).split(' ').filter(Boolean);
    const hits = (page?.prints || []).filter((p) => {
      const text = fold(`${p.setName || ''} ${p.set} ${p.number || ''} ${p.year || ''} ${p.artist || ''}`);
      return words.every((w) => text.includes(w));
    });
    return sort === 'new' ? hits : [...hits].sort((a, b) => (priceOf(card, undefined, a) ?? Infinity) - (priceOf(card, undefined, b) ?? Infinity));
  }, [page, q, sort, card]);

  const choose = (p: PrintOption | null) => { setPrinting(card.name, p ? toPick(p) : null); onClose(); };
  const loadMore = async () => {
    if (count < list.length) { setCount(count + PAGE); return; }
    if (!page?.next) return;
    setMore('busy');
    try {
      const n = await fetchPrints(card.name, page.next);
      setPage({ ...n, prints: [...page.prints, ...n.prints] });
      setCount(count + PAGE);
      setMore('');
    } catch { setMore('failed'); }
  };

  const stop = (e: React.SyntheticEvent) => e.stopPropagation(); // a portal still bubbles to the card sheet behind it, which would drag along
  return createPortal(
    <div onClick={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}>
      <Sheet onClose={onClose} title="Choose a Printing">
        {failed ? (
          <div className="empty-note"><p>Couldn’t load the printings.</p><button className="btn small" onClick={() => setTries(tries + 1)}>Try Again</button></div>
        ) : !page ? <Loader what="printings" onRetry={() => setTries(tries + 1)} /> : (
          <>
            {page.prints.length > 6 && (
              <div className="print-tools">
                <input className="input" value={q} onChange={(e) => { setQ(e.target.value); setCount(PAGE); }} placeholder="Set, year or artist" aria-label="Filter printings" autoCorrect="off" spellCheck={false} />
                <div className="seg" role="radiogroup" aria-label="Sort printings">
                  {([['new', 'Newest'], ['price', 'Price']] as const).map(([v, l]) => (
                    <button key={v} role="radio" aria-checked={sort === v} className={sort === v ? 'on' : ''} onClick={() => { setSort(v); setCount(PAGE); }}>{l}</button>
                  ))}
                </div>
              </div>
            )}
            {picked && <button className="btn ghost small print-reset" onClick={() => choose(null)}>Use Default ({priceLabel(card, undefined, null)})</button>}
            <ul className="print-grid">
              {list.slice(0, count).map((p) => (
                <li key={p.id}>
                  <button className={'print-tile' + (picked?.id === p.id ? ' on' : '')} aria-pressed={picked?.id === p.id} onClick={() => choose(p)}>
                    <span className="gt"><Pic src={p.images[0]} alt={`${card.name}, ${printLabel(p)}`} loading="lazy" decoding="async" draggable={false} fallback={<span className="sc-fallback">{card.name}</span>} /></span>
                    <span className="print-name">{printLabel(p)}</span>
                    <span className="print-meta"><b>{priceLabel(card, undefined, p)}</b><span className="muted">{[p.year, p.foilOnly && 'Foil'].filter(Boolean).join(' · ')}</span></span>
                  </button>
                </li>
              ))}
            </ul>
            {!list.length && <p className="muted small">{q ? 'No printings match.' : 'No paper printings found.'}</p>}
            {(count < list.length || page.next) && (
              <button className="btn ghost wide" disabled={more === 'busy'} onClick={() => void loadMore()}>{more === 'busy' ? 'Loading…' : more === 'failed' ? 'Try Again' : 'Show More'}</button>
            )}
          </>
        )}
      </Sheet>
    </div>, document.body);
}
