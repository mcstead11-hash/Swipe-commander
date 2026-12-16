import { useState } from 'react';
import {
  advancedSearch, emptyAdvanced, CRITERIA, TYPE_WORDS,
  type AdvancedForm, type Chip, type Compare, type StatKey, type PriceKey, type Rarity, type SortKey, type SortDir, type ColorMatch,
} from '../engine/freeSwipe';
import { ManaSymbol } from './Mana';

const COLOR_BOXES: [string, string][] = [['w', 'White'], ['u', 'Blue'], ['b', 'Black'], ['r', 'Red'], ['g', 'Green'], ['c', 'Colorless']];
const COMPARES: [Compare, string][] = [['=', 'equal to'], ['<', 'less than'], ['>', 'greater than'], ['<=', 'less than or equal to'], ['>=', 'greater than or equal to'], ['!=', 'not equal to']];
const STATS: [StatKey, string][] = [['mv', 'Mana Value'], ['pow', 'Power'], ['tou', 'Toughness'], ['loy', 'Loyalty']];
const RARITIES: [Rarity, string][] = [['c', 'Common'], ['u', 'Uncommon'], ['r', 'Rare'], ['m', 'Mythic Rare']];
const SORTS: [SortKey, string][] = [['edhrec', 'EDHREC Rank'], ['name', 'Name'], ['cmc', 'Mana Value'], ['usd', 'Price: USD'], ['released', 'Release Date'], ['rarity', 'Rarity'], ['color', 'Color'], ['power', 'Power'], ['toughness', 'Toughness'], ['artist', 'Artist Name']];
const DIRS: [SortDir, string][] = [['auto', 'Auto'], ['asc', 'Ascending'], ['desc', 'Descending']];

/** A row of the form: label on the left (stacked on phones), the field, then a short hint. */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="sform-row">
      <div className="sform-label">{label}</div>
      <div className="sform-field">
        {children}
        {hint && <div className="sform-hint">{hint}</div>}
      </div>
    </div>
  );
}

/** Is / Not chips (types, criteria): tap the word to flip it, ✕ to take it off. */
function Chips({ list, label, onChange }: { list: Chip[]; label: (v: string) => string; onChange: (l: Chip[]) => void }) {
  if (!list.length) return null;
  return (
    <div className="sform-chips">
      {list.map((c, i) => (
        <span key={c.value} className={'chip small' + (c.not ? ' sform-not' : ' on')}>
          <button type="button" onClick={() => onChange(list.map((x, j) => (j === i ? { ...x, not: !x.not } : x)))} aria-label={`${c.not ? 'Not' : 'Is'} ${label(c.value)}, tap to flip`}>
            {c.not ? 'Not' : 'Is'} {label(c.value)}
          </button>
          <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={`Remove ${label(c.value)}`}>✕</button>
        </span>
      ))}
    </div>
  );
}

function Boxes({ list, on, onChange, symbols }: { list: [string, string][]; on: string[]; onChange: (v: string[]) => void; symbols?: boolean }) {
  return (
    <div className="sform-boxes">
      {list.map(([v, name]) => (
        <label key={v} className="sform-box">
          <input type="checkbox" checked={on.includes(v)} onChange={() => onChange(on.includes(v) ? on.filter((x) => x !== v) : [...on, v])} />
          {symbols && <ManaSymbol s={v} />}
          <span>{name}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Free Swipe's Advanced Search, laid out like Scryfall's advanced search page. Builds one Scryfall
 * search and hands it back; Games and Formats are left out because Free Swipe always searches
 * Commander-legal paper cards.
 */
export function AdvancedSearch({ form, setForm, onSearch, onClose }: {
  form: AdvancedForm;
  setForm: (f: AdvancedForm) => void;
  onSearch: (r: ReturnType<typeof advancedSearch>) => void;
  /** Back to the cards; left out when there's no search to go back to. */
  onClose?: () => void;
}) {
  const [type, setType] = useState('');
  const f = form;
  const set = <K extends keyof AdvancedForm>(k: K, v: AdvancedForm[K]) => setForm({ ...f, [k]: v });
  const addType = () => {
    const v = type.trim();
    if (v && !f.types.some((t) => t.value.toLowerCase() === v.toLowerCase())) set('types', [...f.types, { value: v }]);
    setType('');
  };
  // A type typed but not added yet still counts.
  const pending = type.trim() && !f.types.some((t) => t.value.toLowerCase() === type.trim().toLowerCase()) ? [{ value: type.trim() }] : [];
  const run = { ...f, types: [...f.types, ...pending] };
  const identity = f.identity;
  const built = advancedSearch(run);
  const critName = (v: string) => CRITERIA.find(([k]) => k === v)?.[1] || v;

  return (
    <form className="sform" onSubmit={(e) => { e.preventDefault(); addType(); onSearch(advancedSearch(run)); }}>
      <div className="sform-top">
        <h2>Advanced Search</h2>
        {onClose && <button type="button" className="link muted" onClick={onClose}>Back to Swiping</button>}
      </div>
      <p className="muted small">Always Commander-legal paper cards.</p>

      <Field label="Card Name" hint='Any words in the name, e.g. "Fire"'>
        <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Any words in the name" aria-label="Card name" />
      </Field>
      <Field label="Text" hint='Any rules text, e.g. "draw a card". Use ~ for the card’s own name.'>
        <input className="input" value={f.text} onChange={(e) => set('text', e.target.value)} placeholder="Any rules text" aria-label="Rules text" />
      </Field>
      <Field label="Type Line" hint="Add types, supertypes or subtypes. Tap one to switch between Is and Not.">
        <div className="sform-inline">
          <input className="input" list="sform-types" value={type} onChange={(e) => setType(e.target.value)} placeholder="Enter a type, e.g. Goblin"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addType(); } }} aria-label="Type line" />
          <datalist id="sform-types">{TYPE_WORDS.map((t) => <option key={t} value={t} />)}</datalist>
          <button type="button" className="btn ghost" onClick={addType} disabled={!type.trim()}>Add</button>
        </div>
        <Chips list={f.types} label={(v) => v} onChange={(l) => set('types', l)} />
      </Field>
      <Field label="Colors">
        <Boxes list={COLOR_BOXES} on={f.colors} onChange={(v) => set('colors', v)} symbols />
        <select className="input sform-select" value={f.colorMatch} onChange={(e) => set('colorMatch', e.target.value as ColorMatch)} aria-label="How colors match">
          <option value="=">Exactly these colors</option>
          <option value=">=">Including these colors</option>
          <option value="<=">At most these colors</option>
        </select>
      </Field>
      <Field label="Commander" hint="Fits a commander of these colors.">
        <Boxes list={COLOR_BOXES} on={identity} onChange={(v) => set('identity', v)} symbols />
      </Field>
      <Field label="Mana Cost" hint="Any mana symbols, e.g. {W}{W} or 2UU">
        <input className="input" value={f.mana} onChange={(e) => set('mana', e.target.value)} placeholder="{W}{W}" aria-label="Mana cost" autoCapitalize="characters" />
      </Field>
      <Field label="Stats">
        {f.stats.map((s, i) => (
          <div key={i} className="sform-inline sform-stat">
            <select className="input" value={s.key} onChange={(e) => set('stats', f.stats.map((x, j) => (j === i ? { ...x, key: e.target.value as StatKey } : x)))} aria-label="Stat">
              {STATS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <select className="input" value={s.cmp} onChange={(e) => set('stats', f.stats.map((x, j) => (j === i ? { ...x, cmp: e.target.value as Compare } : x)))} aria-label="Compare">
              {COMPARES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <input className="input sform-num" inputMode="numeric" value={s.value} placeholder="Any value, e.g. 2" onChange={(e) => set('stats', f.stats.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} aria-label="Value" />
            {f.stats.length > 1 && <button type="button" className="link muted" aria-label="Remove stat" onClick={() => set('stats', f.stats.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="link sform-more" onClick={() => set('stats', [...f.stats, { key: 'mv', cmp: '=', value: '' }])}>+ Add Another Stat</button>
      </Field>
      <Field label="Sets" hint="Set codes, e.g. MH3, CMM">
        <input className="input" value={f.sets} onChange={(e) => set('sets', e.target.value)} placeholder="Set codes" aria-label="Sets" autoCapitalize="characters" />
      </Field>
      <Field label="Block" hint="Block code, e.g. ISD">
        <input className="input" value={f.block} onChange={(e) => set('block', e.target.value)} placeholder="Block code" aria-label="Block" autoCapitalize="characters" />
      </Field>
      <Field label="Rarity" hint="Any of these rarities.">
        <Boxes list={RARITIES} on={f.rarity} onChange={(v) => set('rarity', v as Rarity[])} />
      </Field>
      <Field label="Criteria" hint="Tap one to switch between Is and Not.">
        <select className="input" value="" aria-label="Add a criterion" onChange={(e) => {
          const v = e.target.value;
          if (v && !f.criteria.some((c) => c.value === v)) set('criteria', [...f.criteria, { value: v }]);
        }}>
          <option value="">Add a criterion…</option>
          {CRITERIA.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <Chips list={f.criteria} label={critName} onChange={(l) => set('criteria', l)} />
      </Field>
      <Field label="Prices">
        {f.prices.map((p, i) => (
          <div key={i} className="sform-inline sform-stat">
            <select className="input" value={p.key} onChange={(e) => set('prices', f.prices.map((x, j) => (j === i ? { ...x, key: e.target.value as PriceKey } : x)))} aria-label="Currency">
              <option value="usd">USD</option>
              <option value="eur">EUR</option>
            </select>
            <select className="input" value={p.cmp} onChange={(e) => set('prices', f.prices.map((x, j) => (j === i ? { ...x, cmp: e.target.value as Compare } : x)))} aria-label="Compare">
              {COMPARES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <input className="input sform-num" inputMode="decimal" value={p.value} placeholder="Any value, e.g. 15.00" onChange={(e) => set('prices', f.prices.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} aria-label="Price" />
            {f.prices.length > 1 && <button type="button" className="link muted" aria-label="Remove price" onClick={() => set('prices', f.prices.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="link sform-more" onClick={() => set('prices', [...f.prices, { key: 'usd', cmp: '<', value: '' }])}>+ Add Another Price</button>
      </Field>
      <Field label="Artist" hint='Any artist name, e.g. "Magali"'>
        <input className="input" value={f.artist} onChange={(e) => set('artist', e.target.value)} placeholder="Any artist name" aria-label="Artist" />
      </Field>
      <Field label="Flavor Text" hint='Any flavor text, e.g. "Kjeldor"'>
        <input className="input" value={f.flavor} onChange={(e) => set('flavor', e.target.value)} placeholder="Any flavor text" aria-label="Flavor text" />
      </Field>
      <Field label="Lore Finder" hint='Any name, place or story word, e.g. "Jhoira"'>
        <input className="input" value={f.lore} onChange={(e) => set('lore', e.target.value)} placeholder="Any lore word" aria-label="Lore finder" />
      </Field>
      <Field label="Sort By">
        <div className="sform-inline">
          <select className="input" value={f.order} onChange={(e) => set('order', e.target.value as SortKey)} aria-label="Sort by">
            {SORTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <select className="input" value={f.dir} onChange={(e) => set('dir', e.target.value as SortDir)} aria-label="Sort direction">
            {DIRS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
      </Field>

      <div className="sform-foot">
        {built.q || built.colors.length ? <code className="sform-q">{[built.q, built.colors.length ? `id<=${built.colors.join('').toLowerCase()}` : ''].filter(Boolean).join(' ')}</code> : <span className="muted small">Fill in anything above.</span>}
        <div className="row">
          <button type="button" className="btn ghost" onClick={() => { setType(''); setForm(emptyAdvanced()); }}>Clear</button>
          <button type="submit" className="btn" disabled={!built.q}>Search With These Options</button>
        </div>
      </div>
    </form>
  );
}
