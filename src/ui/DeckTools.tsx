import { useBack } from './back';
import { Icon } from './Icons';
import { ManaSymbol } from './Mana';
import { Sheet } from './Sheets';
import { cached } from '../data/cards';
import type { Card, DeckCard } from '../data/types';
import { filterCount, isLandCard, mainRole, mvBucket, mvLabel, noFilter, rarityLabel, SORTS, type DeckFilter, type DeckLayout, type Facet, type Facets, type GroupBy, type ShowKey, type SortBy } from '../engine/deckPage';
import { money } from '../engine/budget';

/** The Deck tab's controls: view, group, sort and what shows beside each card, plus filters and the table's columns. */

export type ViewPrefs = { layout: DeckLayout; group: GroupBy; sort: SortBy; flip: boolean; show: ShowKey[] };
const PREFS_KEY = 'sf.deckView';

const LAYOUTS: [DeckLayout, string][] = [['list', 'List'], ['table', 'Table'], ['grid', 'Grid'], ['stacks', 'Stacks']];
const GROUPS: [GroupBy, string][] = [['type', 'Type'], ['mv', 'Mana Value'], ['role', 'Role'], ['color', 'Color'], ['price', 'Price'], ['rarity', 'Rarity'], ['tag', 'Tags'], ['none', 'No Groups']];
/** Short names, for the button. */
const SHOW_SHORT: Record<ShowKey, string> = { cost: 'Cost', price: 'Price', role: 'Role', rarity: 'Rarity' };
/** No mana value here: the cost already says it (Matt 2027-01-01). Group and Sort still have it. */
const SHOWS: [ShowKey, string][] = [['cost', 'Mana Cost'], ['price', 'Price'], ['role', 'Role'], ['rarity', 'Rarity']];

export function loadPrefs(): ViewPrefs {
  const d: ViewPrefs = { layout: 'list', group: 'type', sort: 'mv', flip: false, show: ['cost', 'price'] };
  const has = (xs: [string, string][], v: unknown) => xs.some(([k]) => k === v);
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const old = localStorage.getItem('sf.deckLayout'); // earlier List / Stacks toggle
    return {
      layout: has(LAYOUTS, p.layout) ? p.layout : old === 'stacks' ? 'stacks' : d.layout,
      group: has(GROUPS, p.group) ? p.group : d.group,
      sort: p.sort in SORTS ? p.sort : d.sort,
      flip: p.flip === true,
      show: Array.isArray(p.show) ? p.show.filter((x: unknown) => has(SHOWS, x)) : d.show,
    };
  } catch { return d; }
}
export const savePrefs = (p: ViewPrefs) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ } };

/** The Maybe Deck stays hidden once you hide it, in every deck, until you show it again (Matt 2027-01-01). */
export const MAYBE = 'Maybe Deck';
const MAYBE_KEY = 'sf.maybeHidden';
export const maybeHidden = () => { try { return localStorage.getItem(MAYBE_KEY) === '1'; } catch { return false; } };
export const saveMaybeHidden = (on: boolean) => { try { if (on) localStorage.setItem(MAYBE_KEY, '1'); else localStorage.removeItem(MAYBE_KEY); } catch { /* private mode */ } };

/* ---------- menus ---------- */

/** A toolbar button that drops down a small menu; tapping outside closes it. */
export function Menu({ label, icon, open, setOpen, align = 'right', children, primary, value, long }: {
  label: string; icon?: string; open: boolean; setOpen: (v: boolean) => void; align?: 'left' | 'right'; children: React.ReactNode; primary?: boolean; long?: boolean;
  value?: string; // set on the view controls: the button shows its name and what it's set to
}) {
  useBack(open, () => setOpen(false));
  return (
    <div className="menu-wrap">
      <button className={(value === undefined ? 'tool-btn' : 'view-btn') + (primary ? ' primary' : '') + (open ? ' on' : '')} aria-haspopup="menu" aria-expanded={open}
        aria-label={value === undefined ? label : `${label}: ${value}`} title={value === undefined ? label : undefined} onClick={() => setOpen(!open)}>
        {value === undefined ? <><Icon name={icon!} size={18} />{primary && <span>{label}</span>}</>
          : <><span className="view-name">{label}<Icon name="down" size={11} /></span><span className="view-value">{value}</span></>}
      </button>
      {open && (
        <>
          <div className="menu-catch" onClick={() => setOpen(false)} />
          <div className={'menu ' + align + (value === undefined ? '' : ' slim') + (long ? ' long' : '')} role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('[data-close]')) setOpen(false); }}>{children}</div>
        </>
      )}
    </div>
  );
}

export function MenuItem({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  return (
    <button className="menu-item" role="menuitem" data-close onClick={onClick}>
      <span className="menu-icon" aria-hidden><Icon name={icon} size={20} /></span>
      <span><b>{title}</b>{sub && <span className="muted small">{sub}</span>}</span>
    </button>
  );
}

/** One line in a view menu. `multi` ones stay open, so several can be ticked. */
function Pick({ on, icon, multi, onClick, children }: { on: boolean; icon?: string; multi?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={'menu-pick' + (on ? ' on' : '')} role={multi ? 'menuitemcheckbox' : 'menuitemradio'} aria-checked={on} data-close={multi ? undefined : ''} onClick={onClick}>
      {icon && <Icon name={icon} size={18} />}<span>{children}</span><span className="menu-tick" aria-hidden>{on ? '✓' : ''}</span>
    </button>
  );
}

export type ToolMenu = 'layout' | 'group' | 'sort' | 'show';
const labelOf = (xs: [string, string][], v: string) => xs.find(([k]) => k === v)?.[1] || '';

/** View, Group, Sort and Show, each with its current setting on the button. */
export function ViewStrip({ prefs, set, menu, setMenu }: { prefs: ViewPrefs; set: (p: Partial<ViewPrefs>) => void; menu: string | null; setMenu: (m: ToolMenu | null) => void }) {
  const at = (m: ToolMenu) => ({ open: menu === m, setOpen: (v: boolean) => setMenu(v ? m : null) });
  const sort = SORTS[prefs.sort];
  const shown = SHOWS.filter(([k]) => prefs.show.includes(k) && !(k === 'cost' && isCards(prefs.layout)));
  const table = prefs.layout === 'table';
  return (
    <div className="view-strip">
      <Menu label="View" value={labelOf(LAYOUTS, prefs.layout)} align="left" {...at('layout')}>
        {LAYOUTS.map(([k, l]) => <Pick key={k} icon={k} on={prefs.layout === k} onClick={() => set({ layout: k })}>{l}</Pick>)}
      </Menu>
      <Menu label="Group" value={prefs.group === 'none' ? 'None' : labelOf(GROUPS, prefs.group)} align="left" long {...at('group')}>
        {GROUPS.map(([k, l]) => <Pick key={k} on={prefs.group === k} onClick={() => set({ group: k })}>{l}</Pick>)}
      </Menu>
      <Menu long label="Sort" value={sort.label} {...at('sort')}>
        {(Object.keys(SORTS) as SortBy[]).map((k) => <Pick key={k} on={prefs.sort === k} onClick={() => set({ sort: k, flip: false })}>{SORTS[k].label}</Pick>)}
        <div className="menu-rule" />
        {sort.ways.map((w, i) => <Pick key={w} on={prefs.flip === (i === 1)} onClick={() => set({ flip: i === 1 })}>{w}</Pick>)}
      </Menu>
      {!table && (
        <Menu label="Show" value={shown.map(([k]) => SHOW_SHORT[k]).join(', ') || 'Names Only'} {...at('show')}>
          {SHOWS.filter(([k]) => !(k === 'cost' && isCards(prefs.layout))).map(([k, l]) => (
            <Pick key={k} multi on={prefs.show.includes(k)} onClick={() => set({ show: prefs.show.includes(k) ? prefs.show.filter((x) => x !== k) : [...prefs.show, k] })}>{l}</Pick>
          ))}
        </Menu>
      )}
    </div>
  );
}
/** Views made of card pictures, which already show the mana cost. */
export const isCards = (l: DeckLayout) => l === 'grid' || l === 'stacks';

/* ---------- facts beside a card ---------- */

export const rankText = (c: Card) => (c.edhrecRank == null ? '–' : `#${c.edhrecRank.toLocaleString()}`);
/** Lands have no mana value worth showing. */
export const mvText = (c: Card) => (isLandCard(c) ? '' : String(c.mv ?? 0));
const priceText = (c: Card | undefined, p: number | null) => (p != null ? money(p) : c && /^Basic\b/.test(c.typeLine) ? '' : '–');

/** What shows for a card: what you ticked under Show, plus whatever it's sorted by, so the order always makes sense. */
export function cardFacts(name: string, prefs: ViewPrefs, price: number | null): { key: string; text: string; title?: string }[] {
  const c = cached(name);
  if (!c) return [];
  const on = (k: ShowKey) => prefs.show.includes(k) || prefs.sort === k;
  const out: { key: string; text: string; title?: string }[] = [];
  if (on('role')) out.push({ key: 'role', text: isLandCard(c) ? '' : mainRole(c) || '' });
  if (on('rarity')) out.push({ key: 'rarity ' + (c.rarity || ''), text: rarityLabel(c.rarity) });
  if (prefs.sort === 'rank') out.push({ key: 'rank', text: rankText(c), title: 'Rank by how many decks play it' });
  // Sorted by mana value, the cost already shows it.
  if (prefs.sort === 'mv' && !prefs.show.includes('cost') && !isCards(prefs.layout) && mvText(c)) out.push({ key: 'mv', text: `MV ${mvText(c)}`, title: 'Mana value' });
  if (on('price')) out.push({ key: 'price', text: priceText(c, price) });
  return out.filter((x) => x.text || x.key === 'price');
}

/* ---------- table ---------- */

/** No mana value column: the cost already shows it, and sorts by it (Matt 2026-12-31). */
type Col = { key: string; label: string; sort?: SortBy };
const COLS: Col[] = [
  { key: 'name', label: 'Name', sort: 'name' }, { key: 'cost', label: 'Cost', sort: 'mv' }, { key: 'type', label: 'Type', sort: 'type' }, { key: 'role', label: 'Role' },
  { key: 'rarity', label: 'Rarity', sort: 'rarity' }, { key: 'rank', label: 'Popularity', sort: 'rank' }, { key: 'price', label: 'Price', sort: 'price' },
];
/** On a phone the table fits one more column beside name and price: the sorted one, else the cost. */
export const phoneCol = (s: SortBy) => (s === 'type' || s === 'rarity' || s === 'rank' ? s : 'cost');

/** Column names. Tap one to sort by it, again to turn it around. */
export function TableHead({ prefs, set }: { prefs: ViewPrefs; set: (p: Partial<ViewPrefs>) => void }) {
  return (
    <div className="table-head table-line" role="group" aria-label="Sort by column">
      <span className="tc-qty" />
      {COLS.map((c) => {
        const on = c.sort === prefs.sort;
        return c.sort ? (
          <button key={c.key} className={`tc-${c.key}` + (on ? ' on' : '')} aria-pressed={on} title={on ? `${SORTS[c.sort].ways[prefs.flip ? 1 : 0]}. Tap to turn around` : `Sort by ${SORTS[c.sort].label}`}
            onClick={() => set(on ? { flip: !prefs.flip } : { sort: c.sort, flip: false })}>{c.label}{on && <Icon name="down" size={12} className={prefs.flip ? 'up' : ''} />}</button>
        ) : <span key={c.key} className={`tc-${c.key}`}>{c.label}</span>;
      })}
    </div>
  );
}

/** A table row's cells after the name. */
export function TableCells({ card, price, cost }: { card: Card | undefined; price: number | null; cost: React.ReactNode }) {
  if (!card) return null;
  const type = card.typeLine.split(' // ')[0];
  return (
    <>
      <span className="tc-cost">{cost}</span>
      <span className="tc-type" title={type}>{type.replace(/^(Legendary|Basic|Snow) /, '')}</span>
      <span className="tc-role">{isLandCard(card) ? '' : mainRole(card) || ''}</span>
      <span className={'tc-rarity ' + (card.rarity || '')}>{rarityLabel(card.rarity)}</span>
      <span className="tc-rank">{rankText(card)}</span>
      <span className="tc-price">{priceText(card, price)}</span>
    </>
  );
}

/* ---------- mana curve in the header ---------- */

/** Wide windows: the deck's curve beside its name. Tap a bar to see just those cards. */
export function HeroCurve({ cards, on, onToggle }: { cards: DeckCard[]; on: number[]; onToggle: (mv: number) => void }) {
  const counts = Array(8).fill(0) as number[];
  for (const dc of cards) { const c = cached(dc.name); if (c && !isLandCard(c)) counts[mvBucket(c)] += dc.qty; }
  const max = Math.max(...counts);
  if (!max) return null;
  return (
    <div className="hero-curve" role="group" aria-label="Mana curve" onClick={(e) => e.stopPropagation()}>
      {counts.map((n, mv) => (
        <button key={mv} className={on.includes(mv) ? 'on' : ''} aria-pressed={on.includes(mv)} disabled={!n && !on.includes(mv)} aria-label={`${n} at mana value ${mvLabel(mv)}`} title={`${n} at mana value ${mvLabel(mv)}`} onClick={() => onToggle(mv)}>
          <span className="hc-bar"><span className="hc-n">{n || ''}</span><i style={{ height: `calc((100% - 15px) * ${(n / max).toFixed(3)})` }} /></span><span className="hc-mv">{mvLabel(mv)}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- filters ---------- */

export const toggled = <T,>(xs: T[], v: T) => (xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v]);

function Part<T extends string | number>({ label, options, on, onToggle, mark }: { label: string; options: Facet<T>[]; on: T[]; onToggle: (v: T) => void; mark?: (v: T) => React.ReactNode }) {
  if (!options.length) return null;
  return (
    <div className="filter-part">
      <b>{label}</b>
      <div className="chips" role="group" aria-label={label}>
        {options.map((o) => <button key={o.value} className={'chip small' + (on.includes(o.value) ? ' on' : '')} aria-pressed={on.includes(o.value)} onClick={() => onToggle(o.value)}>{mark?.(o.value)}{o.label} <span className="chip-n">{o.count}</span></button>)}
      </div>
    </div>
  );
}

/** Every filter in one place. The deck behind it follows along; the button says how many are left. */
export function FilterSheet({ f, set, facets, left, onClose }: { f: DeckFilter; set: (f: DeckFilter) => void; facets: Facets; left: number; onClose: () => void }) {
  return (
    <Sheet title="Filter Cards" side onClose={onClose} className="filter-sheet">
      <Part label="Type" options={facets.types} on={f.types} onToggle={(v) => set({ ...f, types: toggled(f.types, v) })} />
      <Part label="Role" options={facets.roles} on={f.roles} onToggle={(v) => set({ ...f, roles: toggled(f.roles, v) })} />
      <Part label="Mana Value" options={facets.mvs} on={f.mvs} onToggle={(v) => set({ ...f, mvs: toggled(f.mvs, v) })} />
      <Part label="Price" options={facets.prices} on={f.prices} onToggle={(v) => set({ ...f, prices: toggled(f.prices, v) })} />
      {facets.colors.length > 1 && <Part label="Color" options={facets.colors} on={f.colors} onToggle={(v) => set({ ...f, colors: toggled(f.colors, v) })} mark={(v) => <ManaSymbol s={v} />} />}
      <Part label="Rarity" options={facets.rarities} on={f.rarities} onToggle={(v) => set({ ...f, rarities: toggled(f.rarities, v) })} />
      {(facets.gc > 0 || f.gc) && <Part label="Bracket" options={[{ value: 'gc', label: 'Game Changers', count: facets.gc }]} on={f.gc ? ['gc'] : []} onToggle={() => set({ ...f, gc: !f.gc })} />}
      <div className="filter-foot">
        <button className="btn ghost" disabled={!filterCount(f)} onClick={() => set(noFilter)}>Clear</button>
        <button className="btn" onClick={onClose}>{left ? `See ${left} Card${left === 1 ? '' : 's'}` : 'No Matches'}</button>
      </div>
    </Sheet>
  );
}
