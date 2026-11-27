import { useState } from 'react';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import type { Card, DeckCard } from '../data/types';
import { useStats, longPress } from './hooks';
import { Sheet, CardDetails, SwapSheet, SearchSheet } from './Sheets';
import { CardImage, GcStamp, Zoomable } from './SwipeStack';
import { ApplyPackageSheet } from './Packages';
import { PlaytestSheet } from './Playtest';
import { CopyExport } from './CopyExport';
import { LookingForSheet } from './LookingFor';
import { companionRule, companionBlock } from '../engine/companion';
import { FinishSheet } from './Finish';
import { isStarPick } from '../engine/swipe';
import { ManaCost } from './Mana';

const GROUPS = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'];
function groupOf(c?: Card) {
  if (!c) return 'Other';
  const front = c.typeLine.split(' // ')[0];
  return GROUPS.find((g) => front.includes(g)) || 'Other';
}

/** Small art from Scryfall's tiny card image (a few KB), cropped to the art box. */
const thumbOf = (c?: Card) => c?.images[0]?.replace('/normal/', '/small/');

/** Quiet ★ for star picks (definitely yes, ★ perfect fit, 🎯). */
const StarMark = () => <span className="star-pick" title="Star pick: a perfect fit that steers your suggestions" aria-label="Star pick">★</span>;

/** One-tap move between the deck and the Maybe Deck. Stops the row's tap / long-press from firing. */
function MoveBtn({ to, onMove }: { to: 'main' | 'maybe'; onMove: () => void }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <button className={'move-btn ' + to} onPointerDown={stop} onPointerUp={stop} onPointerMove={stop}
      onClick={(e) => { e.stopPropagation(); onMove(); }}
      aria-label={to === 'main' ? 'Move into the deck' : 'Move to the Maybe Deck'} title={to === 'main' ? 'Move into the deck' : 'Move to the Maybe Deck'}>
      {to === 'main' ? '↑' : '↓'}
    </button>
  );
}

function Row({ dc, star, onTap, onLong, onHover, onMove }: { dc: DeckCard; star?: boolean; onTap: () => void; onLong: () => void; onHover: (name: string | null, e?: React.MouseEvent) => void; onMove?: () => void }) {
  const card = cached(dc.name);
  const thumb = thumbOf(card);
  return (
    <li className="deck-row" {...longPress(onLong, onTap)} onMouseEnter={(e) => onHover(dc.name, e)} onMouseMove={(e) => onHover(dc.name, e)} onMouseLeave={() => onHover(null)}>
      <Zoomable card={thumb ? card : undefined} className="row-art">{thumb && <img src={thumb} alt="" loading="lazy" decoding="async" draggable={false} />}</Zoomable>
      <span className="name">{dc.qty > 1 && <span className="qty">{dc.qty}×</span>}{dc.name}{star && <> <StarMark /></>}{card?.gameChanger && <> <GcStamp small /></>}</span>
      {card && <ManaCost cost={card.manaCost} />}
      {onMove && <MoveBtn to={dc.board === 'maybe' ? 'main' : 'maybe'} onMove={onMove} />}
    </li>
  );
}

/** Stacked view: overlapping card images with the title bar showing; hover lifts the stack below to reveal a card. */
function StackCard({ dc, star, onTap, onLong, onMove }: { dc: DeckCard; star?: boolean; onTap: () => void; onLong: () => void; onMove?: () => void }) {
  const card = cached(dc.name);
  return (
    <li className="sc" {...longPress(onLong, onTap)} title={dc.name}>
      {card?.images[0] ? <img src={card.images[0]} alt={dc.name} loading="lazy" decoding="async" draggable={false} /> : <span className="sc-fallback">{dc.name}</span>}
      {dc.qty > 1 && <span className="sc-qty">{dc.qty}×</span>}
      {star && <span className="sc-star"><StarMark /></span>}
      {onMove && <span className="sc-move"><MoveBtn to={dc.board === 'maybe' ? 'main' : 'maybe'} onMove={onMove} /></span>}
    </li>
  );
}

type DeckLayout = 'list' | 'stacks';
const LAYOUT_KEY = 'sf.deckLayout';
const loadLayout = (): DeckLayout => { try { return localStorage.getItem(LAYOUT_KEY) === 'stacks' ? 'stacks' : 'list'; } catch { return 'list'; } };

/** Desktop only: hovering a row shows the card next to the cursor. */
function HoverPreview({ name, x, y }: { name: string; x: number; y: number }) {
  const card = cached(name);
  if (!card?.images[0]) return null;
  const left = x + 24 + 250 > innerWidth ? x - 24 - 250 : x + 24;
  const top = Math.max(8, Math.min(y - 170, innerHeight - 358));
  return <img className="hover-preview" src={card.images[0]} alt="" style={{ left, top }} />;
}

export function DeckView() {
  const { deck, stats } = useStats();
  const { removeCard, moveBoard, undo, unstar } = useStore();
  const toggle = (dc: DeckCard) => moveBoard(dc.name, dc.board === 'maybe' ? 'main' : 'maybe');
  const [open, setOpen] = useState<string | null>(null);
  const [swap, setSwap] = useState<string | null>(null);
  const [search, setSearch] = useState(false);
  const [pkgs, setPkgs] = useState(false);
  const [playtest, setPlaytest] = useState(false);
  const [lookingFor, setLookingFor] = useState(false);
  const [finish, setFinish] = useState(false);
  const [layout, setLayoutState] = useState<DeckLayout>(loadLayout);
  const setLayout = (l: DeckLayout) => { setLayoutState(l); try { localStorage.setItem(LAYOUT_KEY, l); } catch { /* private mode */ } };
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const onHover = (name: string | null, e?: React.MouseEvent) => { if (canHover) setHover(name && e ? { name, x: e.clientX, y: e.clientY } : null); };
  if (!deck || !stats) return null;
  const main = deck.cards.filter((c) => c.board === 'main');
  const maybe = deck.cards.filter((c) => c.board === 'maybe');
  const grouped = new Map<string, DeckCard[]>();
  for (const dc of main) {
    const g = groupOf(cached(dc.name));
    grouped.set(g, [...(grouped.get(g) || []), dc]);
  }
  const star = (name: string) => isStarPick(deck, name);
  const openCard = open ? cached(open) : undefined;
  const openDc = deck.cards.find((c) => c.name === open);
  return (
    <div className="pad">
      <div className="commanders">
        {deck.commanders.map((n) => {
          const c = cached(n);
          return c ? <div key={n} className="cmdr" onClick={() => setOpen(n)}><CardImage card={c} className="thumb" /><span>{n}</span></div> : <div key={n}>{n}</div>;
        })}
        {deck.companion && <div className="muted small">Companion: {deck.companion}{companionRule(deck.companion) ? ` · ${companionRule(deck.companion)!.rule}` : ''}</div>}
      </div>
      {(() => {
        if (!companionRule(deck.companion)) return null;
        const all = [...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)].map((n) => cached(n)).filter((c): c is NonNullable<typeof c> => !!c);
        const bad = all.map((c) => [c.name, companionBlock(c, deck.companion, all)] as const).filter(([, why]) => why);
        return bad.length ? (
          <div className="flag-box">
            {bad.length} card{bad.length > 1 ? 's' : ''} break {deck.companion!.split(',')[0]}'s rule: {bad.map(([n, why]) => `${n} (${why})`).join(', ')}
          </div>
        ) : null;
      })()}
      <button className="btn find-btn wide" onClick={() => setLookingFor(true)}>🎯 Find What I'm Looking For<span className="muted small">Search a card, get more like it</span></button>
      <div className="row">
        <button className="btn ghost wide" onClick={() => setSearch(true)}>+ Search a Card</button>
        <button className="btn ghost wide" onClick={() => setPkgs(true)}>+ Add a Package</button>
      </div>
      <div className="row">
        <button className="btn ghost wide" onClick={() => setFinish(true)}>✨ Finish My Deck</button>
        <button className="btn ghost wide" onClick={() => setPlaytest(true)}>🃏 Playtest Hand</button>
      </div>
      <CopyExport />
      {deck.history[deck.history.length - 1]?.kind === 'finish' && (
        <button className="link small" onClick={undo}>Undo Finish (remove the {(deck.history[deck.history.length - 1] as { added: number }).added} cards it added)</button>
      )}
      {(() => {
        const last = deck.history[deck.history.length - 1];
        return last?.kind === 'board'
          ? <button className="link small" onClick={undo}>Undo: move {last.name} back to {last.from === 'main' ? 'the deck' : 'the Maybe Deck'}</button>
          : null;
      })()}
      <div className="deck-view-bar">
        <p className="muted small">Tap a card for details. Long-press to find a replacement. ↓ moves it to the Maybe Deck.{deck.vision?.perfect?.some((n) => deck.cards.some((c) => c.name === n)) ? ' ★ marks your star picks.' : ''}</p>
        <div className="seg" role="tablist" aria-label="Deck view">
          <button role="tab" aria-selected={layout === 'list'} className={layout === 'list' ? 'on' : ''} onClick={() => setLayout('list')}>List</button>
          <button role="tab" aria-selected={layout === 'stacks'} className={layout === 'stacks' ? 'on' : ''} onClick={() => setLayout('stacks')}>Stacks</button>
        </div>
      </div>
      {layout === 'stacks' ? (
        <div className="deck-stacks">
          {[...GROUPS, 'Other'].filter((g) => grouped.has(g)).map((g) => (
            <section key={g} className="stack-col">
              <h5>{g} <span className="muted">{grouped.get(g)!.reduce((s, c) => s + c.qty, 0)}</span></h5>
              <ul>{grouped.get(g)!.sort((a, b) => (cached(a.name)?.mv || 0) - (cached(b.name)?.mv || 0)).map((dc) => <StackCard key={dc.name} dc={dc} star={star(dc.name)} onTap={() => setOpen(dc.name)} onLong={() => setSwap(dc.name)} />)}</ul>
            </section>
          ))}
          {maybe.length > 0 && (
            <section className="stack-col maybe">
              <h5>Maybe Deck <span className="muted">{maybe.length}</span></h5>
              <ul>{maybe.map((dc) => <StackCard key={dc.name} dc={dc} star={star(dc.name)} onTap={() => setOpen(dc.name)} onLong={() => setSwap(dc.name)} onMove={() => toggle(dc)} />)}</ul>
            </section>
          )}
        </div>
      ) : (
      <div className="deck-groups">
      {[...GROUPS, 'Other'].filter((g) => grouped.has(g)).map((g) => (
        <section key={g} className="deck-group">
          <h5>{g} <span className="muted">{grouped.get(g)!.reduce((s, c) => s + c.qty, 0)}</span></h5>
          <ul className="deck-list">
            {grouped.get(g)!.sort((a, b) => (cached(a.name)?.mv || 0) - (cached(b.name)?.mv || 0)).map((dc) => (
              <Row key={dc.name} dc={dc} star={star(dc.name)} onTap={() => setOpen(dc.name)} onLong={() => setSwap(dc.name)} onHover={onHover} onMove={() => toggle(dc)} />
            ))}
          </ul>
        </section>
      ))}
      <section className="deck-group maybe-deck">
          <h5>Maybe Deck <span className="muted">{maybe.length}</span></h5>
          {!maybe.length && <p className="muted small">Cards you mark Maybe land here. Tap ↓ on a deck card to move it here, ↑ to move it back.</p>}
          <ul className="deck-list maybe">
            {maybe.map((dc) => <Row key={dc.name} dc={dc} star={star(dc.name)} onTap={() => setOpen(dc.name)} onLong={() => setSwap(dc.name)} onHover={onHover} onMove={() => toggle(dc)} />)}
          </ul>
      </section>
      </div>
      )}
      {hover && !open && layout === 'list' && <HoverPreview {...hover} />}
      {openCard && (
        <Sheet onClose={() => setOpen(null)}>
          <CardDetails card={openCard} actions={openDc && (
            <>
              {openDc.board === 'maybe'
                ? <button className="btn" onClick={() => { moveBoard(openDc.name, 'main'); setOpen(null); }}>Move to Deck</button>
                : <button className="btn ghost" onClick={() => { moveBoard(openDc.name, 'maybe'); setOpen(null); }}>To Maybe</button>}
              {star(openDc.name) && <button className="btn ghost" onClick={() => { unstar(openDc.name); setOpen(null); }}>Unstar</button>}
              <button className="btn ghost" onClick={() => { setSwap(openDc.name); setOpen(null); }}>Find Replacement</button>
              <button className="btn danger" onClick={() => { removeCard(openDc.name); setOpen(null); }}>Remove</button>
            </>
          )} />
        </Sheet>
      )}
      {swap && <SwapSheet name={swap} onClose={() => setSwap(null)} />}
      {search && <SearchSheet onClose={() => setSearch(false)} />}
      {pkgs && <ApplyPackageSheet onClose={() => setPkgs(false)} />}
      {finish && <FinishSheet onClose={() => setFinish(false)} />}
      {playtest && <PlaytestSheet onClose={() => setPlaytest(false)} />}
      {lookingFor && <LookingForSheet onClose={() => setLookingFor(false)} />}
    </div>
  );
}
