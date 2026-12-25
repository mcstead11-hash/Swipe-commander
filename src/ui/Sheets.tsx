import { formatBlock, isPauper } from '../engine/pauper';
import { priceLabel, priceOf, budgetWarning, currency, money } from '../engine/budget';
import { priceHistory, priceMove } from '../data/priceHistory';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons';
import { useBack } from './back';
import type { Board, Card } from '../data/types';
import { tuning } from '../config/tuning';
import { autocomplete, getCard, cached, refreshLowPrices, shown, pauperView, refreshPdhPrints, fold, isSyntaxQuery, syntaxSearch, identityQuery } from '../data/cards';
import { rolesOf } from '../engine/roles';
import { definingThemes, themeLabel } from '../engine/themes';
import { scoreCard, excluded, gradeLines, type Scored } from '../engine/score';
import type { Side } from '../engine/themeBalance';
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
 */
export function Sheet({ onClose, children, title }: { onClose: () => void; children: React.ReactNode; title?: string }) {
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

/** "↑ from $1.20 on Nov 30": how the cheapest paper price moved since it was first looked up on this device. */
function PriceTrend({ name }: { name: string }) {
  const [move, setMove] = useState<ReturnType<typeof priceMove>>(null);
  useEffect(() => { let live = true; priceHistory(name).then((rows) => live && setMove(priceMove(rows, currency()))); return () => { live = false; }; }, [name]);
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

/** For cards in the open deck: which printing it shows, and a button to choose another. */
function PrintingLine({ card }: { card: Card }) {
  const [open, setOpen] = useState(false);
  const pick = shownPick(card.name);
  return (
    <div className="print-line">
      {pick && <span className="muted small">{printLabel(pick)}</span>}
      <button className="link small" onClick={() => setOpen(true)}>{pick ? 'Change Printing' : 'Choose Printing'}</button>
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
          {!shownPick(raw.name) && <PriceTrend name={raw.name} />}
          <OwnedNote name={raw.name} />
          {canPick(raw.name) && <PrintingLine card={raw} />}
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
          <h5>Roles</h5>
          <div className="tags">{roles.map((r) => <span key={r} className="tag">{roleLabel(r)}</span>)}</div>
        </>
      )}
      {themes.length > 0 && (
        <>
          <h5>Themes</h5>
          <div className="tags">{themes.map((t) => <span key={t} className="tag">{themeLabel(t)}</span>)}</div>
        </>
      )}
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
        <SaveToList name={raw.name} />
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
/** Scryfall syntax examples for Add Card (tap one to try it). */
export const SEARCH_TIPS: [string, string][] = [
  ['otag:ramp mv<=2', 'Cheap ramp'],
  ['t:creature o:"draw a card"', 'Creatures that draw'],
  ['otag:removal usd<1', 'Removal under $1'],
  ['o:sacrifice t:artifact', 'Artifacts that sacrifice'],
  ['kw:flying pow>=4', 'Big flyers'],
  ['is:gamechanger', 'Game Changers'],
];

export function SearchSheet({ onClose, board = 'main' }: { onClose: () => void; board?: Board }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [found, setFound] = useState<{ q: string; cards: Card[]; total: number; error?: string; warning?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [anyColor, setAnyColor] = useState(false);
  const [tips, setTips] = useState(false);
  const [preview, setPreview] = useState<Card | null>(null);
  const addCard = useStore((s) => s.addCard);
  const identity = useStore((s) => s.identity);
  const { deck, stats } = useStats();
  const warn = preview && deck && stats ? formatBlock(preview, deck) || (board === 'main' ? budgetWarning(preview, deck, stats.price) : null) : null;
  const syntax = isSyntaxQuery(q);
  const scope = ['f:commander', 'game:paper', anyColor ? '' : `id<=${identityQuery(identity)}`, deck && isPauper(deck) ? 'f:paupercommander' : ''].filter(Boolean).join(' ');
  useEffect(() => {
    if (syntax) {
      setHits([]);
      if (!q.trim()) return;
      setBusy(true);
      let live = true;
      const t = setTimeout(async () => { const r = await syntaxSearch(q, scope); if (live) { setFound({ q, ...r }); setBusy(false); } }, 500);
      return () => { live = false; clearTimeout(t); };
    }
    setFound(null); setBusy(false);
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q, syntax, scope]);
  const inDeck = (name: string) => deck?.cards.find((c) => c.name === name);
  const where = (name: string) => { const dc = inDeck(name); return dc ? (dc.board === 'main' ? 'In deck' : dc.board === 'side' ? 'Sideboard' : 'Maybe') : null; };
  return (
    <Sheet onClose={onClose} title="Add a Card">
      <input autoFocus className="input" placeholder="Card name, or t:creature mv<=2" value={q} onChange={(e) => { setQ(e.target.value); setPreview(null); }}
        aria-label="Card name or Scryfall search" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <div className="row wrap search-opts">
        <button className="link small" onClick={() => setTips(!tips)} aria-expanded={tips}>{tips ? 'Hide Search Tips' : 'Search Tips'}</button>
        {syntax && <button className={'chip small' + (anyColor ? '' : ' on')} aria-pressed={!anyColor} onClick={() => setAnyColor(!anyColor)}>Your Colors Only</button>}
      </div>
      {tips && !preview && (
        <div className="search-tips">
          <p className="muted small">Type Scryfall search words. <a href="https://scryfall.com/docs/syntax" target="_blank" rel="noopener">All of them</a></p>
          <div className="row wrap">{SEARCH_TIPS.map(([t, l]) => <button key={t} className="chip small" title={t} onClick={() => { setQ(t); setTips(false); }}>{l}</button>)}</div>
        </div>
      )}
      {preview ? (
        <CardDetails card={preview} actions={
          <>
            {warn && <div className="muted small">{warn}. You can still add it.</div>}
            <button className="btn" onClick={async () => { await addCard(preview.name, 'search', board); onClose(); }}>Add to Deck</button>
            <button className="btn ghost" onClick={async () => { await addCard(preview.name, 'search', 'maybe'); onClose(); }}>Maybe</button>
            <button className="btn ghost" onClick={async () => { await addCard(preview.name, 'search', 'side'); onClose(); }}>Sideboard</button>
            <button className="btn ghost" onClick={() => setPreview(null)}>Back</button>
          </>
        } />
      ) : syntax ? (
        <>
          {busy && <p className="muted small">Searching…</p>}
          {!busy && found?.error && <div className="flag-box">{found.error}</div>}
          {!busy && found && !found.error && (
            <p className="muted small">{found.total ? `${found.total.toLocaleString()} card${found.total === 1 ? '' : 's'}${found.total > found.cards.length ? `, top ${found.cards.length} shown` : ''}` : 'No cards match.'}{found.warning ? ` ${found.warning}` : ''}</p>
          )}
          {!busy && found && (
            <ul className="list search-results">
              {found.cards.map((c) => (
                <li key={c.name} onClick={() => setPreview(c)}>
                  <span className="sr-name">{c.name}{where(c.name) && <span className="muted small"> · {where(c.name)}</span>}</span>
                  <ManaCost cost={c.manaCost} />
                </li>
              ))}
            </ul>
          )}
        </>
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
    const maxPrice = (priceOf(original, undefined, null) ?? 1) * tuning.swap.priceFactor + tuning.swap.priceSlack;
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
