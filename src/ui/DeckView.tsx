import { FinishButton } from './FinishButton';
import { LEVEL, useBack } from './back';
import { Pic } from './picture';
import { isPauper, legalInPauper } from '../engine/pauper';
import { useMemo, useState } from 'react';
import { tappedSplit } from '../engine/tapped';
import { useStore } from '../state/store';
import { cached, fold, shown } from '../data/cards';
import type { Card, DeckCard } from '../data/types';
import { useStats, longPress } from './hooks';
import { Sheet, CardDetails, SwapSheet } from './Sheets';
import { SearchSheet } from './AddCard';
import { GcStamp } from './SwipeStack';
import { ApplyPackageSheet } from './Packages';
import { PlaytestSheet } from './Playtest';
import { TokenStrip } from './Tokens';
import { useCopyDeck } from './CopyExport';
import { BuyMissingItems } from './BuyMissing';
import { LookingForSheet } from './LookingFor';
import { companionRule, companionBlock } from '../engine/companion';
import { lazyNamed, Lazy } from './lazy';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
const GamesSheet = lazyNamed(() => import('./Games'), 'GamesSheet');
const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');
import { isStarPick } from '../engine/swipe';
import { maxCopies } from '../engine/copies';
import { rolesOf } from '../engine/roles';
import { fmt } from '../engine/stats';
import { deckTypeCounts, hasType } from '../engine/analytics';
import { money } from '../engine/budget';
import { tuning } from '../config/tuning';
import { ManaCost } from './Mana';
import { Icon } from './Icons';
import { BracketPill } from './BracketWhy';
import { BoardPicker, TagEditor } from './Tags';
import { BulkBar } from './BulkBar';
import { OffColorBox } from './ChangeCommander';
import { offColor } from '../engine/commander';
import { bulkLabel, refKey } from '../engine/bulk';
import { ownedSet, owns } from '../engine/collection';
import { canLogGames } from '../engine/games';
import { DeckNotesRow } from './DeckNotes';

/* ---------- grouping (like a deck site: by type, mana value or job) ---------- */

export type GroupBy = 'type' | 'mv' | 'role' | 'tag';
export type SortBy = 'mv' | 'name';
export type DeckLayout = 'list' | 'grid' | 'stacks';

const TYPES: [string, string][] = [
  ['Creature', 'Creatures'], ['Planeswalker', 'Planeswalkers'], ['Battle', 'Battles'], ['Instant', 'Instants'],
  ['Sorcery', 'Sorceries'], ['Artifact', 'Artifacts'], ['Enchantment', 'Enchantments'], ['Land', 'Lands'],
];
const frontType = (c: Card) => c.typeLine.split(' // ')[0];
const isLandCard = (c: Card) => /\bLand\b/.test(frontType(c));

/** The group a card sits in, and that group's sort position. */
export function groupOf(c: Card | undefined, by: GroupBy, dc?: Pick<DeckCard, 'tags'>): { key: string; order: number } {
  // By tag: a card's first tag is its category; untagged cards fall back to their type group, after the tags.
  if (by === 'tag') {
    const t = dc?.tags?.[0];
    if (t) return { key: t, order: 0 };
    const g = groupOf(c, 'type');
    return { key: g.key, order: 100 + g.order };
  }
  if (!c) return { key: 'Other', order: 99 };
  if (by === 'type') {
    // Any card whose front face is a land (artifact lands, Dryad Arbor, enchantment lands) sits under Lands.
    const i = isLandCard(c) ? TYPES.length - 1 : TYPES.findIndex(([t]) => frontType(c).includes(t));
    return i < 0 ? { key: 'Other', order: 98 } : { key: TYPES[i][1], order: i };
  }
  if (isLandCard(c)) return { key: 'Lands', order: 90 };
  if (by === 'mv') {
    const mv = Math.min(7, Math.floor(c.mv || 0));
    return { key: mv === 7 ? 'Mana Value 7+' : `Mana Value ${mv}`, order: mv };
  }
  const roles = rolesOf(c);
  const i = tuning.roles.findIndex((r) => roles.includes(r.key));
  return i < 0 ? { key: 'Other Spells', order: 80 } : { key: tuning.roles[i].label, order: i };
}

/** Card groups for the Deck tab. Commanders never get a group: the art header shows them. */
export function deckGroups(main: DeckCard[], commanders: string[], by: GroupBy, sort: SortBy) {
  return groupCards(main.filter((c) => c.board === 'main' && !commanders.includes(c.name)), by, sort);
}

/** Which commander a tap on the art header opens: with partners the art is split in halves, left = first. */
export function heroPick(commanders: string[], x: number, rect: { left: number; width: number }): string {
  if (commanders.length < 2 || !rect.width) return commanders[0];
  const i = Math.min(commanders.length - 1, Math.max(0, Math.floor(((x - rect.left) / rect.width) * commanders.length)));
  return commanders[i];
}

/** The Lands header: lands, MDFCs on top with the total, and untapped vs tapped. Also on the shared deck page. */
export function LandsTitle({ count, split, lands }: { count: number; split: ReturnType<typeof tappedSplit>; lands: number }) {
  return (
    <span className="group-title">
      <span className="group-line"><span>Lands</span><span className="group-count">{count}</span>
        {split.mdfc > 0 && <span className="group-mdfc" title={`${split.mdfc} spell // land card${split.mdfc > 1 ? 's' : ''} (MDFCs) in the spell groups, each counting as a land`}>+{split.mdfc} MDFC = {fmt(lands)}</span>}
      </span>
      {split.tapped + split.untapped > 0 && (
        <span className="group-note" title="Lands that can enter untapped (shocks, check lands and fast lands count) vs lands that always enter tapped">
          {split.untapped} untapped · {split.tapped} tapped
        </span>
      )}
    </span>
  );
}

export function groupCards(cards: DeckCard[], by: GroupBy, sort: SortBy): { key: string; cards: DeckCard[]; count: number }[] {
  const groups = new Map<string, { key: string; order: number; cards: DeckCard[] }>();
  for (const dc of cards) {
    const g = groupOf(cached(dc.name), by, dc);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, cards: [] });
    groups.get(g.key)!.cards.push(dc);
  }
  const byName = (a: DeckCard, b: DeckCard) => a.name.localeCompare(b.name);
  const cmp = sort === 'name' ? byName : (a: DeckCard, b: DeckCard) => (cached(a.name)?.mv || 0) - (cached(b.name)?.mv || 0) || byName(a, b);
  return [...groups.values()].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key))
    .map((g) => ({ key: g.key, cards: g.cards.sort(cmp), count: g.cards.reduce((s, c) => s + c.qty, 0) }));
}

/* ---------- saved view choices ---------- */

type ViewPrefs = { layout: DeckLayout; group: GroupBy; sort: SortBy };
const PREFS_KEY = 'sf.deckView';
function loadPrefs(): ViewPrefs {
  const d: ViewPrefs = { layout: 'list', group: 'type', sort: 'mv' };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const old = localStorage.getItem('sf.deckLayout'); // earlier List / Stacks toggle
    return {
      layout: ['list', 'grid', 'stacks'].includes(p.layout) ? p.layout : old === 'stacks' ? 'stacks' : d.layout,
      group: ['type', 'mv', 'role', 'tag'].includes(p.group) ? p.group : d.group,
      sort: ['mv', 'name'].includes(p.sort) ? p.sort : d.sort,
    };
  } catch { return d; }
}

/* ---------- small pieces ---------- */

/** Scryfall's art crop for a card image URL. */
const artOf = (c?: Card) => (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');

/** Quiet ★ for star picks (definitely yes, ★ perfect fit, 🎯). */
const StarMark = () => <span className="star-pick" title="Star pick: a perfect fit that steers your suggestions" aria-label="Star pick">★</span>;

/** One-tap move between the deck and the Maybe Deck. Stops the row's tap / long-press from firing. */
function MoveBtn({ to, onMove }: { to: 'main' | 'maybe'; onMove: () => void }) { // side cards move up into the deck too
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <button className={'move-btn ' + to} onPointerDown={stop} onPointerUp={stop} onPointerMove={stop}
      onClick={(e) => { e.stopPropagation(); onMove(); }}
      aria-label={to === 'main' ? 'Move into the deck' : 'Move to the Maybe Deck'} title={to === 'main' ? 'Move into the deck' : 'Move to the Maybe Deck'}>
      {to === 'main' ? '↑' : '↓'}
    </button>
  );
}

/** One-tap remove from the Maybe Deck. */
function DropBtn({ name, onDrop }: { name: string; onDrop: () => void }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <button className="move-btn drop" onPointerDown={stop} onPointerUp={stop} onPointerMove={stop}
      onClick={(e) => { e.stopPropagation(); onDrop(); }} aria-label={`Remove ${name} from the Maybe Deck`} title="Remove from the Maybe Deck">✕</button>
  );
}

/** `picked` is set only in select mode, where a tap picks the card instead of opening it. */
type CardHandlers = { onTap: () => void; onLong?: () => void; onMove?: () => void; onDrop?: () => void; picked?: boolean };

const pickProps = (picked: boolean | undefined, onTap: () => void) => (picked === undefined ? {} : {
  role: 'checkbox', 'aria-checked': picked, tabIndex: 0,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onTap(); } },
});
const PickMark = ({ on }: { on: boolean }) => <span className={'pick-mark' + (on ? ' on' : '')} aria-hidden>{on ? '✓' : ''}</span>;

function Row({ dc, star, off, onTap, onLong, onHover, onMove, onDrop, picked }: CardHandlers & { dc: DeckCard; star?: boolean; off?: boolean; onHover: (name: string | null, e?: React.MouseEvent) => void }) {
  const card = cached(dc.name);
  const press = onLong ? longPress(onLong, onTap) : { onClick: onTap };
  return (
    <li className={'deck-row' + (picked ? ' sel' : '')} {...press} {...pickProps(picked, onTap)} onMouseEnter={(e) => onHover(dc.name, e)} onMouseMove={(e) => onHover(dc.name, e)} onMouseLeave={() => onHover(null)}>
      {picked !== undefined && <PickMark on={picked} />}
      <span className="qty">{dc.qty}</span>
      <span className="name">{dc.name}{star && <> <StarMark /></>}{card?.gameChanger && <> <GcStamp small /></>}{off && <> <span className="off-mark" title="Outside your commander's colors">Off Color</span></>}
</span>
      {!!dc.tags?.length && <span className="row-tags">{dc.tags.slice(0, 2).map((t) => <span key={t} className="utag rt">{t}</span>)}</span>}
      {card && <ManaCost cost={card.manaCost} />}
      {onMove && <MoveBtn to={dc.board === 'main' ? 'maybe' : 'main'} onMove={onMove} />}
      {onDrop && <DropBtn name={dc.name} onDrop={onDrop} />}
    </li>
  );
}

/** Full card image, for the Grid and Stacks views. */
function Tile({ dc, star, onTap, onLong, onMove, onDrop, picked, className }: CardHandlers & { dc: DeckCard; star?: boolean; className: string }) {
  const raw = cached(dc.name);
  const card = raw && shown(raw);
  const press = onLong ? longPress(onLong, onTap) : { onClick: onTap };
  return (
    <li className={className + (picked ? ' sel' : '')} {...press} {...pickProps(picked, onTap)} aria-label={picked === undefined ? undefined : dc.name} title={dc.name}>
      <Pic src={card?.images[0]} alt={dc.name} loading="lazy" decoding="async" draggable={false} fallback={<span className="sc-fallback">{dc.name}</span>} />
      {picked !== undefined && <PickMark on={picked} />}
      {dc.qty > 1 && <span className="sc-qty">{dc.qty}×</span>}
      {star && <span className="sc-star"><StarMark /></span>}
      {onMove && <span className="sc-move"><MoveBtn to={dc.board === 'main' ? 'maybe' : 'main'} onMove={onMove} />{onDrop && <DropBtn name={dc.name} onDrop={onDrop} />}</span>}
    </li>
  );
}

/** Desktop only: hovering a row shows the card next to the cursor. */
function HoverPreview({ name, x, y }: { name: string; x: number; y: number }) {
  const raw = cached(name);
  const card = raw && shown(raw);
  if (!card?.images[0]) return null;
  const left = x + 24 + 250 > innerWidth ? x - 24 - 250 : x + 24;
  const top = Math.max(8, Math.min(y - 170, innerHeight - 358));
  return <img className="hover-preview" src={card.images[0]} alt="" style={{ left, top }} />;
}

/** A toolbar button that drops down a small menu; tapping outside closes it. */
function Menu({ label, icon, open, setOpen, align = 'right', children, primary }: {
  label: string; icon: string; open: boolean; setOpen: (v: boolean) => void; align?: 'left' | 'right'; children: React.ReactNode; primary?: boolean;
}) {
  useBack(open, () => setOpen(false));
  return (
    <div className="menu-wrap">
      <button className={'tool-btn' + (primary ? ' primary' : '') + (open ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        <Icon name={icon} size={18} />{primary && <span>{label}</span>}
      </button>
      {open && (
        <>
          <div className="menu-catch" onClick={() => setOpen(false)} />
          <div className={'menu ' + align} role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('[data-close]')) setOpen(false); }}>{children}</div>
        </>
      )}
    </div>
  );
}

function MenuItem({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  return (
    <button className="menu-item" role="menuitem" data-close onClick={onClick}>
      <span className="menu-icon" aria-hidden><Icon name={icon} size={20} /></span>
      <span><b>{title}</b>{sub && <span className="muted small">{sub}</span>}</span>
    </button>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="menu-choice">
      <span className="muted small">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  );
}

/* ---------- the Deck tab ---------- */

export function DeckView() {
  const { deck, stats } = useStats();
  const { removeCard, changeCount, moveBoard, undo, unstar } = useStore();
  const toggle = (dc: DeckCard) => moveBoard(dc.name, dc.board === 'main' ? 'maybe' : 'main', dc.board);
  const [open, setOpenName] = useState<string | null>(null);
  const [openBoard, setOpenBoard] = useState<DeckCard['board'] | null>(null);
  const setOpen = (name: string | null, board: DeckCard['board'] | null = null) => { setOpenName(name); setOpenBoard(board); };
  const [swap, setSwap] = useState<string | null>(null);
  const [finding, setFinding] = useState<number>(); // Find Cards for a note
  const [sheet, setSheet] = useState<null | 'search' | 'packages' | 'playtest' | 'find' | 'finish' | 'share' | 'games'>(null);
  const [menu, setMenu] = useState<null | 'add' | 'view' | 'more'>(null);
  const [prefs, setPrefsState] = useState<ViewPrefs>(loadPrefs);
  const setPrefs = (p: Partial<ViewPrefs>) => { const next = { ...prefs, ...p }; setPrefsState(next); try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ } };
  const [filter, setFilter] = useState('');
  const [typeOnly, setTypeOnly] = useState<string | null>(null);
  const [ownOnly, setOwnOnly] = useState<null | 'owned' | 'missing'>(null);
  const [offOnly, setOffOnly] = useState(false);
  const collection = useStore((s) => s.settings.collection);
  const owned = useMemo(() => ownedSet(collection), [collection]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const flip = (k: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const onHover = (name: string | null, e?: React.MouseEvent) => { if (canHover) setHover(name && e ? { name, x: e.clientX, y: e.clientY } : null); };
  const { copy, copied, label: siteLabel } = useCopyDeck();
  // Select mode: null = off, else the picked entries (refKey). Picks survive a filter change, so you can gather from several.
  const [picks, setPicks] = useState<Set<string> | null>(null);
  const pick = (cards: DeckCard[], on: boolean) => setPicks((s) => { const n = new Set(s); for (const c of cards) if (on) n.add(refKey(c)); else n.delete(refKey(c)); return n; });
  useBack(!!picks, () => setPicks(null), LEVEL.step);
  if (!deck || !stats) return null;

  // "#ramp" filters by your tags; anything else by card name.
  const tagQ = filter.trim().startsWith('#') ? fold(filter.trim().slice(1)) : null;
  const q = tagQ === null ? fold(filter) : '';
  const ofType = (name: string) => { if (!typeOnly) return true; const c = cached(name); return !!c && !c.isLand && hasType(c, typeOnly); };
  const ofOwn = (name: string) => !ownOnly || (owns(owned, name) === (ownOnly === 'owned'));
  const off = new Set(offColor(deck).map(refKey));
  const offOn = offOnly && off.size > 0; // the chip goes away with the last one
  const match = (dc: DeckCard) => (!offOn || off.has(refKey(dc))) && ofOwn(dc.name) && (!q || fold(dc.name).includes(q)) && (tagQ === null || (dc.tags || []).some((t) => fold(t).startsWith(tagQ))) && ofType(dc.name);
  const types = deckTypeCounts(deck);
  const narrowed = !!filter.trim() || !!typeOnly || !!ownOnly || offOn;
  const ownCount = collection.length ? deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name)).reduce((n, c) => n + (owns(owned, c.name) ? c.qty : 0), 0) : 0;
  const mainCount = deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name)).reduce((n, c) => n + c.qty, 0);
  const main = deck.cards.filter((c) => c.board === 'main' && match(c));
  const maybe = deck.cards.filter((c) => c.board === 'maybe' && match(c));
  const side = deck.cards.filter((c) => c.board === 'side' && match(c));
  // Commanders live in the art header (tap it to open them), not in the card groups.
  const groups = deckGroups(main, deck.commanders, prefs.group, prefs.sort);
  const sideGroup = { key: 'Sideboard', cards: groupCards(side, 'type', prefs.sort).flatMap((g) => g.cards), count: side.reduce((s, c) => s + c.qty, 0) };
  const maybeGroup = { key: 'Maybe Deck', cards: groupCards(maybe, 'type', prefs.sort).flatMap((g) => g.cards), count: maybe.reduce((s, c) => s + c.qty, 0) };
  const star = (name: string) => isStarPick(deck, name);
  const openCard = open ? cached(open) : undefined;
  const openDc = deck.cards.find((c) => c.name === open && (!openBoard || c.board === openBoard));
  const openMax = openCard ? maxCopies(openCard) : 1;
  const arts = deck.commanders.map((n) => artOf(cached(n))).filter(Boolean) as string[];
  const last = deck.history[deck.history.length - 1];
  const visible = [...groups.flatMap((g) => g.cards), ...sideGroup.cards, ...maybeGroup.cards];
  const picked = picks ? deck.cards.filter((c) => picks.has(refKey(c)) && !(c.board === 'main' && deck.commanders.includes(c.name))) : [];
  const allPicked = (cards: DeckCard[]) => !!picks && cards.length > 0 && cards.every((c) => picks.has(refKey(c)));
  const handlers = (dc: DeckCard): CardHandlers => picks
    ? { onTap: () => pick([dc], !picks.has(refKey(dc))), picked: picks.has(refKey(dc)) }
    : ({ onTap: () => setOpen(dc.name, dc.board), onLong: () => setSwap(dc.name), onMove: dc.board !== 'main' || canHover ? () => toggle(dc) : undefined,
      onDrop: dc.board === 'maybe' ? () => { setHover(null); removeCard(dc.name, 'maybe'); } : undefined });
  const partnerOf = open && deck.commanders.length > 1 && deck.commanders.includes(open) ? deck.commanders.find((n) => n !== open) : undefined;

  const companionWarning = (() => {
    if (!companionRule(deck.companion)) return null;
    const all = [...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)].map((n) => cached(n)).filter((c): c is NonNullable<typeof c> => !!c);
    const bad = all.map((c) => [c.name, companionBlock(c, deck.companion, all)] as const).filter(([, why]) => why);
    return bad.length ? (
      <div className="flag-box">
        {bad.length} card{bad.length > 1 ? 's' : ''} break {deck.companion!.split(',')[0]}'s rule: {bad.map(([n, why]) => `${n} (${why})`).join(', ')}
      </div>
    ) : null;
  })();

  // Pauper Commander: cards that were never printed at common (e.g. from an import or a search add).
  const pauperWarning = (() => {
    if (!isPauper(deck)) return null;
    const bad = deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is NonNullable<typeof c> => !!c && !legalInPauper(c));
    return bad.length ? (
      <div className="flag-box">
        {bad.length} card{bad.length > 1 ? 's aren’t' : ' isn’t'} legal in Pauper Commander (never printed at common, or banned): {bad.map((c) => c.name).join(', ')}
      </div>
    ) : null;
  })();

  const landSplit = tappedSplit(deck);
  const renderGroup = (g: { key: string; cards: DeckCard[]; count: number }, extra?: string) => {
    const shut = collapsed.has(g.key) && !narrowed;
    return (
      <section key={g.key} className={'deck-group' + (extra ? ' ' + extra : '') + (shut ? ' shut' : '')}>
        <button className="group-head" onClick={() => flip(g.key)} aria-expanded={!shut}>
          {g.key === 'Lands' ? (
            <LandsTitle count={g.count} split={landSplit} lands={stats.lands} />
          ) : <><span>{g.key}</span><span className="group-count">{g.count}</span></>}
          <Icon name="down" size={16} className="group-chev" />
        </button>
        {picks && g.cards.length > 0 && <button className="link small group-pick" aria-label={`${allPicked(g.cards) ? 'Clear' : 'Select'} ${g.key}`} onClick={() => pick(g.cards, !allPicked(g.cards))}>{allPicked(g.cards) ? 'Clear' : 'Select'}</button>}
        {!shut && (prefs.layout === 'list'
          ? <ul className={'deck-list' + (extra ? ' maybe' : '')}>{g.cards.map((dc) => <Row key={dc.name} dc={dc} star={star(dc.name)} off={off.has(refKey(dc))} onHover={onHover} {...handlers(dc)} />)}</ul>
          : <ul className={prefs.layout === 'grid' ? 'deck-grid' : 'deck-stack'}>{g.cards.map((dc) => <Tile key={dc.name} className={prefs.layout === 'grid' ? 'gt' : 'sc'} dc={dc} star={star(dc.name)} {...handlers(dc)} />)}</ul>)}
        {!shut && extra === 'maybe-deck' && !g.cards.length && <p className="muted small group-empty">{narrowed ? 'No matches.' : 'Maybe cards land here.'}</p>}
        {!shut && extra === 'maybe-deck' && last?.kind === 'remove' && last.card.board === 'maybe' && !picks && <button className="link small deck-note" onClick={undo}>Undo: put back {last.name}</button>}
      </section>
    );
  };

  return (
    <div className={'deck-page' + (picks ? ' selecting' : '')}>
      <header className="deck-hero" role="button" aria-label={`Open ${deck.commanders.join(' and ')}`} onClick={(e) => setOpen(heroPick(deck.commanders, e.clientX, e.currentTarget.getBoundingClientRect()))}>
        <div className="deck-hero-art" aria-hidden>{arts.map((a) => <span key={a} style={{ backgroundImage: `url("${a}")` }} />)}</div>
        <div className="deck-hero-body">
          <b className="deck-hero-name">{deck.commanders.map((n, i) => (
            <span key={n} className="deck-hero-cmdr">{i > 0 && <span className="deck-hero-plus">+</span>}<span className="deck-hero-cmdr-name" onClick={(e) => { e.stopPropagation(); setOpen(n); }}>{n}</span>
              <button className="deck-hero-card" aria-label={`See ${n}`} title={`See ${n}`} onClick={(e) => { e.stopPropagation(); setOpen(n); }}><Icon name="card" size={14} /></button></span>
          ))}</b>
          {deck.companion && <span className="small">Companion: {deck.companion}{companionRule(deck.companion) ? ` · ${companionRule(deck.companion)!.rule}` : ''}</span>}
          <div className="deck-hero-stats">
            <span><b>{stats.size}</b>{stats.noMaxSize && stats.size > 100 ? ' cards' : '/100'}</span>
            <span><b>{fmt(stats.lands)}</b> {stats.lands === 1 ? 'Land' : 'Lands'}</span>
            <span><b>{stats.avgMv.toFixed(2)}</b> Avg MV</span>
            {stats.price > 0 && <span><b>{money(stats.price, undefined, 0)}</b></span>}
            {isPauper(deck) ? <span><b>Pauper</b> Commander</span> : <BracketPill deck={deck} stats={stats} />}
          </div>
        </div>
      </header>
      <OffColorBox deck={deck} note={false} />
      {companionWarning}
      {pauperWarning}
      {deck.mode === 'build' && stats.size >= tuning.finish.promptFrom && stats.size < 100 && (
        <FinishButton open={100 - stats.size} onClick={() => setSheet('finish')} />
      )}

      {!picks && stats.size >= 100 && (
        <button className="finish-banner" onClick={() => setSheet('games')}><Icon name="dice" size={16} /> How Did It Play?</button>
      )}
      {!picks && <DeckNotesRow key={deck.id} deck={deck} onFind={setFinding} />}

      <div className="deck-toolbar">
        <label className="deck-filter">
          <Icon name="search" size={16} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter cards" aria-label="Filter cards in this deck" />
          {filter && <button className="link" aria-label="Clear filter" onClick={() => setFilter('')}><Icon name="close" size={14} /></button>}
        </label>
        {!picks && <Menu label="Add" icon="plus" primary open={menu === 'add'} setOpen={(v) => setMenu(v ? 'add' : null)}>
          <MenuItem icon="target" title="Find What I'm Looking For" sub="Search a card, get more like it" onClick={() => setSheet('find')} />
          <MenuItem icon="plus" title="Search a Card" sub="By name or Scryfall search" onClick={() => setSheet('search')} />
          <MenuItem icon="box" title="Add a Package or List" sub="Cards you've saved together" onClick={() => setSheet('packages')} />
          <MenuItem icon="spark" title="Finish My Deck" sub="Fill the open slots to 100" onClick={() => setSheet('finish')} />
        </Menu>}
        <Menu label="View Options" icon="view" open={menu === 'view'} setOpen={(v) => setMenu(v ? 'view' : null)}>
          <Choice label="View" value={prefs.layout} options={[['list', 'List'], ['grid', 'Grid'], ['stacks', 'Stacks']]} onChange={(layout) => setPrefs({ layout })} />
          <Choice label="Group By" value={prefs.group} options={[['type', 'Type'], ['mv', 'Mana Value'], ['role', 'Role'], ['tag', 'Tags']]} onChange={(group) => setPrefs({ group })} />
          <Choice label="Sort By" value={prefs.sort} options={[['mv', 'Mana Value'], ['name', 'Name']]} onChange={(sort) => setPrefs({ sort })} />
        </Menu>
        {picks ? <button className="tool-btn primary select-done" onClick={() => setPicks(null)}>Done</button> : <Menu label="More" icon="more" open={menu === 'more'} setOpen={(v) => setMenu(v ? 'more' : null)}>
          <MenuItem icon="check" title="Select Cards" sub="Tag, move or remove several" onClick={() => { setHover(null); setPicks(new Set()); }} />
          <MenuItem icon="share" title="Share Deck" sub="A link and an image to post" onClick={() => setSheet('share')} />
          <MenuItem icon="clipboard" title={`Copy for ${siteLabel}`} sub="Marks your commander for its import" onClick={() => copy()} />
          <MenuItem icon="doc" title="Copy for Cockatrice / Text" sub="Plain list, no headings" onClick={() => copy('plain')} />
          <MenuItem icon="card" title="Playtest" sub="Play turns with tokens and counters" onClick={() => setSheet('playtest')} />
          {canLogGames(deck, stats.size) && <MenuItem icon="dice" title="How Did It Play?" sub="Swap the cards that let you down" onClick={() => setSheet('games')} />}
          <BuyMissingItems onPick={() => setMenu(null)} />
        </Menu>}
      </div>
      {(types.length > 0 || collection.length > 0 || off.size > 0) && (
        <div className="deck-types" role="group" aria-label="Card types">
          {off.size > 0 && <button className={'chip off-chip' + (offOn ? ' on' : '')} aria-pressed={offOn} onClick={() => setOffOnly(!offOn)}>Off Color <b>{deck.cards.filter((c) => off.has(refKey(c))).reduce((n, c) => n + c.qty, 0)}</b></button>}
          {collection.length > 0 && mainCount > 0 && (['owned', 'missing'] as const).map((k) => (
            <button key={k} className={'chip own-chip' + (ownOnly === k ? ' on' : '')} aria-pressed={ownOnly === k}
              onClick={() => setOwnOnly(ownOnly === k ? null : k)}>{k === 'owned' ? 'Owned' : 'Missing'} <b>{k === 'owned' ? ownCount : mainCount - ownCount}</b></button>
          ))}
          {types.map((x) => (
            <button key={x.label} className={'chip' + (typeOnly === x.label ? ' on' : '')} aria-pressed={typeOnly === x.label}
              onClick={() => setTypeOnly(typeOnly === x.label ? null : x.label)}>{x.label} <b>{x.count}</b></button>
          ))}
        </div>
      )}
      {copied && <p className="deck-note small" role="status">✓ {copied === 'site' ? `Copied. Paste it into ${siteLabel}.` : 'Copied. Paste it into Cockatrice or anywhere else.'}</p>}
      {last?.kind === 'bulk' && !picks && <p className="small deck-note">{bulkLabel(last)} · <button className="link" onClick={undo}>Undo</button></p>}
      {last?.kind === 'finish' && <button className="link small deck-note" onClick={undo}>Undo Finish (remove the {(last as { added: number }).added} cards it added)</button>}
      {last?.kind === 'count' && !deck.cards.some((c) => c.name === last.name && c.board === last.before.board && c.qty > last.before.qty) && <button className="link small deck-note" onClick={undo}>Undo: put back {last.name}</button>}
      {last?.kind === 'remove' && last.card.qty > 1 && last.card.board !== 'maybe' && <button className="link small deck-note" onClick={undo}>Undo: put back {last.card.qty} {last.name}</button>}
      {last?.kind === 'board' && <button className="link small deck-note" onClick={undo}>Undo: move {last.name} back to {last.from === 'main' ? 'the deck' : last.from === 'side' ? 'the Sideboard' : 'the Maybe Deck'}</button>}

      <div className={'deck-groups layout-' + prefs.layout}>
        {groups.map((g) => renderGroup(g))}
        {narrowed && !groups.length && !maybe.length && !side.length && <p className="muted small group-empty">{filter.trim() ? <>No cards match “{filter}”{typeOnly ? ` in ${typeOnly}` : ''}.</> : `No ${[ownOnly, typeOnly].filter(Boolean).join(' ')} cards.`}</p>}
        {side.length > 0 && renderGroup(sideGroup, 'side-deck')}
        {!narrowed && <TokenStrip deck={deck} />}
        {(maybe.length > 0 || !narrowed) && renderGroup(maybeGroup, 'maybe-deck')}
      </div>
      {!picks && <p className="muted small deck-hint">Hold a card to find a replacement.{deck.cards.some((c) => c.tags?.length) ? ' Type #tag to filter by tag.' : ''}{deck.vision?.perfect?.some((n) => deck.cards.some((c) => c.name === n)) ? ' ★ marks your star picks.' : ''}</p>}
      {picks && <BulkBar deck={deck} picked={picked} allPicked={allPicked(visible)} onAll={() => pick(visible, true)} onClear={() => setPicks(new Set())} />}

      {hover && !open && prefs.layout === 'list' && <HoverPreview {...hover} />}
      {openCard && (
        <Sheet onClose={() => setOpen(null)}>
          <CardDetails card={openCard} actions={partnerOf ? (
            <button className="btn ghost" onClick={() => setOpen(partnerOf)}>See {partnerOf.split(',')[0]}</button>
          ) : openDc && (
            <>
              {openMax > 1 && (
                <div className="copy-step" role="group" aria-label={`Copies of ${openDc.name}`}>
                  <button aria-label="Remove one copy" onClick={() => { if (openDc.qty <= 1) setOpen(null); changeCount(openDc.name, -1, openDc.board); }}>−</button>
                  <b aria-live="polite">{openDc.qty}</b>
                  <button aria-label="Add one copy" disabled={openDc.qty >= openMax} onClick={() => changeCount(openDc.name, 1, openDc.board)}>+</button>
                  {Number.isFinite(openMax) && <span className="muted small">of {openMax}</span>}
                </div>
              )}
              <BoardPicker dc={openDc} onMoved={(to) => setOpenBoard(to)} />
              <TagEditor dc={openDc} deck={deck} />
              {star(openDc.name) && <button className="btn ghost" onClick={() => { unstar(openDc.name); setOpen(null); }}>Unstar</button>}
              <button className="btn ghost" onClick={() => { setSwap(openDc.name); setOpen(null); }}>Find Replacement</button>
              <button className="btn danger" onClick={() => { removeCard(openDc.name, openDc.board); setOpen(null); }}>{openDc.qty > 1 ? 'Remove All' : 'Remove'}</button>
            </>
          )} />
        </Sheet>
      )}
      {swap && <SwapSheet name={swap} onClose={() => setSwap(null)} />}
      {sheet === 'search' && <SearchSheet onClose={() => setSheet(null)} />}
      {sheet === 'packages' && <ApplyPackageSheet onClose={() => setSheet(null)} />}
      {sheet === 'finish' && <Lazy quiet><FinishSheet onClose={() => setSheet(null)} /></Lazy>}
      {sheet === 'playtest' && <PlaytestSheet onClose={() => setSheet(null)} />}
      {sheet === 'games' && <Lazy quiet><GamesSheet onClose={() => setSheet(null)} /></Lazy>}
      {finding && <Lazy quiet><GamesSheet find={finding} onClose={() => setFinding(undefined)} /></Lazy>}
      {sheet === 'share' && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSheet(null)} /></Lazy>}
      {sheet === 'find' && <LookingForSheet onClose={() => setSheet(null)} />}
    </div>
  );
}
