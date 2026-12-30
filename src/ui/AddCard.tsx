import { colorQuery } from '../engine/rulebreaker';
import { useEffect, useRef, useState } from 'react';
import type { Card } from '../data/types';
import { cached, fold, guessCard, isSyntaxQuery, pickerSearch, refreshLowPrices, syntaxSearch } from '../data/cards';
import { formatQuery } from '../engine/pauper';
import { companionQuery } from '../engine/companion';
import { budgetWarning, currency } from '../engine/budget';
import { addBlock, addRow, enterPick } from '../engine/quickAdd';
import { useStore } from '../state/store';
import { useStats } from './hooks';
import { Icon } from './Icons';
import { ManaCost } from './Mana';
import { CardDetails, Sheet } from './Sheets';
import { OVERLAYS, typing } from './SwipeStack';

/** Scryfall syntax examples for Add Card (tap one to try it). */
export const SEARCH_TIPS: [string, string][] = [
  ['otag:ramp mv<=2', 'Cheap ramp'],
  ['t:creature o:"draw a card"', 'Creatures that draw'],
  ['otag:removal usd<1', 'Removal under $1'],
  ['o:sacrifice t:artifact', 'Artifacts that sacrifice'],
  ['kw:flying pow>=4', 'Big flyers'],
  ['is:gamechanger', 'Game Changers'],
];

const SHOWN = 10; // name matches listed

/** "/" opens Add a Card from any deck screen on desktop, unless you're typing or something is already open. */
export function useAddKey(on: boolean, open: () => void) {
  useEffect(() => {
    if (!on) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector(OVERLAYS)) return;
      e.preventDefault(); // or the slash lands in the box
      open();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
}

/**
 * Add any card by name (or a Scryfall search): + puts it in the deck and the box is ready for the next one.
 * Only cards the deck can legally run are listed. A tap on the name shows the card, with Maybe and Sideboard.
 */
export function SearchSheet({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [hitsFor, setHitsFor] = useState(''); // what was typed when `hits` came back
  const entered = useRef<string>(); // Enter was pressed before the names for it came back
  const [guess, setGuess] = useState<{ name?: string; text?: string }>(); // nothing legal matched: the closest name, or why there's nothing
  const [, redraw] = useState(0); // prices have loaded
  const [found, setFound] = useState<{ q: string; cards: Card[]; total: number; error?: string; warning?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tips, setTips] = useState(false);
  const [preview, setPreview] = useState<Card | null>(null);
  const [added, setAdded] = useState<string>();
  const box = useRef<HTMLInputElement>(null);
  const adding = useRef(false);
  const { addCard, moveBoard, undo, identity } = useStore();
  const { deck, stats } = useStats();
  const budget = !!(deck?.budgetCard || deck?.budgetDeck);
  const warn = preview && deck && stats ? budgetWarning(preview, deck, stats.price) : null;
  const syntax = isSyntaxQuery(q);
  const scope = `${formatQuery(deck)} game:paper ${colorQuery(identity, deck)}${companionQuery(deck?.companion)}`;
  // The search leaves most of it out; this settles what a search can't ask (Tolabow's one color, a companion's rule).
  const legal = (c: Card) => !!deck && (deck.commanders.includes(c.name) || !addBlock(c, deck, identity));
  useEffect(() => {
    let live = true;
    if (syntax) {
      setHits([]); setGuess(undefined); setBusy(true);
      const t = setTimeout(async () => { const r = await syntaxSearch(q, scope); if (live) { setFound({ q, ...r }); setBusy(false); } }, 500);
      return () => { live = false; clearTimeout(t); };
    }
    setBusy(false);
    if (q.trim().length < 2) return; // just added one: its row stays up until you type again
    setFound(null);
    const t = setTimeout(async () => {
      const res = await pickerSearch(q, scope, undefined, SHOWN * 3, { urgent: true });
      let names = res.cards.filter(legal).slice(0, SHOWN).map((c) => c.name);
      let near: Card | undefined;
      if (live && !names.length && res.ok) near = await guessCard(q);
      if (!live) return;
      const why = near && deck && !legal(near) ? addBlock(near, deck, identity) : null;
      if (near && !why) names = [near.name];
      setHits(names); setHitsFor(q);
      setGuess(names.length ? near && { name: near.name }
        : { text: !res.ok ? 'Couldn\'t reach Scryfall. Try again in a moment.' : why ? `${near!.name} is ${why}.` : `No card called “${q.trim()}” fits this deck.` });
      if (budget) await refreshLowPrices(names, currency()).catch(() => undefined);
      if (live) redraw((n) => n + 1);
    }, 200);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, syntax, scope, budget]);
  const row = (name: string) => deck ? addRow(cached(name)?.name ?? name, cached(name), deck, stats?.price) : { qty: 0, canAdd: false };
  const add = async (name: string) => {
    if (adding.current || !row(name).canAdd) return;
    adding.current = true;
    if (!syntax) { setQ(''); box.current?.focus(); } // focus inside the tap, or iPhones drop the keyboard
    try {
      if (row(name).board === 'side') moveBoard(name, 'main', 'side');
      else await addCard(name, 'search');
      setAdded(cached(name)?.name ?? name);
    } finally { adding.current = false; }
  };
  // While the next names are on their way, keep only the listed ones that still match what's typed.
  const words = q && hitsFor !== q ? fold(q).split(' ') : [];
  const rows = hits.filter((n) => words.every((w) => fold(n).includes(w)));
  const enter = () => {
    if (syntax || preview) return box.current?.blur();
    if (hitsFor !== q) { entered.current = q; return; }
    entered.current = undefined;
    const name = guess ? undefined : enterPick(q, hits);
    if (name) void add(name); else box.current?.blur();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (q && entered.current === q && hitsFor === q) enter(); }, [hitsFor, q]);
  const last = deck?.history[deck.history.length - 1];
  const canUndo = !!added && !!last && (last.kind === 'add' || last.kind === 'board') && last.name === added;
  // Checked again as it's drawn: an add can settle Tolabow's extra color, which rules out the rest.
  const list = (names: string[]) => (
    <ul className="list add-rows">
      {names.filter((n) => { const c = cached(n); return !!c && legal(c); }).map((name) => {
        const r = row(name);
        const card = cached(name);
        return (
          <li key={name}>
            <button className="add-name" onClick={() => card && setPreview(card)}>
              <span>{name}</span>
              {r.note && <span className="muted small">{r.note}</span>}
            </button>
            {card && <ManaCost cost={card.manaCost} />}
            <button className={'add-plus' + (r.qty ? ' in' : '')} disabled={!r.canAdd} onClick={() => void add(name)}
              aria-label={r.canAdd ? `Add ${name}` : `${name}: ${r.note ?? ''}`}>
              {r.canAdd ? <Icon name="plus" size={20} /> : r.qty ? '✓' : '–'}
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <Sheet onClose={onClose} title="Add a Card" className="tall">
      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) enter(); else box.current?.blur(); }}>
        <input ref={box} autoFocus className="input" placeholder="Card name, or t:creature mv<=2" value={q}
          onChange={(e) => { setQ(e.target.value); setPreview(null); setAdded(undefined); if (e.target.value.trim().length < 2) { setHits([]); setHitsFor(''); setGuess(undefined); setFound(null); } }}
          aria-label="Card name or Scryfall search" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="done" />
      </form>
      <div role="status">
        {canUndo && !preview && <p className="add-done">✓ Added {added} <button className="link" onClick={() => { undo(); setAdded(undefined); }}>Undo</button></p>}
      </div>
      {(syntax || !hits.length) && !preview && (
        <div className="row wrap search-opts">
          <button className="link small" onClick={() => setTips(!tips)} aria-expanded={tips}>{tips ? 'Hide Search Tips' : 'Search Tips'}</button>
        </div>
      )}
      {tips && !preview && (syntax || !hits.length) && (
        <div className="search-tips">
          <p className="muted small">Type Scryfall search words. <a href="https://scryfall.com/docs/syntax" target="_blank" rel="noopener">All of them</a></p>
          <div className="row wrap">{SEARCH_TIPS.map(([t, l]) => <button key={t} className="chip small" title={t} onClick={() => { setQ(t); setTips(false); }}>{l}</button>)}</div>
        </div>
      )}
      {preview ? (
        <CardDetails card={preview} actions={
          <>
            {warn && <div className="muted small">{warn}. You can still add it.</div>}
            <button className="btn" onClick={async () => { await addCard(preview.name, 'search'); onClose(); }}>Add to Deck</button>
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
            <p className="muted small">{found.total ? `${found.total.toLocaleString()} card${found.total === 1 ? '' : 's'}${found.total > found.cards.length ? `, top ${found.cards.length} shown` : ''}` : 'No cards that fit this deck match.'}{found.warning ? ` ${found.warning}` : ''}</p>
          )}
          {!busy && !!found?.cards.length && list(found.cards.map((c) => c.name))}
        </>
      ) : (
        <>
          {q.trim().length > 1 && hitsFor !== q && !rows.length && <p className="muted small">Searching…</p>}
          {guess && (!q || hitsFor === q) && <p className="muted small">{guess.name ? 'Did you mean:' : guess.text}</p>}
          {rows.length > 0 && list(rows)}
        </>
      )}
    </Sheet>
  );
}
