import { FinishButton } from './FinishButton';
import { LEVEL, useBack } from './back';
import { Pic } from './picture';
import { isPauper, legalInPauper } from '../engine/pauper';
import { useMemo, useState } from 'react';
import { tappedSplit } from '../engine/tapped';
import { useStore } from '../state/store';
import { cached, shown } from '../data/cards';
import type { Card, DeckCard } from '../data/types';
import { useStats, longPress } from './hooks';
import { Sheet, CardDetails, SwapSheet } from './Sheets';
import { BranchButton } from './Branch';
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
import { fmt } from '../engine/stats';
import { deckTypeCounts } from '../engine/analytics';
import { cardPrice, deckGroups, facetsOf, filterCount, groupCards, matchesText, noFilter, passes, totalPrice, type DeckFilter } from '../engine/deckPage';
import { cardFacts, FilterSheet, HeroCurve, isCards, loadPrefs, Menu, MenuItem, phoneCol, savePrefs, TableCells, TableHead, toggled, ViewStrip, type ToolMenu, type ViewPrefs } from './DeckTools';
import { money } from '../engine/budget';
import { tuning } from '../config/tuning';
import { ManaCost } from './Mana';
import { Icon } from './Icons';
import { BracketPill } from './BracketWhy';
import { BoardPicker, TagEditor } from './Tags';
import { BulkBar } from './BulkBar';
import { NotRealBox, OffColorBox } from './ChangeCommander';
import { offColor } from '../engine/commander';
import { bulkLabel, refKey } from '../engine/bulk';
import { ownedSet, owns } from '../engine/collection';
import { canRefine } from '../engine/cut';
import { canLogGames } from '../engine/games';
import { DeckNotesRow } from './DeckNotes';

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
/** How the page is showing cards, and what this one costs. */
type Look = { prefs: ViewPrefs; price: number | null };

/** The facts shown beside a card's name, or under its picture. */
const Facts = ({ facts }: { facts: ReturnType<typeof cardFacts> }) => (
  <>{facts.map((f) => <span key={f.key} className={'fact ' + f.key} title={f.title}>{f.text}</span>)}</>
);

const pickProps = (picked: boolean | undefined, onTap: () => void) => (picked === undefined ? {} : {
  role: 'checkbox', 'aria-checked': picked, tabIndex: 0,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onTap(); } },
});
const PickMark = ({ on }: { on: boolean }) => <span className={'pick-mark' + (on ? ' on' : '')} aria-hidden>{on ? '✓' : ''}</span>;

function Row({ dc, star, off, prefs, price, onTap, onLong, onHover, onMove, onDrop, picked }: CardHandlers & Look & { dc: DeckCard; star?: boolean; off?: boolean; onHover: (name: string | null, e?: React.MouseEvent) => void }) {
  const card = cached(dc.name);
  const press = onLong ? longPress(onLong, onTap) : { onClick: onTap };
  const table = prefs.layout === 'table';
  const facts = table ? [] : cardFacts(dc.name, prefs, price);
  return (
    <li className={'deck-row' + (table ? ' table-line' : '') + (picked ? ' sel' : '')} {...press} {...pickProps(picked, onTap)} onMouseEnter={(e) => onHover(dc.name, e)} onMouseMove={(e) => onHover(dc.name, e)} onMouseLeave={() => onHover(null)}>
      {picked !== undefined && <PickMark on={picked} />}
      <span className="qty">{dc.qty}</span>
      <span className="name">{dc.name}{star && <> <StarMark /></>}{card?.gameChanger && <> <GcStamp small /></>}{off && <> <span className="off-mark" title="Outside your commander's colors">Off Color</span></>}</span>
      {!table && !!dc.tags?.length && <span className="row-tags">{dc.tags.slice(0, 2).map((t) => <span key={t} className="utag rt">{t}</span>)}</span>}
      {table ? <TableCells card={card} price={price} cost={card && <ManaCost cost={card.manaCost} />} /> : <>
        <Facts facts={facts.filter((f) => f.key !== 'price')} />
        {card && prefs.show.includes('cost') && <ManaCost cost={card.manaCost} />}
        <Facts facts={facts.filter((f) => f.key === 'price')} />
      </>}
      {(onMove || onDrop) && <span className="row-moves">
        {onMove && <MoveBtn to={dc.board === 'main' ? 'maybe' : 'main'} onMove={onMove} />}
        {onDrop && <DropBtn name={dc.name} onDrop={onDrop} />}
      </span>}
    </li>
  );
}

/** Full card image, for the Grid and Stacks views. Its facts sit under it in the Grid, on its foot in Stacks. */
function Tile({ dc, star, prefs, price, onTap, onLong, onMove, onDrop, picked, className }: CardHandlers & Look & { dc: DeckCard; star?: boolean; className: string }) {
  const raw = cached(dc.name);
  const card = raw && shown(raw);
  const press = onLong ? longPress(onLong, onTap) : { onClick: onTap };
  const facts = cardFacts(dc.name, prefs, price);
  const grid = prefs.layout === 'grid';
  const li = { ...press, ...pickProps(picked, onTap), 'aria-label': picked === undefined ? undefined : dc.name, title: dc.name };
  const cls = className + (picked ? ' sel' : '');
  const face = (
    <>
      <Pic src={card?.images[0]} alt={dc.name} loading="lazy" decoding="async" draggable={false} fallback={<span className="sc-fallback">{dc.name}</span>} />
      {picked !== undefined && <PickMark on={picked} />}
      {dc.qty > 1 && <span className="sc-qty">{dc.qty}×</span>}
      {star && <span className="sc-star"><StarMark /></span>}
      {!grid && facts.length > 0 && <span className="sc-facts"><Facts facts={facts} /></span>}
      {onMove && <span className="sc-move"><MoveBtn to={dc.board === 'main' ? 'maybe' : 'main'} onMove={onMove} />{onDrop && <DropBtn name={dc.name} onDrop={onDrop} />}</span>}
    </>
  );
  return grid
    ? <li className="grid-card" {...li}><div className={cls}>{face}</div>{facts.length > 0 && <div className="grid-facts"><Facts facts={facts} /></div>}</li>
    : <li className={cls} {...li}>{face}</li>;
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

/* ---------- the Deck tab ---------- */

export function DeckView({ onRefine }: { onRefine: () => void }) {
  const { deck, stats } = useStats();
  const { removeCard, changeCount, moveBoard, undo, unstar } = useStore();
  const toggle = (dc: DeckCard) => moveBoard(dc.name, dc.board === 'main' ? 'maybe' : 'main', dc.board);
  const [open, setOpenName] = useState<string | null>(null);
  const [openBoard, setOpenBoard] = useState<DeckCard['board'] | null>(null);
  const setOpen = (name: string | null, board: DeckCard['board'] | null = null) => { setOpenName(name); setOpenBoard(board); };
  const [swap, setSwap] = useState<string | null>(null);
  const [finding, setFinding] = useState<number>(); // Find Cards for a note
  const [sheet, setSheet] = useState<null | 'search' | 'packages' | 'playtest' | 'find' | 'finish' | 'share' | 'games'>(null);
  const [menu, setMenu] = useState<null | 'add' | 'more' | ToolMenu>(null);
  const [prefs, setPrefsState] = useState<ViewPrefs>(loadPrefs);
  const setPrefs = (p: Partial<ViewPrefs>) => { const next = { ...prefs, ...p }; setPrefsState(next); savePrefs(next); };
  const [filter, setFilter] = useState('');
  const [picksOf, setPicksOf] = useState<DeckFilter>(noFilter); // the Filters sheet, the type chips and the header's curve
  const [filtering, setFiltering] = useState(false);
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

  const priceFor = (name: string) => cardPrice(deck, name);
  const ofOwn = (name: string) => !ownOnly || (owns(owned, name) === (ownOnly === 'owned'));
  const off = new Set(offColor(deck).map(refKey));
  const offOn = offOnly && off.size > 0; // the chip goes away with the last one
  const match = (dc: DeckCard) => (!offOn || off.has(refKey(dc))) && ofOwn(dc.name) && matchesText(dc, filter) && passes(cached(dc.name), picksOf, priceFor(dc.name));
  const types = deckTypeCounts(deck);
  const narrowed = !!filter.trim() || filterCount(picksOf) > 0 || !!ownOnly || offOn;
  const clearFilters = () => { setFilter(''); setPicksOf(noFilter); setOwnOnly(null); setOffOnly(false); };
  const ownCount = collection.length ? deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name)).reduce((n, c) => n + (owns(owned, c.name) ? c.qty : 0), 0) : 0;
  const mainCount = deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name)).reduce((n, c) => n + c.qty, 0);
  const main = deck.cards.filter((c) => c.board === 'main' && match(c));
  const maybe = deck.cards.filter((c) => c.board === 'maybe' && match(c));
  const side = deck.cards.filter((c) => c.board === 'side' && match(c));
  const how = { flip: prefs.flip, price: priceFor };
  const inDeck = deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name));
  // Commanders live in the art header (tap it to open them), not in the card groups.
  const groups = deckGroups(main, deck.commanders, prefs.group, prefs.sort, how);
  const sideGroup = { key: 'Sideboard', cards: groupCards(side, 'none', prefs.sort, how).flatMap((g) => g.cards), count: side.reduce((s, c) => s + c.qty, 0) };
  const maybeGroup = { key: 'Maybe Deck', cards: groupCards(maybe, 'none', prefs.sort, how).flatMap((g) => g.cards), count: maybe.reduce((s, c) => s + c.qty, 0) };
  const star = (name: string) => isStarPick(deck, name);
  const openCard = open ? cached(open) : undefined;
  const openDc = deck.cards.find((c) => c.name === open && (!openBoard || c.board === openBoard));
  const openMax = openCard ? maxCopies(openCard) : 1;
  const arts = deck.commanders.map((n) => artOf(cached(n))).filter(Boolean) as string[];
  const last = deck.history[deck.history.length - 1];
  const found = groups.flatMap((g) => g.cards);
  const foundCount = found.reduce((n, c) => n + c.qty, 0);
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
  const showsPrice = prefs.layout === 'table' || prefs.sort === 'price' || prefs.show.includes('price');
  const renderGroup = (g: { key: string; cards: DeckCard[]; count: number }, extra?: string) => {
    const shut = collapsed.has(g.key) && !narrowed;
    const sum = showsPrice ? totalPrice(g.cards, priceFor) : 0;
    return (
      <section key={g.key} className={'deck-group' + (extra ? ' ' + extra : '') + (shut ? ' shut' : '')}>
        <button className="group-head" onClick={() => flip(g.key)} aria-expanded={!shut}>
          {g.key === 'Lands' && !narrowed ? (
            <LandsTitle count={g.count} split={landSplit} lands={stats.lands} />
          ) : <><span>{g.key}</span><span className="group-count">{g.count}</span></>}
          {sum > 0 && <span className="group-sum">{money(sum, undefined, sum < 10 ? 2 : 0)}</span>}
          <Icon name="down" size={16} className="group-chev" />
        </button>
        {picks && g.cards.length > 0 && <button className="link small group-pick" aria-label={`${allPicked(g.cards) ? 'Clear' : 'Select'} ${g.key}`} onClick={() => pick(g.cards, !allPicked(g.cards))}>{allPicked(g.cards) ? 'Clear' : 'Select'}</button>}
        {!shut && (!isCards(prefs.layout)
          ? <ul className={'deck-list' + (extra ? ' maybe' : '')}>{g.cards.map((dc) => <Row key={dc.name} dc={dc} star={star(dc.name)} off={off.has(refKey(dc))} onHover={onHover} prefs={prefs} price={priceFor(dc.name)} {...handlers(dc)} />)}</ul>
          : <ul className={prefs.layout === 'grid' ? 'deck-grid' : 'deck-stack'}>{g.cards.map((dc) => <Tile key={dc.name} className={prefs.layout === 'grid' ? 'gt' : 'sc'} dc={dc} star={star(dc.name)} prefs={prefs} price={priceFor(dc.name)} {...handlers(dc)} />)}</ul>)}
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
        <HeroCurve cards={inDeck} on={picksOf.mvs} onToggle={(mv) => setPicksOf({ ...picksOf, mvs: toggled(picksOf.mvs, mv) })} />
      </header>
      <NotRealBox deck={deck} />
      <OffColorBox deck={deck} note={false} />
      {companionWarning}
      {pauperWarning}
      {deck.mode === 'build' && stats.size >= tuning.finish.promptFrom && stats.size < 100 && (
        <FinishButton open={100 - stats.size} onClick={() => setSheet('finish')} />
      )}

      {!picks && stats.size >= 100 && (
        <div className="deck-acts">
          <button className="btn ghost" onClick={() => setSheet('playtest')}><Icon name="card" size={16} />Playtest</button>
          <button className="btn ghost" onClick={() => setSheet('games')}><Icon name="dice" size={16} />How Did It Play?</button>
          <button className="btn ghost" onClick={() => setSheet('share')}><Icon name="share" size={16} />Share</button>
        </div>
      )}
      {!picks && <DeckNotesRow key={deck.id} deck={deck} onFind={setFinding} />}

      <div className="deck-toolbar">
        <label className="deck-filter">
          <Icon name="search" size={16} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Name, type or text" aria-label="Filter cards in this deck" />
          {filter && <button className="link" aria-label="Clear filter" onClick={() => setFilter('')}><Icon name="close" size={14} /></button>}
        </label>
        <button className={'tool-btn filter-btn' + (filterCount(picksOf) ? ' set' : '')} aria-haspopup="dialog" aria-label={'Filters' + (filterCount(picksOf) ? `, ${filterCount(picksOf)} on` : '')} title="Filters" onClick={() => setFiltering(true)}>
          <Icon name="filter" size={18} /><span>Filters</span>{filterCount(picksOf) > 0 && <b>{filterCount(picksOf)}</b>}
        </button>
        {!picks && <Menu label="Add" icon="plus" primary open={menu === 'add'} setOpen={(v) => setMenu(v ? 'add' : null)}>
          <MenuItem icon="target" title="Find What I'm Looking For" sub="Search a card, get more like it" onClick={() => setSheet('find')} />
          <MenuItem icon="plus" title="Search a Card" sub="By name or Scryfall search" onClick={() => setSheet('search')} />
          <MenuItem icon="box" title="Add a Package or List" sub="Cards you've saved together" onClick={() => setSheet('packages')} />
          <MenuItem icon="spark" title="Finish My Deck" sub="Fill the open slots to 100" onClick={() => setSheet('finish')} />
        </Menu>}
        {picks ? <button className="tool-btn primary select-done" onClick={() => setPicks(null)}>Done</button> : <Menu label="More" icon="more" open={menu === 'more'} setOpen={(v) => setMenu(v ? 'more' : null)}>
          <MenuItem icon="check" title="Select Cards" sub="Tag, move or remove several" onClick={() => { setHover(null); setPicks(new Set()); }} />
          {canRefine(deck, stats) && <MenuItem icon="refine" title="Refine" sub="Swipe out cards it's outgrown" onClick={onRefine} />}
          <MenuItem icon="share" title="Share Deck" sub="A link and an image to post" onClick={() => setSheet('share')} />
          <MenuItem icon="clipboard" title={`Copy for ${siteLabel}`} sub="Marks your commander for its import" onClick={() => copy()} />
          <MenuItem icon="doc" title="Copy for Cockatrice / Text" sub="Plain list, no headings" onClick={() => copy('plain')} />
          <MenuItem icon="card" title="Playtest" sub="Play turns with tokens and counters" onClick={() => setSheet('playtest')} />
          {canLogGames(deck, stats.size) && <MenuItem icon="dice" title="How Did It Play?" sub="Swap the cards that let you down" onClick={() => setSheet('games')} />}
          <BuyMissingItems onPick={() => setMenu(null)} />
        </Menu>}
        <ViewStrip prefs={prefs} set={setPrefs} menu={menu} setMenu={setMenu} />
      </div>
      {(types.length > 0 || collection.length > 0 || off.size > 0) && (
        <div className="deck-types" role="group" aria-label="Card types">
          {off.size > 0 && <button className={'chip off-chip' + (offOn ? ' on' : '')} aria-pressed={offOn} onClick={() => setOffOnly(!offOn)}>Off Color <b>{deck.cards.filter((c) => off.has(refKey(c))).reduce((n, c) => n + c.qty, 0)}</b></button>}
          {collection.length > 0 && mainCount > 0 && (['owned', 'missing'] as const).map((k) => (
            <button key={k} className={'chip own-chip' + (ownOnly === k ? ' on' : '')} aria-pressed={ownOnly === k}
              onClick={() => setOwnOnly(ownOnly === k ? null : k)}>{k === 'owned' ? 'Owned' : 'Missing'} <b>{k === 'owned' ? ownCount : mainCount - ownCount}</b></button>
          ))}
          {types.map((x) => (
            <button key={x.label} className={'chip' + (picksOf.types.includes(x.label) ? ' on' : '')} aria-pressed={picksOf.types.includes(x.label)}
              onClick={() => setPicksOf({ ...picksOf, types: toggled(picksOf.types, x.label) })}>{x.label} <b>{x.count}</b></button>
          ))}
        </div>
      )}
      {narrowed && <p className="deck-found small" role="status"><b>{foundCount} {foundCount === 1 ? 'card' : 'cards'}</b>{totalPrice(found, priceFor) > 0 && <> · {money(totalPrice(found, priceFor))}</>}<button className="link" onClick={clearFilters}>Clear Filters</button></p>}
      {copied && <p className="deck-note small" role="status">✓ {copied === 'site' ? `Copied. Paste it into ${siteLabel}.` : 'Copied. Paste it into Cockatrice or anywhere else.'}</p>}
      {last?.kind === 'bulk' && !picks && <p className="small deck-note">{bulkLabel(last)} · <button className="link" onClick={undo}>Undo</button></p>}
      {last?.kind === 'finish' && <button className="link small deck-note" onClick={undo}>Undo Finish (remove the {(last as { added: number }).added} cards it added)</button>}
      {last?.kind === 'count' && !deck.cards.some((c) => c.name === last.name && c.board === last.before.board && c.qty > last.before.qty) && <button className="link small deck-note" onClick={undo}>Undo: put back {last.name}</button>}
      {last?.kind === 'remove' && last.card.qty > 1 && last.card.board !== 'maybe' && <button className="link small deck-note" onClick={undo}>Undo: put back {last.card.qty} {last.name}</button>}
      {last?.kind === 'board' && <button className="link small deck-note" onClick={undo}>Undo: move {last.name} back to {last.from === 'main' ? 'the deck' : last.from === 'side' ? 'the Sideboard' : 'the Maybe Deck'}</button>}

      <div className={'deck-groups layout-' + prefs.layout + (prefs.layout === 'table' ? ' phone-' + phoneCol(prefs.sort) : '')}>
        {prefs.layout === 'table' && <TableHead prefs={prefs} set={setPrefs} />}
        {groups.map((g) => renderGroup(g))}
        {narrowed && !groups.length && !maybe.length && !side.length && <p className="muted small group-empty">No cards match.</p>}
        {side.length > 0 && renderGroup(sideGroup, 'side-deck')}
        {!narrowed && <TokenStrip deck={deck} />}
        {(maybe.length > 0 || !narrowed) && renderGroup(maybeGroup, 'maybe-deck')}
      </div>
      {!picks && <p className="muted small deck-hint">Hold a card to find a replacement.{deck.cards.some((c) => c.tags?.length) ? ' Type #tag to filter by tag.' : ''}{deck.vision?.perfect?.some((n) => deck.cards.some((c) => c.name === n)) ? ' ★ marks your star picks.' : ''}</p>}
      {picks && <BulkBar deck={deck} picked={picked} allPicked={allPicked(visible)} onAll={() => pick(visible, true)} onClear={() => setPicks(new Set())} />}

      {hover && !open && !isCards(prefs.layout) && <HoverPreview {...hover} />}
      {filtering && <FilterSheet f={picksOf} set={setPicksOf} facets={facetsOf(inDeck, priceFor)} left={foundCount} onClose={() => setFiltering(false)} />}
      {openCard && (
        <Sheet onClose={() => setOpen(null)}>
          <CardDetails card={openCard} actions={partnerOf ? (
            <>
              <BranchButton name={openCard.name} onOpen={() => setOpen(null)} />
              <button className="btn ghost" onClick={() => setOpen(partnerOf)}>See {partnerOf.split(',')[0]}</button>
            </>
          ) : openDc && (
            <>
              <BranchButton name={openDc.name} onOpen={() => setOpen(null)} />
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
      {sheet === 'playtest' && <PlaytestSheet onRefine={onRefine} onClose={() => setSheet(null)} />}
      {sheet === 'games' && <Lazy quiet><GamesSheet onClose={() => setSheet(null)} /></Lazy>}
      {finding && <Lazy quiet><GamesSheet find={finding} onClose={() => setFinding(undefined)} /></Lazy>}
      {sheet === 'share' && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSheet(null)} /></Lazy>}
      {sheet === 'find' && <LookingForSheet onClose={() => setSheet(null)} />}
    </div>
  );
}
