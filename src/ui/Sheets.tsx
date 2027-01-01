import { Cap } from './Cap';
import { priceLabel, priceInfo, currency, money } from '../engine/budget';
import { priceHistory, priceMove, type PriceRow } from '../data/priceHistory';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons';
import { useBack } from './back';
import type { Card } from '../data/types';
import { tuning } from '../config/tuning';
import { getCard, cached, refreshLowPrices, shown, pauperView, refreshPdhPrints, fold } from '../data/cards';
import { rolesOf } from '../engine/roles';
import { definingThemes, themeLabel } from '../engine/themes';
import { gradeLines, type Scored } from '../engine/score';
import type { Side } from '../engine/themeBalance';
import { replacements } from '../engine/replace';
import { useStore } from '../state/store';
import { listsOf } from '../engine/lists';
import { useStats } from './hooks';
import { ManaCost, ManaText } from './Mana';
import { canPick, printLabel, shownPick } from '../data/printings';
import { lazyNamed, Lazy } from './lazy';
import { SwipeStack, CardImage, KeyHint, swipeVia } from './SwipeStack';

/**
 * Bottom sheet. Three ways out: the ✕ (always on screen), a tap above the sheet,
 * or a pull down from the top (when the sheet is scrolled to the top).
 * `side`: on a wide window it opens beside the card being swiped, which stays in view (Matt 2026-12-28).
 */
export function Sheet({ onClose, children, title, side, className }: { onClose: () => void; children: React.ReactNode; title?: string; side?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; on: boolean } | null>(null);
  const [dy, setDy] = useState(0);
  useBack(true, onClose);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const start = (e: React.TouchEvent) => { drag.current = { y: e.touches[0].clientY, on: (ref.current?.scrollTop ?? 0) <= 0 }; };
  const move = (e: React.TouchEvent) => {
    const d = drag.current;
    if (!d?.on) return;
    const delta = e.touches[0].clientY - d.y;
    if (delta < 0 && dy === 0) { d.on = false; return; } // scrolling up through the sheet, not closing it
    setDy(Math.max(0, delta));
  };
  const end = () => {
    if (dy > 90) onClose(); else setDy(0);
    drag.current = null;
  };
  return (
    <div className={'sheet-backdrop' + (side ? ' beside' : '')} onClick={onClose}>
      <div ref={ref} className={'sheet' + (className ? ' ' + className : '') + (dy ? ' dragging' : '')} style={dy ? { transform: `translateY(${dy}px)` } : undefined}
        onClick={(e) => e.stopPropagation()} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={end}>
        <div className="sheet-top">
          <div className="sheet-handle" />
          <button className="sheet-close" onClick={onClose} aria-label="Close" title="Close"><Icon name="close" size={18} /></button>
        </div>
        {title && <h3 className="sheet-title">{title}</h3>}
        {children}
      </div>
    </div>
  );
}

const roleLabel = (k: string) => tuning.roles.find((r) => r.key === k)?.label || k;

/** The card's price label, at its cheapest paper printing: looks it up (background lane) unless done this week. */
function useCheapestPrice(card: Card): string {
  const [, redraw] = useState(0);
  useEffect(() => {
    let live = true;
    refreshLowPrices([card.name], currency()).then((n) => { if (live && n) redraw((x) => x + 1); }).catch(() => undefined);
    // Pauper Commander decks: find the common printing to show (searched cards aren't in the deck's lookup yet).
    if (pauperView()) refreshPdhPrints([card.name], [], currency()).then((n) => { if (live && n) redraw((x) => x + 1); }).catch(() => undefined);
    return () => { live = false; };
  }, [card]);
  return priceLabel(card);
}

/** "↑ from $1.20 on Nov 30": how the cheapest paper price moved since it was first looked up on this device. */
function PriceTrend({ card }: { card: Card }) {
  const [rows, setRows] = useState<PriceRow[]>([]);
  const { value, approx } = priceInfo(card); // read on every draw: the price can arrive after the sheet opens
  useEffect(() => { let live = true; setRows([]); priceHistory(card.name).then((r) => live && setRows(r)); return () => { live = false; }; }, [card.name]);
  const move = priceMove(rows, currency(), approx ? null : value);
  if (!move) return null;
  const up = move.now > move.was;
  const day = new Date(move.day + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return <div className={'muted small price-trend ' + (up ? 'up' : 'down')}>{up ? '↑' : '↓'} from {money(move.was)} on {day}</div>;
}

/** "In your collection" when the card is in the imported collection. */
function OwnedNote({ name }: { name: string }) {
  const has = useStore((s) => s.settings.collection.length > 0 && s.settings.collection.some((n) => fold(n) === fold(name)));
  return has ? <div className="muted small owned-note">✓ In your collection</div> : null;
}

const PrintPicker = lazyNamed(() => import('./PrintPicker'), 'PrintPicker');

const ListPicker = lazyNamed(() => import('./ListPicker'), 'ListPicker');

/** Any card, anywhere: keep it on one of your lists. */
function SaveToList({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const on = useStore((s) => listsOf(s.packages).filter((l) => l.cards.includes(name)).length);
  return (
    <>
      <button className="btn ghost" onClick={() => setOpen(true)}>{on ? `✓ On ${on === 1 ? 'a List' : `${on} Lists`}` : 'Save to a List'}</button>
      {open && <Lazy quiet><ListPicker names={[name]} onClose={() => setOpen(false)} /></Lazy>}
    </>
  );
}

/** Quiet links under the card's facts: choose its printing (cards in the open deck only), and its Scryfall page. */
function CardLinks({ card }: { card: Card }) {
  const [open, setOpen] = useState(false);
  const mine = canPick(card.name);
  const pick = mine ? shownPick(card.name) : null;
  if (!mine && !card.scryfallUri) return null;
  return (
    <div className="card-links">
      {pick && <span className="muted small">{printLabel(pick)}</span>}
      {mine && <button className="link small" onClick={() => setOpen(true)}>{pick ? 'Change Printing' : 'Choose Printing'}</button>}
      {card.scryfallUri && <a className="link small" href={card.scryfallUri} target="_blank" rel="noreferrer">Scryfall</a>}
      {open && <Lazy quiet><PrintPicker card={card} picked={pick} onClose={() => setOpen(false)} /></Lazy>}
    </div>
  );
}

/** The drill-down: why this card, role tags, price, stats. */
export function CardDetails({ card: raw, scored, flags = [], actions }: { card: Card; scored?: Scored; flags?: string[]; actions?: React.ReactNode }) {
  useStore((s) => s.decks); // a new printing changes the picture and price here
  const card = shown(raw);
  const roles = rolesOf(card);
  const themes = definingThemes(card);
  const price = useCheapestPrice(raw);
  const text = (card.oracle || '').split('\n').filter((l) => l.trim());
  return (
    <div className="details">
      <div className="details-head">
        <CardImage card={card} className="thumb" zoom />
        <div>
          <h4>{card.name}</h4>
          <div className="details-type"><ManaCost cost={card.manaCost} className="details-cost" /><span>{card.typeLine}</span></div>
          <div className="muted small details-facts"><b>{price}</b>{card.edhrecRank ? ` · EDHREC #${card.edhrecRank}` : ''}</div>
          {!shownPick(raw.name) && <PriceTrend card={raw} />}
          <OwnedNote name={raw.name} />
          <CardLinks card={raw} />
        </div>
      </div>
      {flags.length > 0 && (
        <div className="flag-box">⚠ Would break your bracket: {flags.join(', ')}</div>
      )}
      {card.gameChanger && !flags.length && <div className="muted small">Game Changer</div>}
      {scored?.grades && <Grades scored={scored} />}
      {scored && scored.reasons.length > 0 && (
        <>
          <h5>Why This Card</h5>
          <ul className="reasons">{scored.reasons.slice(0, 6).map((r, i) => <li key={i}>{r}</li>)}</ul>
        </>
      )}
      {text.length > 0 && <div className="oracle">{text.map((line, i) => <p key={i}><ManaText text={line} /></p>)}</div>}
      {(roles.length > 0 || themes.length > 0) && (
        <dl className="details-tags">
          {roles.length > 0 && <><dt>Roles</dt><dd className="tags">{roles.map((r) => <span key={r} className="tag">{roleLabel(r)}</span>)}</dd></>}
          {themes.length > 0 && <><dt>Themes</dt><dd className="tags">{themes.map((t) => <span key={t} className="tag">{themeLabel(t)}</span>)}</dd></>}
        </dl>
      )}
      {scored && (
        <details className="score-debug">
          <summary>Score {scored.score.toFixed(2)}</summary>
          {scored.grades && tuning.quality.on && (
            <div>gates: want × {scored.grades.qGate.toFixed(2)} (quality {scored.grades.quality.toFixed(1)} vs bar {scored.grades.bar.toFixed(1)}), popularity × {scored.grades.fGate.toFixed(2)}</div>
          )}
          {Object.entries(scored.signals).map(([k, v]) => (
            <div key={k}>{k === 'staplePhase' ? 'staple: held back until core picks are in' : `${k}: ${v.toFixed(2)} × ${tuning.weights[k] ?? 0}`}</div>
          ))}
        </details>
      )}
      <div className="sheet-actions">
        {actions}
        <SaveToList name={raw.name} />
      </div>
    </div>
  );
}

/** The two grades: is it a good card, and does it fit this deck. A short meter and one plain sentence each. */
function Grades({ scored }: { scored: Scored }) {
  const g = scored.grades!, words = gradeLines(scored)!;
  const row = (label: string, v: number | undefined, text: string) => (
    <div className="grade">
      <div className="grade-head">
        <span>{label}</span>
        {v !== undefined && <span className="grade-meter" aria-hidden><span style={{ width: `${Math.max(4, v * 10)}%` }} className={v < 4 ? 'low' : v >= 7 ? 'high' : ''} /></span>}
        <span className="grade-num">{v === undefined ? 'n/a' : `${Math.round(v)}/10`}</span>
      </div>
      <div className="muted small">{text}</div>
    </div>
  );
  return (
    <div className="grades">
      {row('Quality', g.quality, words.quality)}
      {row('Fit', g.fit, words.fit)}
    </div>
  );
}

/** Ask for more of a theme's enablers or payoffs (tuning.themeBalance). The control lives on the Stats tab. */
export function themeSteerPatch(steer: Record<string, Side> | undefined, key: string, side: Side | undefined) {
  const next = { ...(steer || {}) };
  if (side) next[key] = side; else delete next[key];
  return { themeSteer: next };
}
/** Find Replacement (or long-press a deck card): a swipe stack of cards that do the same job at about the same mana and price. */
export function SwapSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, baseline, settings, identity, swapCard } = useStore();
  const [i, setI] = useState(0);
  const [detail, setDetail] = useState(false);
  const original = cached(name);
  const stack = useMemo(
    () => (deck && stats && original ? replacements(original, { deck, stats, baseline, settings, identity, pool, poolCards, landCards }) : []),
    [name], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!original) return null;
  const cur = stack[i];
  return (
    <Sheet onClose={onClose} title={`Replace ${original.name}`}>
      <div className="muted small center">Same job, similar cost. Swipe right to swap in for {original.name}.</div>
      <div className="swap-stage" onTouchStart={(e) => e.stopPropagation()}>
        {cur ? (
          <SwipeStack
            card={cur.card}
            allowUp={false}
            labels={{ right: 'Replace', left: 'Next' }}
            onTap={() => setDetail(true)}
            onSwipe={(dir) => {
              if (dir === 'right') { swapCard(original.name, cur.card.name); onClose(); }
              else setI(i + 1);
            }}
          />
        ) : (
          <div className="empty-note">No more replacements.</div>
        )}
      </div>
      {cur && (
        <div className="swipe-buttons">
          <Cap label="Next"><button className="round" onClick={() => swipeVia('left')} aria-label="Next">✕</button></Cap>
          <Cap label="Replace"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Replace">✓</button></Cap>
        </div>
      )}
      {cur && <KeyHint left="Next" right="Replace" maybe={false} undo={false} />}
      {detail && cur && <Sheet onClose={() => setDetail(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
    </Sheet>
  );
}

/** Tap the deck header: the commander card(s), plus the companion, big enough to read. DFCs keep their flip button. */
export function CommanderSheet({ names, companion, onClose, onBranch }: { names: string[]; companion?: string; onClose: () => void; /** On an open deck: branch off a commander. */ onBranch?: (name: string) => void }) {
  const all = [...names.map((n) => ({ n, label: names.length > 1 ? 'Commander' : '' })), ...(companion ? [{ n: companion, label: 'Companion' }] : [])];
  const [cards, setCards] = useState<Record<string, Card | undefined>>(() => Object.fromEntries(all.map(({ n }) => [n, cached(n)])));
  useEffect(() => {
    all.forEach(({ n }) => { if (!cards[n]) getCard(n).then((c) => c && setCards((m) => ({ ...m, [n]: c }))); });
  }, [names.join('|'), companion]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet onClose={onClose} title={names.length > 1 ? 'Commanders' : 'Commander'}>
      <div className={'cmdr-sheet' + (all.length > 1 ? ' multi' : '')}>
        {all.map(({ n, label }) => (
          <figure key={n}>
            {cards[n] ? <CardImage card={cards[n]!} className="cmdr-full" /> : <div className="cmdr-full card-img cmdr-loading">{n}</div>}
            {label && <figcaption className="muted small">{label}</figcaption>}
            {onBranch && cards[n] && label !== 'Companion' && <button className="btn ghost with-icon" onClick={() => onBranch(n)}><Icon name="fork" size={18} /> Branch Off</button>}
          </figure>
        ))}
      </div>
    </Sheet>
  );
}

export { CardZoom } from './SwipeStack';
