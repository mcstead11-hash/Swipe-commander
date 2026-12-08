import { formatBlock } from '../engine/pauper';
import { priceLabel, priceOf, budgetWarning, currency } from '../engine/budget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons';
import type { Card } from '../data/types';
import { tuning } from '../config/tuning';
import { autocomplete, getCard, cached, refreshLowPrices, shown, pauperView, refreshPdhPrints } from '../data/cards';
import { rolesOf, roleSource } from '../engine/roles';
import { definingThemes, themeLabel } from '../engine/themes';
import { scoreCard, excluded, gradeLines, type Scored } from '../engine/score';
import type { Side } from '../engine/themeBalance';
import { useStore } from '../state/store';
import { useStats } from './hooks';
import { ManaCost, ManaText } from './Mana';
import { SwipeStack, CardImage, KeyHint, swipeVia } from './SwipeStack';

/**
 * Bottom sheet. Three ways out: the ✕ (always on screen), a tap above the sheet,
 * or a pull down from the top (when the sheet is scrolled to the top).
 */
export function Sheet({ onClose, children, title }: { onClose: () => void; children: React.ReactNode; title?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; on: boolean } | null>(null);
  const [dy, setDy] = useState(0);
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
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={ref} className={'sheet' + (dy ? ' dragging' : '')} style={dy ? { transform: `translateY(${dy}px)` } : undefined}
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

/** The drill-down: why this card, role tags, price, stats. */
export function CardDetails({ card: raw, scored, flags = [], actions, extra }: { card: Card; scored?: Scored; flags?: string[]; actions?: React.ReactNode; extra?: React.ReactNode }) {
  const card = shown(raw);
  const roles = rolesOf(card);
  const themes = definingThemes(card);
  const price = useCheapestPrice(raw);
  return (
    <div className="details">
      <div className="details-head">
        <CardImage card={card} className="thumb" zoom />
        <div>
          <h4>{card.name}</h4>
          <ManaCost cost={card.manaCost} className="details-cost" />
          <div className="muted">{card.typeLine}</div>
          <div className="stat-row">
            <span>MV {card.mv}</span>
            <span>{price}</span>
            {card.edhrecRank && <span>EDHREC #{card.edhrecRank}</span>}
          </div>
        </div>
      </div>
      {flags.length > 0 && (
        <div className="flag-box">⚠ Would break your bracket: {flags.join(', ')}</div>
      )}
      {card.gameChanger && !flags.length && <div className="muted small">Game Changer</div>}
      {scored?.grades && <Grades scored={scored} />}
      {scored && scored.reasons.length > 0 && (
        <>
          <h5>Why this card</h5>
          <ul className="reasons">{scored.reasons.slice(0, 6).map((r, i) => <li key={i}>{r}</li>)}</ul>
        </>
      )}
      {roles.length > 0 && (
        <>
          <h5>Roles <span className="muted small">({roleSource(card) === 'otag' ? 'Scryfall tags' : 'from card text'})</span></h5>
          <div className="tags">{roles.map((r) => <span key={r} className="tag">{roleLabel(r)}</span>)}</div>
        </>
      )}
      {themes.length > 0 && (
        <>
          <h5>Themes</h5>
          <div className="tags">{themes.map((t) => <span key={t} className="tag">{themeLabel(t)}</span>)}</div>
        </>
      )}
      {extra}
      <p className="oracle"><ManaText text={card.oracle} /></p>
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
        {card.scryfallUri && <a className="btn ghost" href={card.scryfallUri} target="_blank" rel="noreferrer">Scryfall</a>}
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
/** Search any card and add it. */
export function SearchSheet({ onClose, board = 'main' }: { onClose: () => void; board?: 'main' | 'maybe' }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [preview, setPreview] = useState<Card | null>(null);
  const addCard = useStore((s) => s.addCard);
  const { deck, stats } = useStats();
  const warn = preview && deck && stats ? formatBlock(preview, deck) || (board === 'main' ? budgetWarning(preview, deck, stats.price) : null) : null;
  useEffect(() => {
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <Sheet onClose={onClose} title="Add a card">
      <input autoFocus className="input" placeholder="Card name" value={q} onChange={(e) => setQ(e.target.value)} />
      {preview ? (
        <CardDetails card={preview} actions={
          <>
            {warn && <div className="muted small">{warn}. You can still add it.</div>}
            <button className="btn" onClick={async () => { await addCard(preview.name, 'search', board); onClose(); }}>Add to Deck</button>
            <button className="btn ghost" onClick={async () => { await addCard(preview.name, 'search', 'maybe'); onClose(); }}>Maybe</button>
            <button className="btn ghost" onClick={() => setPreview(null)}>Back</button>
          </>
        } />
      ) : (
        <ul className="list">
          {hits.slice(0, 12).map((h) => (
            <li key={h} onClick={async () => { const c = await getCard(h); if (c) setPreview(c); }}>{h}</li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** Find Replacement (or long-press a deck card): a swipe stack of cards that do the same job at about the same mana and price. */
export function SwapSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, baseline, settings, identity, swapCard } = useStore();
  const [i, setI] = useState(0);
  const [detail, setDetail] = useState(false);
  const original = cached(name);
  const stack = useMemo(() => {
    if (!deck || !stats || !original) return [];
    const roles = rolesOf(original);
    const was = priceOf(original);
    const maxPrice = (was ?? 1) * tuning.swap.priceFactor + tuning.swap.priceSlack;
    const src = original.isLand ? landCards : poolCards;
    return src
      .filter((c) => c.name !== original.name && !excluded(c, deck, stats, identity, was ?? 0)) // the swapped-out card's price is freed
      .filter((c) => original.isLand || Math.abs(c.mv - original.mv) <= tuning.swap.mvRange)
      .filter((c) => (priceOf(c) ?? 0) <= maxPrice)
      .filter((c) => !roles.length || rolesOf(c).some((r) => roles.includes(r)))
      .map((c) => scoreCard(c, pool.get(c.name), { deck, stats, baseline, settings }))
      .sort((a, b) => b.score - a.score)
      .slice(0, tuning.swap.size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  if (!original) return null;
  const cur = stack[i];
  return (
    <Sheet onClose={onClose} title={`Replace ${original.name}`}>
      <div className="muted small center">Cards that do the same job at about the same cost. Swipe right to put one in place of {original.name}, left to see the next.</div>
      <div className="swap-stage">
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
          <div className="empty-note">No more replacements in this role and price range.</div>
        )}
      </div>
      {cur && (
        <div className="swipe-buttons">
          <button className="round" onClick={() => swipeVia('left')} aria-label="Next">✕</button>
          <button className="round yes" onClick={() => swipeVia('right')} aria-label="Replace">✓</button>
        </div>
      )}
      {cur && <KeyHint left="Next" right="Replace" maybe={false} undo={false} />}
      {detail && cur && <Sheet onClose={() => setDetail(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
    </Sheet>
  );
}

/** Tap the deck header: the commander card(s), plus the companion, big enough to read. DFCs keep their flip button. */
export function CommanderSheet({ names, companion, onClose }: { names: string[]; companion?: string; onClose: () => void }) {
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
          </figure>
        ))}
      </div>
    </Sheet>
  );
}

export { CardZoom } from './SwipeStack';
