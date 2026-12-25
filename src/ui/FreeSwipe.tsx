import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { syntaxSearch, cached, getCards, isSyntaxQuery } from '../data/cards';
import { plainToScryfall, colorScope, saveCard, emptyAdvanced, type AdvancedForm, boxAndForm } from '../engine/freeSwipe';
import { ruleHides } from '../engine/rules';
import { AdvancedSearch } from './AdvancedSearch';
import type { Board, Card, Color, Deck } from '../data/types';
import { SwipeStack, KeyHint, swipeVia, useLongPress } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { Cap } from './SwipeView';
import { ManaCost, ManaSymbol } from './Mana';
import { Icon } from './Icons';
import { DeckTargets, sentNote } from './SendToDeck';
import { ListPicker } from './ListPicker';
import { listsOf, withCards, withoutCards } from '../engine/lists';

/** Plain-word searches to try (tap one). */
export const FREE_EXAMPLES = ['Blue mana rocks', 'Cheap green removal', 'Black sacrifice outlets', 'Elves', 'Red token makers under $2', 'Instant card draw'];
const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G'];
const COLOR_NAME: Record<Color, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
/** Fetch the next page when this many cards are left. */
const REFILL_AT = 8;

type Step = { name: string; dir: 'right' | 'left'; into?: { deckId: string; board: Board }; listId?: string };
type Run = { q: string; colors: Color[]; order?: string; dir?: string };
const SORT_NAME: Record<string, string> = { name: 'name', cmc: 'mana value', usd: 'price', released: 'release date', rarity: 'rarity', color: 'color', power: 'power', toughness: 'toughness', artist: 'artist' };

/**
 * Free Swipe: swipe through any search without a deck. Right saves a card, left skips it. Saved cards
 * wait in Saved until you send them to a deck or its Maybe pile. Right swipes can also go straight to a deck or a list.
 * `start`: a search to open on (from a list's Swipe button) instead of the Advanced Search form.
 */
export function FreeSwipeScreen({ onHome, onList, start }: { onHome: () => void; onList?: () => void; start?: string }) {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const saved = settings.freeSaved || [];
  const [text, setText] = useState(start ?? settings.freeLast?.q ?? '');
  const [colors, setColors] = useState<Color[]>(start ? [] : settings.freeLast?.colors || []);
  const [run, setRun] = useState<Run | undefined>(start ? { q: start, colors: [] } : settings.freeLast);
  // Opens on Advanced Search, like Scryfall's page (Matt 2026-12-16); a search swaps it for the cards.
  const [adv, setAdv] = useState(!start);
  const [advForm, setAdvForm] = useState<AdvancedForm>(() => ({ ...emptyAdvanced(), identity: colors.map((c) => c.toLowerCase()) }));
  /** The last search run from the form: what was in the box, and the joined search that replaced it. */
  const fromForm = useRef<{ box: string; q: string }>();
  const [cards, setCards] = useState<Card[]>([]);
  const [i, setI] = useState(0);
  const [found, setFound] = useState<{ total: number; more: boolean; page: number; error?: string; warning?: string }>();
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [details, setDetails] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const gen = useRef(0);
  const decks = useStore((s) => s.decks);
  const sendCards = useStore((s) => s.sendCards);
  const takeBack = useStore((s) => s.takeBack);
  const [toast, setToast] = useState('');
  const target = settings.freeTarget;
  const packages = useStore((s) => s.packages);
  const savePackage = useStore((s) => s.savePackage);
  const lists = useMemo(() => listsOf(packages), [packages]);
  const targetList = target?.listId ? lists.find((l) => l.id === target.listId) : undefined;
  const listNow = (id: string) => useStore.getState().packages.find((l) => l.id === id);
  const targetDeck = target && !target.listId ? decks.find((d) => d.id === target.deckId) : undefined;
  const deckList = useMemo(() => [...decks].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)), [decks]);
  const addWord = targetDeck ? 'Add' : 'Save';
  /** Pick where right swipes go. A deck also sets the color row to its colors, so only cards that fit show up. */
  const pickTarget = (deckId: string, board: Board = target?.board || 'main') => {
    if (!deckId) return updateSettings({ freeTarget: undefined });
    if (deckId.startsWith('list:')) return updateSettings({ freeTarget: { deckId: '', board: 'main', listId: deckId.slice(5) } });
    updateSettings({ freeTarget: { deckId, board } });
    const d = decks.find((x) => x.id === deckId);
    if (!d || deckId === target?.deckId) return;
    // Rules for this kind of deck take effect on the cards still to come.
    setCards((cs) => cs.filter((c, n) => n <= i || !ruleHides(c, d)));
    void getCards(d.commanders).then((m) => {
      const id = [...new Set(d.commanders.flatMap((n) => [...m.values()].find((c) => c.name === n)?.identity || []))];
      const next = COLORS.filter((c) => id.includes(c));
      if (next.length) { setColors(next); setAdvForm((f) => ({ ...f, identity: next.map((x) => x.toLowerCase()) })); if (run && !adv) go(text, next, { order: run.order, dir: run.dir }); }
    });
  };

  const query = run ? plainToScryfall(run.q) : '';
  const scope = ['f:commander', 'game:paper', colorScope(run?.colors || [])].filter(Boolean).join(' ');

  const fetchPage = async (page: number) => {
    if (!query) return;
    const g = gen.current;
    setBusy(true);
    const r = await syntaxSearch(query, scope, page, { order: run?.order, dir: run?.dir });
    if (g !== gen.current) return;
    setBusy(false);
    setFound({ total: r.total, more: !!r.more, page, error: r.error, warning: r.warning });
    const have = new Set([...(useStore.getState().settings.freeSaved || []), ...((targetList && listNow(targetList.id)?.cards) || [])]);
    setCards((prev) => {
      const seen = new Set(prev.map((c) => c.name));
      return [...prev, ...r.cards.filter((c) => !ruleHides(c, targetDeck) && !seen.has(c.name) && (page > 1 || !have.has(c.name)))];
    });
  };

  // A new search starts a fresh feed.
  useEffect(() => {
    gen.current++;
    setCards([]); setI(0); setSteps([]); setFound(undefined);
    if (query) void fetchPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scope, run?.order, run?.dir]);
  // Near the end of a page: load the next one.
  useEffect(() => {
    if (!busy && found?.more && cards.length - i <= REFILL_AT) void fetchPage(found.page + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, cards.length, found?.more, busy]);

  const go = (q = text, c = colors, sort: Pick<Run, 'order' | 'dir'> = {}) => {
    const next: Run = { q: q.trim(), colors: c, ...sort };
    setText(next.q);
    setRun(next.q ? next : undefined);
    updateSettings({ freeLast: next.q ? next : undefined });
  };
  const toggleColor = (c: Color) => {
    const next = colors.includes(c) ? colors.filter((x) => x !== c) : COLORS.filter((x) => x === c || colors.includes(x));
    setColors(next);
    setAdvForm((f) => ({ ...f, identity: [...next.map((x) => x.toLowerCase()), ...(f.identity.includes('c') && !next.length ? ['c'] : [])] }));
    if (run && !adv) go(text, next, { order: run.order, dir: run.dir });
  };

  const cur = cards[i];
  const save = (name: string) => updateSettings({ freeSaved: saveCard(useStore.getState().settings.freeSaved || [], name) });
  const swipe = (dir: 'right' | 'left') => {
    if (!cur) return;
    const name = cur.name;
    setI((x) => x + 1);
    if (dir === 'left') { setSteps((s) => [...s, { name, dir }]); return; }
    if (targetList) {
      const l = listNow(targetList.id);
      if (l && !l.cards.includes(name)) { savePackage({ ...l, cards: withCards(l.cards, [name]) }); setSteps((s) => [...s, { name, dir, listId: l.id }]); }
      else setSteps((s) => [...s, { name, dir: 'left' }]); // already on it: undo has nothing to take off
      return;
    }
    if (!targetDeck || !target) { save(name); setSteps((s) => [...s, { name, dir }]); return; }
    // Straight into the picked deck. A card that can't go in (off-color, not Pauper-legal) is saved instead.
    const into = { deckId: target.deckId, board: target.board };
    setSteps((s) => [...s, { name, dir, into }]);
    void sendCards(into.deckId, [name], into.board).then((r) => {
      if (r.added.length) return setToast('');
      if (r.offColor.length) { save(name); setToast(`${name} isn't in ${targetDeck.name}'s colors, so it went to Saved.`); }
      else setToast(`${name} is already in ${targetDeck.name}.`);
      setSteps((s) => s.map((x) => (x.name === name && x.into ? { name, dir } : x)));
    });
  };
  const undo = () => {
    const last = steps[steps.length - 1];
    if (!last) return;
    if (last.dir === 'right' && last.into) takeBack(last.into.deckId, last.name, last.into.board);
    else if (last.listId) { const l = listNow(last.listId); if (l) savePackage({ ...l, cards: withoutCards(l.cards, [last.name]) }); }
    else if (last.dir === 'right') updateSettings({ freeSaved: (useStore.getState().settings.freeSaved || []).filter((n) => n !== last.name) });
    setToast('');
    setSteps((s) => s.slice(0, -1));
    setI((x) => Math.max(0, x - 1));
  };
  const skipPress = useLongPress(() => swipeVia('left'), () => swipeVia('left'));
  const savePress = useLongPress(() => swipeVia('right'), () => swipeVia('right'));
  const plain = !!run && !isSyntaxQuery(run.q);
  const openAdv = () => {
    const last = fromForm.current;
    // Untouched since: split it back into box and fields. Edited: the box has it all, so the fields start empty.
    const same = !last || text.trim() === last.q;
    if (last && same) setText(last.box);
    if (!same) fromForm.current = undefined;
    setAdvForm((f) => ({ ...(same ? f : emptyAdvanced()), identity: colors.length ? colors.map((c) => c.toLowerCase()) : same && f.identity.includes('c') ? ['c'] : [] }));
    setAdv(true);
  };
  /** Runs the search box and the form together, from either Search button. */
  const advGo = () => {
    const r = boxAndForm(text, advForm);
    if (!r.q) return;
    fromForm.current = { box: text.trim(), q: r.q };
    setAdv(false);
    setColors(r.colors);
    go(r.q, r.colors, { order: r.order, dir: r.dir });
  };

  return (
    <div className="app free-swipe">
      <header className="topbar">
        <button className="link home-btn" onClick={onHome} aria-label="Home" title="Home"><Icon name="home" /></button>
        <div className="title"><span className="deck-name">Free Swipe</span></div>
        {onList && targetList ? (
          <button className="free-saved-btn" onClick={onList} aria-label={`Back to ${targetList.name}: ${targetList.cards.length} cards`}>List <b>{targetList.cards.length}</b></button>
        ) : (
          <button className="free-saved-btn" onClick={() => setSavedOpen(true)} aria-label={`Saved cards: ${saved.length}`}>
            Saved <b>{saved.length}</b>
          </button>
        )}
      </header>
      <main className="content">
        <div className="swipe-view">
          <form className="free-search" onSubmit={(e) => { e.preventDefault(); if (adv) advGo(); else go(); }}>
            <input className="input" placeholder="Blue mana rocks, or t:artifact otag:ramp" value={text} onChange={(e) => setText(e.target.value)}
              aria-label="What to swipe through" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
            <button className="btn" type="submit" aria-label="Search"><Icon name="search" size={20} /></button>
          </form>
          {(adv || !run) && <p className="muted small free-hint">Plain words or Scryfall syntax both work.</p>}
          <div className="free-colors" role="group" aria-label="Color identity">
            {COLORS.map((c) => (
              <button key={c} className={'free-color' + (colors.includes(c) ? ' on' : '')} aria-pressed={colors.includes(c)} onClick={() => toggleColor(c)} aria-label={COLOR_NAME[c]} title={COLOR_NAME[c]}>
                <ManaSymbol s={c} />
              </button>
            ))}
            <span className="muted small">{colors.length ? 'Fits these colors' : 'Any colors'}</span>
            {!adv && <button className="link free-more-btn" onClick={openAdv} aria-expanded={false}>Advanced</button>}
          </div>
          <div className="free-target">
            <label className="muted small" htmlFor="free-target">Swipe Right To</label>
            <select id="free-target" className="input" value={targetList ? `list:${targetList.id}` : targetDeck ? targetDeck.id : ''} onChange={(e) => pickTarget(e.target.value)}>
              <option value="">Saved</option>
              {lists.length > 0 && <optgroup label="Lists">{lists.map((l) => <option key={l.id} value={`list:${l.id}`}>{l.name}</option>)}</optgroup>}
              {deckList.length > 0 && <optgroup label="Decks">{deckList.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>}
            </select>
            {targetDeck && (
              <select className="input" value={target!.board} onChange={(e) => pickTarget(targetDeck.id, e.target.value as Board)} aria-label="Deck or Maybe pile">
                <option value="main">Deck</option>
                <option value="maybe">Maybe Pile</option>
              </select>
            )}
          </div>
          {toast && <p className="muted small free-toast" role="status">{toast}</p>}
          {adv ? (
            <>
              <AdvancedSearch box={text} form={advForm} setForm={setAdvForm} onSearch={advGo}
                onClear={() => { setText(''); setColors([]); setAdvForm(emptyAdvanced()); }}
                onClose={run ? () => { setText(run.q); setColors(run.colors); setAdv(false); } : undefined} />
            </>
          ) : <>
          {run && (
            <p className="muted small free-read">
              {plain && query ? <>Searching <code>{query}</code>. </> : null}
              {found && !found.error && (found.total ? `${found.total.toLocaleString()} card${found.total === 1 ? '' : 's'}` : 'No cards match.')}
              {run.order && SORT_NAME[run.order] ? ` By ${SORT_NAME[run.order]}${run.dir === 'desc' ? ', high to low' : run.dir === 'asc' ? ', low to high' : ''}.` : ''}
              {found?.warning ? ` ${found.warning}` : ''}
            </p>
          )}
          {run && found?.error && <div className="flag-box free-error">{found.error}</div>}
          {!run ? (
            <div className="free-start">
              <p className="muted">Swipe through any search, no deck needed. Save the cards you like and send them to a deck later.</p>
              <div className="row wrap">{FREE_EXAMPLES.map((x) => <button key={x} className="chip small" onClick={() => go(x)}>{x}</button>)}</div>
            </div>
          ) : (
            <>
              <SwipeStack
                card={cur}
                upcoming={cards.slice(i + 1, i + 4)}
                allowUp={false}
                holdLists={false}
                labels={{ right: addWord, left: 'Skip' }}
                onTap={() => setDetails(true)}
                onUndo={undo}
                onSwipe={(dir) => swipe(dir === 'right' ? 'right' : 'left')}
                overlay={
                  <div className="empty-note">
                    {busy ? 'Searching…' : found?.error ? 'Try another search.' : found && !found.total ? 'Try fewer words, or other colors.' : found && !cards.length ? 'Your rules or saved cards cover every match.' : "That's every card for this search."}
                    {!busy && saved.length > 0 && <button className="btn ghost" onClick={() => setSavedOpen(true)}>See Saved ({saved.length})</button>}
                  </div>
                }
              />
              <div className="swipe-buttons">
                <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" disabled={!cur}>✕</button></Cap>
                <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo last swipe" disabled={!steps.length}>↺</button></Cap>
                <Cap label={addWord}><button className="round yes" {...savePress} aria-label={targetDeck ? `Add to ${targetDeck.name}` : targetList ? `Save to ${targetList.name}` : 'Save'} disabled={!cur}>✓</button></Cap>
              </div>
              <KeyHint maybe={false} right={addWord} />
            </>
          )}
          </>}
        </div>
      </main>
      {details && cur && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={cur} actions={
            <>
              <button className="btn" onClick={() => { setDetails(false); swipeVia('right'); }}>{addWord}</button>
              <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>Skip</button>
              <button className="btn ghost" onClick={() => setDetails(false)}>Back to Swiping</button>
            </>
          } />
        </Sheet>
      )}
      {savedOpen && <SavedSheet onClose={() => setSavedOpen(false)} />}
    </div>
  );
}

/** Saved cards: remove any, or send them all to a deck or its Maybe pile. */
export function SavedSheet({ onClose }: { onClose: () => void }) {
  const saved = useStore((s) => s.settings.freeSaved || []);
  const updateSettings = useStore((s) => s.updateSettings);
  const sendCards = useStore((s) => s.sendCards);
  const [picking, setPicking] = useState(false);
  const [listing, setListing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState<Card>();
  const setSaved = (names: string[]) => updateSettings({ freeSaved: names });
  // Saved cards from an earlier visit: look them up so their mana costs show and a tap opens them.
  const [, loaded] = useState(0);
  useEffect(() => { if (saved.some((n) => !cached(n))) void getCards(saved).then(() => loaded((x) => x + 1)); }, [saved.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (d: Deck, board: Board) => {
    setBusy(true);
    const r = await sendCards(d.id, saved, board);
    setBusy(false);
    setPicking(false);
    const gone = new Set([...r.added, ...r.had]);
    setSaved((useStore.getState().settings.freeSaved || []).filter((n) => !gone.has(n)));
    setNote(sentNote(d.name, board, r.added.length, r.offColor.length, r.had.length));
  };

  return (
    <Sheet onClose={onClose} title={picking ? 'Send to a Deck' : `Saved (${saved.length})`}>
      {note && <div className="free-note" role="status">{note}</div>}
      {picking ? (
        <>
          <DeckTargets busy={busy} onPick={(d, board) => void send(d, board)} />
          <button className="btn ghost" onClick={() => setPicking(false)}>Back</button>
        </>
      ) : saved.length ? (
        <>
          <ul className="list free-saved">
            {saved.map((n) => {
              const c = cached(n);
              return (
                <li key={n} onClick={() => c && setZoom(c)}>
                  <span className="sr-name">{n}</span>
                  {c && <ManaCost cost={c.manaCost} />}
                  <button className="link muted" aria-label={`Remove ${n}`} onClick={(e) => { e.stopPropagation(); setSaved(saved.filter((x) => x !== n)); }}>✕</button>
                </li>
              );
            })}
          </ul>
          <button className="btn" onClick={() => { setNote(''); setPicking(true); }}>Send to a Deck</button>
          <button className="btn ghost" onClick={() => { setNote(''); setListing(true); }}>Move to a List</button>
          <button className="btn ghost" onClick={() => { if (confirm('Clear all saved cards?')) setSaved([]); }}>Clear All</button>
        </>
      ) : (
        <p className="muted">Nothing saved yet. Swipe right on a card to save it.</p>
      )}
      {listing && <ListPicker names={saved} onClose={() => setListing(false)} onMoved={(l) => { setNote(`Moved ${saved.length} to ${l}.`); setSaved([]); setListing(false); }} />}
      {zoom && <Sheet onClose={() => setZoom(undefined)}><CardDetails card={zoom} /></Sheet>}
    </Sheet>
  );
}
