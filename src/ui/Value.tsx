import { useMemo, useState } from 'react';
import type { Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { useStore } from '../state/store';
import { currency, money } from '../engine/budget';
import { missingText, ownership, valueChange, type PricePoint } from '../engine/collection';
import { Bar } from './StatsView';

const shortDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Deck value over time: one 2px line, dot on the latest point, a hover/tap readout. One series, so no legend. */
export function ValueLine({ points }: { points: PricePoint[] }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 300, H = 64, P = 6;
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const span = hi - lo || 1;
  const x = (i: number) => P + (points.length < 2 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (points.length - 1));
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - fx) < Math.abs(x(best) - fx)) best = i; });
    setAt(best);
  };
  const shown = at ?? points.length - 1;
  const p = points[shown];
  return (
    <div className="value-line">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Deck value from ${money(points[0].v, points[0].c)} on ${shortDay(points[0].d)} to ${money(p.v, p.c)}`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} className="vl-base" />
        <path d={path} className="vl-path" vectorEffect="non-scaling-stroke" />
        {at != null && <line x1={x(shown)} x2={x(shown)} y1={P} y2={H - P} className="vl-cross" vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="vl-dot" style={{ left: `${(x(shown) / W) * 100}%`, top: `${(y(p.v) / H) * 100}%` }} />
      <div className="vl-read small"><b>{money(p.v, p.c, 0)}</b> <span className="muted">{shortDay(p.d)}</span></div>
    </div>
  );
}

/** Stats tab: what the deck is worth over time, and what you own vs still need. */
export function ValueSection({ deck, stats, onOpenCard }: { deck: Deck; stats: DeckStats; onOpenCard: (name: string) => void }) {
  const collection = useStore((s) => s.settings.collection);
  const cur = currency();
  const own = useMemo(() => (collection.length ? ownership(deck, collection, cur) : null), [deck, collection, cur, stats.price]);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const points = (deck.priceLog || []).filter((p) => p.c === cur);
  const first = valueChange(deck.priceLog, cur)?.from;
  const change = first ? { from: first, diff: Math.round(stats.price - first.v) } : null;
  const copy = async () => {
    if (!own) return;
    try { await navigator.clipboard.writeText(missingText(own)); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt('Copy the list', missingText(own)); }
  };
  if (!stats.price && !own) return null;
  return (
    <>
      <h5>Value</h5>
      <div className="value-head">
        <b className="value-now">{money(stats.price, cur, 0)}</b>
        {change && change.diff !== 0 && (
          <span className={'small value-diff ' + (change.diff > 0 ? 'up' : 'down')}>{change.diff > 0 ? '↑' : '↓'} {money(Math.abs(change.diff), cur, 0)} since {shortDay(change.from.d)}</span>
        )}
      </div>
      {points.length >= 2 ? <ValueLine points={points} /> : <p className="muted small">Cheapest paper prices. A value line builds up as you come back.</p>}

      {own ? (
        <>
          <button className={'bar-button' + (open ? ' on' : '')} onClick={() => setOpen(!open)}>
            <Bar overOk have={own.owned} want={Math.max(1, own.total)} label="Cards You Own" right={`${own.owned} / ${own.total}`} />
          </button>
          {open && (
            <div className="stats-drawer">
              {own.missing.length ? (
                <>
                  <p className="small">Missing {own.missing.reduce((n, l) => n + l.qty, 0)}, about {money(own.missingCost, cur, 0)}.</p>
                  <ul className="deck-list stats-list">
                    {own.missing.map((l) => (
                      <li key={l.name} className="deck-row" onClick={() => onOpenCard(l.name)}>
                        <span className="name">{l.qty > 1 ? `${l.qty} ` : ''}{l.name}</span>
                        <span className="muted small">{l.price == null ? '' : money(l.price * l.qty, cur)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="row"><button className="btn ghost wide" onClick={copy}>{copied ? '✓ Copied' : 'Copy Missing List'}</button></div>
                </>
              ) : <p className="small">You own every card. Basics count as owned.</p>}
            </div>
          )}
        </>
      ) : <p className="muted small">Import your collection in Profile to see what you own.</p>}
    </>
  );
}
