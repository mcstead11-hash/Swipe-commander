import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { LEVEL, useBack } from './back';
import { syntaxSearch, getCards, isSyntaxQuery } from '../data/cards';
import { shuffledSearch } from '../data/shuffledSearch';
import { plainToScryfall, deckScope, emptyAdvanced, type AdvancedForm, boxAndForm } from '../engine/freeSwipe';
import { ruleHides } from '../engine/rules';
import { AdvancedSearch } from './AdvancedSearch';
import type { Board, Card, Color, Settings } from '../data/types';
import { SwipeStack, KeyHint, swipeVia, useLongPress } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { Cap } from './Cap';
import { ManaSymbol } from './Mana';
import { Guide } from './Guide';
import { Icon } from './Icons';
import { ListsScreen } from './Lists';
import { IdeaTiles } from './IdeaTiles';
import { NewListForm } from './ListPicker';
import { cardCount, listsOf, SAVED_ID, SAVED_NAME, withCards, withoutCards } from '../engine/lists';

/** Plain-word searches to try. Tapping one also saves to a list with its name (Matt 2026-12-25: they look like lists, so they act like it). */
export const FREE_EXAMPLES = ['Blue Mana Rocks', 'Cheap Green Removal', 'Black Sacrifice Outlets', 'Elves', 'Red Token Makers Under $2', 'Instant Card Draw'];
const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G'];
const COLOR_NAME: Record<Color, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
/** Fetch the next page when this many cards are left. */
const REFILL_AT = 8;

type Step = { name: string; dir: 'right' | 'left'; into?: { deckId: string; board: Board }; listId?: string; /** This save made the list. */ made?: boolean; /** ...from New List here: where swipes went before. */ was?: { target: Settings['freeTarget'] } };
type Run = NonNullable<Settings['freeLast']>;
const SORT_NAME: Record<string, string> = { name: 'name', cmc: 'mana value', usd: 'price', released: 'release date', rarity: 'rarity', color: 'color', power: 'power', toughness: 'toughness', artist: 'artist' };

/**
 * Free Swipe: swipe through any search without a deck. Right saves a card, left skips it. Cards go on the Saved
 * list (an ordinary list, engine/lists.ts), another list, or straight into a deck or its Maybe pile.
 * `start`: a search to open on (from a list's Swipe button) instead of the Advanced Search form.
 */
export function FreeSwipeScreen({ onHome, onList, onBuild, start }: { onHome: () => void; onList?: () => void; onBuild: (commander: string, listId: string) => void; start?: string }) {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const [text, setText] = useState(start ?? settings.freeLast?.q ?? '');
  const [colors, setColors] = useState<Color[]>(start ? [] : settings.freeLast?.colors || []);
  // Random order stays on until another sort is picked, so coming back never deals the same cards (Matt 2026-12-26).
  const wasRandom = settings.freeLast?.order === 'random';
  const [run, setRun] = useState<Run | undefined>(start ? { q: start, colors: [], ...(wasRandom ? { order: 'random' } : {}) } : settings.freeLast && onList ? { ...settings.freeLast, list: undefined } : settings.freeLast);
  // Opens on the search box and a few ideas (Matt 2026-12-28), or on the Advanced form if you used that last
  // (Matt 2026-12-16 wanted it up front). A search swaps either for the cards.
  const [adv, setAdv] = useState(!start && !!settings.freeForm);
  const [ideas, setIdeas] = useState(!start && !settings.freeForm);
  const [advForm, setAdvForm] = useState<AdvancedForm>(() => ({ ...emptyAdvanced(), identity: colors.map((c) => c.toLowerCase()), ...(wasRandom ? { order: 'random' as const } : {}) }));
  /** Goes up when a search is run again, so random order reshuffles. */
  const [deal, setDeal] = useState(0);
  const shuffled = useRef<ReturnType<typeof shuffledSearch>>();
  /** The last search run from the form: what was in the box, and the joined search that replaced it. */
  const fromForm = useRef<{ box: string; q: string }>();
  const [cards, setCards] = useState<Card[]>([]);
  const [i, setI] = useState(0);
  const [found, setFound] = useState<{ total: number; more: boolean; page: number; error?: string; warning?: string }>();
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [details, setDetails] = useState(false);
  const [listOpen, setListOpen] = useState<string>(); // looking at a list, with the feed waiting where it was
  const gen = useRef(0);
  const decks = useStore((s) => s.decks);
  const sendCards = useStore((s) => s.sendCards);
  const takeBack = useStore((s) => s.takeBack);
  const [toast, setToast] = useState('');
  useBack(!!listOpen, () => setListOpen(undefined), LEVEL.step);
  const target = settings.freeTarget;
  const packages = useStore((s) => s.packages);
  const savePackage = useStore((s) => s.savePackage);
  const deletePackage = useStore((s) => s.deletePackage);
  const lists = useMemo(() => listsOf(packages), [packages]);
  const savedList = lists.find((l) => l.id === SAVED_ID);
  const listNow = (id: string) => useStore.getState().packages.find((l) => l.id === id);
  /** Named under New List here. It's only made on the first save, so a name with no cards leaves nothing behind (Matt 2026-12-25). */
  const [fresh, setFresh] = useState<string>();
  const [naming, setNaming] = useState(false);
  /** A tapped search saves to its own list for as long as that search is up, also made on the first save. */
  const own: Run['list'] = fresh ? { name: fresh } : adv || ideas ? undefined : run?.list;
  const ownList = own && (lists.find((l) => l.id === own.id) || lists.find((l) => l.name.toLowerCase() === own.name.toLowerCase()));
  const targetDeck = !own && target && !target.listId ? decks.find((d) => d.id === target.deckId) : undefined;
  /** The list right swipes go on: the picked one, else Saved (made on the first save). */
  const targetList = own ? ownList : targetDeck ? undefined : lists.find((l) => l.id === target?.listId) || savedList;
  const cameFor = useRef(onList ? target?.listId : undefined); // the list this screen was opened from
  const deckList = useMemo(() => [...decks].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)), [decks]);
  const addWord = targetDeck ? 'Add' : 'Save';
  /** Pick where right swipes go. A deck also sets the color row to its colors, so only cards that fit show up. */
  const pickTarget = (deckId: string, board: Board = target?.board || 'main') => {
    setFresh(undefined);
    if (run?.list) { const next = { ...run, list: undefined }; setRun(next); updateSettings({ freeLast: next }); }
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
      if (next.length) { setColors(next); setAdvForm((f) => ({ ...f, identity: next.map((x) => x.toLowerCase()) })); if (run && !adv && !ideas) go(text, next, { order: run.order, dir: run.dir }); }
    });
  };

  const query = run ? plainToScryfall(run.q) : '';
  const scope = ['f:commander', 'game:paper', deckScope(run?.colors || [], targetDeck)].filter(Boolean).join(' ');

  const fetchPage = async (page: number) => {
    if (!query) return;
    const g = gen.current;
    setBusy(true);
    const r = shuffled.current ? await shuffled.current() : await syntaxSearch(query, scope, page, { order: run?.order, dir: run?.dir });
    if (g !== gen.current) return;
    setBusy(false);
    setFound({ total: r.total, more: !!r.more, page, error: r.error, warning: r.warning });
    const have = new Set([...(listNow(SAVED_ID)?.cards || []), ...((targetList && listNow(targetList.id)?.cards) || [])]);
    setCards((prev) => {
      const seen = new Set(prev.map((c) => c.name));
      return [...prev, ...r.cards.filter((c) => !ruleHides(c, targetDeck) && !seen.has(c.name) && ((page > 1 && !shuffled.current) || !have.has(c.name)))];
    });
  };

  // A new search starts a fresh feed.
  useEffect(() => {
    gen.current++;
    setCards([]); setI(0); setSteps([]); setFound(undefined);
    shuffled.current = query && run?.order === 'random' ? shuffledSearch(query, scope) : undefined;
    if (query) void fetchPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scope, run?.order, run?.dir, run?.order === 'random' ? deal : 0]);
  // Near the end of a page: load the next one.
  useEffect(() => {
    if (!busy && found?.more && cards.length - i <= REFILL_AT) void fetchPage(found.page + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, cards.length, found?.more, busy]);

  const go = (q = text, c = colors, sort: Pick<Run, 'order' | 'dir' | 'list'> = {}) => {
    const next: Run = { q: q.trim(), colors: c, ...sort };
    setText(next.q);
    setRun(next.q ? next : undefined);
    setIdeas(!next.q && !adv);
    updateSettings({ freeLast: next.q ? next : undefined });
  };
  /** Random order carries over to the next search; other sorts are for one search. */
  const keepRandom = (): { order?: 'random' } => ((adv ? advForm.order : run?.order) === 'random' ? { order: 'random' } : {});
  const toggleColor = (c: Color) => {
    const next = colors.includes(c) ? colors.filter((x) => x !== c) : COLORS.filter((x) => x === c || colors.includes(x));
    setColors(next);
    setAdvForm((f) => ({ ...f, identity: [...next.map((x) => x.toLowerCase()), ...(f.identity.includes('c') && !next.length ? ['c'] : [])] }));
    if (run && !adv && !ideas) go(text, next, { order: run.order, dir: run.dir, list: text.trim() === run.q ? run.list : undefined });
  };

  const cur = cards[i];
  /** The list the top button opens: where swipes go, or Saved while they go into a deck. */
  const shownList = own ? ownList : targetList || savedList;
  /** Puts a card on a list; false if it was already there. */
  const saveTo = (id: string, name: string) => {
    const l = listNow(id);
    if (l?.cards.includes(name)) return false;
    savePackage(l ? { ...l, cards: withCards(l.cards, [name]) } : { id, name: SAVED_NAME, cards: [name], list: true });
    return true;
  };
  const swipe = (dir: 'right' | 'left') => {
    if (!cur) return;
    const name = cur.name;
    setI((x) => x + 1);
    if (dir === 'left') { setSteps((s) => [...s, { name, dir }]); return; }
    if (own && !ownList) {
      savePackage({ name: own.name, cards: [name], list: true });
      const { id } = useStore.getState().packages[0];
      if (fresh) { // from here on it's the list you picked
        setSteps((s) => [...s, { name, dir, listId: id, made: true, was: { target } }]);
        updateSettings({ freeTarget: { deckId: '', board: 'main', listId: id } });
        setFresh(undefined);
        return;
      }
      const next = { ...run!, list: { name: own.name, id } };
      setRun(next); updateSettings({ freeLast: next });
      setSteps((s) => [...s, { name, dir, listId: id, made: true }]);
      return;
    }
    if (!targetDeck || !target) {
      const id = targetList?.id || SAVED_ID;
      const step: Step = saveTo(id, name) ? { name, dir, listId: id } : { name, dir: 'left' }; // already on it: undo has nothing to take off
      setSteps((s) => [...s, step]);
      return;
    }
    // Straight into the picked deck. A card that can't go in (off-color, not Pauper-legal) goes on Saved instead.
    const into = { deckId: target.deckId, board: target.board };
    setSteps((s) => [...s, { name, dir, into }]);
    void sendCards(into.deckId, [name], into.board).then((r) => {
      if (r.added.length) return setToast('');
      let step: Step = { name, dir: 'left' };
      if (r.offColor.length) { if (saveTo(SAVED_ID, name)) step = { name, dir, listId: SAVED_ID }; setToast(`${name} isn't in ${targetDeck.name}'s colors, so it went to ${listNow(SAVED_ID)?.name || SAVED_NAME}.`); }
      else setToast(`${name} is already in ${targetDeck.name}.`);
      setSteps((s) => s.map((x) => (x.name === name && x.into ? step : x)));
    });
  };
  const undo = () => {
    const last = steps[steps.length - 1];
    if (!last) return;
    if (last.dir === 'right' && last.into) takeBack(last.into.deckId, last.name, last.into.board);
    else if (last.listId) {
      const l = listNow(last.listId), left = l && withoutCards(l.cards, [last.name]);
      if (l && left && last.made && !left.length) { // back to before the list was made
        deletePackage(l.id);
        if (last.was) { setFresh(l.name); updateSettings({ freeTarget: last.was.target }); }
      }
      else if (l && left) savePackage({ ...l, cards: left });
    }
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
    setAdvForm((f) => ({ ...(same ? f : { ...emptyAdvanced(), ...keepRandom() }), identity: colors.length ? colors.map((c) => c.toLowerCase()) : same && f.identity.includes('c') ? ['c'] : [] }));
    setAdv(true);
    setIdeas(false);
  };
  /** Runs the search box and the form together, from either Search button. */
  const advGo = () => {
    const r = boxAndForm(text, advForm);
    if (!r.q) return;
    fromForm.current = { box: text.trim(), q: r.q };
    updateSettings({ freeForm: true });
    setAdv(false);
    setDeal((n) => n + 1);
    setColors(r.colors);
    go(r.q, r.colors, { order: r.order, dir: r.dir });
  };

  /** Tap one to swipe it right away, form or not. Right swipes go to its list, unless you're filling a deck. */
  const tryOne = (q: string) => {
    updateSettings({ freeForm: false });
    fromForm.current = undefined;
    setAdv(false);
    setDeal((n) => n + 1);
    setFresh(undefined);
    const filling = target && !target.listId && decks.some((d) => d.id === target.deckId);
    go(q, colors, { ...keepRandom(), ...(filling ? {} : { list: { name: q } }) });
  };
  const startList = (name: string) => {
    setNaming(false);
    const l = lists.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (l) pickTarget(l.id === SAVED_ID ? '' : `list:${l.id}`);
    else if (name.toLowerCase() === SAVED_NAME.toLowerCase()) pickTarget('');
    else setFresh(name); // your last pick stays underneath, for when nothing gets saved
  };
  const hidden = !!settings.freeTryHidden;
  const examples = hidden ? null : naming ? (
    <div className="free-try-row naming">
      <NewListForm autoFocus onCreate={startList} />
      <button className="free-try-x" aria-label="Cancel new list" onClick={() => setNaming(false)}>×</button>
    </div>
  ) : (
    <div className="free-try-row">
    <div className="free-try" role="group" aria-label="Searches to try">
      <button className="chip small free-new" onClick={() => setNaming(true)}>+ New List</button>
      {FREE_EXAMPLES.map((x) => <button key={x} className="chip small" onClick={() => tryOne(x)}>{x}</button>)}
    </div>
      <button className="free-try-x" aria-label="Hide ideas" onClick={() => updateSettings({ freeTryHidden: true })}>×</button>
    </div>
  );

  // On the opening screen the ideas are tiles with cards on them; above the Advanced form there's only room for the row.
  const opening = hidden || naming ? examples : (
    <>
      <div className="free-try-head">
        <h5>Try One</h5>
        <button className="link" onClick={() => setNaming(true)}>+ New List</button>
        <button className="free-try-x" aria-label="Hide ideas" onClick={() => updateSettings({ freeTryHidden: true })}>×</button>
      </div>
      <IdeaTiles label="Searches to try" names={FREE_EXAMPLES} onPick={tryOne} />
    </>
  );

  if (listOpen && listNow(listOpen))
    return <ListsScreen open={listOpen} back="Free Swipe" onOpen={setListOpen} onHome={onHome} onBuild={onBuild}
      onSwipe={(id) => { if (id !== targetList?.id) pickTarget(id === SAVED_ID ? '' : `list:${id}`); setListOpen(undefined); }} />;

  return (
    <div className="app free-swipe">
      <Guide id="free" />
      <header className="topbar">
        <button className="link home-btn" onClick={onHome} aria-label="Home" title="Home"><Icon name="home" /></button>
        <div className="title"><span className="deck-name">Free Swipe</span></div>
        {onList && targetList && targetList.id === cameFor.current ? (
          <button className="free-saved-btn" onClick={onList} aria-label={`Back to ${targetList.name}: ${cardCount(targetList.cards.length)}`}>List <b>{targetList.cards.length}</b></button>
        ) : (
          <button className="free-saved-btn" disabled={!shownList} onClick={() => setListOpen(shownList?.id)} aria-label={`${shownList?.name || own?.name || SAVED_NAME}: ${cardCount(shownList?.cards.length || 0)}`}>
            {own || (shownList && shownList.id !== SAVED_ID) ? 'List' : 'Saved'} <b>{shownList?.cards.length || 0}</b>
          </button>
        )}
      </header>
      <main className="content">
        <div className="swipe-view">
          <form className="free-search" onSubmit={(e) => { e.preventDefault(); if (adv) advGo(); else { updateSettings({ freeForm: false }); setDeal((n) => n + 1); go(text, colors, keepRandom()); } }}>
            <input className="input" placeholder="Blue mana rocks, or t:artifact otag:ramp" value={text} onChange={(e) => setText(e.target.value)}
              aria-label="What to swipe through" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
            <button className="btn" type="submit" aria-label="Search"><Icon name="search" size={20} /></button>
          </form>
          {(adv || ideas || !run) && <p className="muted small free-hint">Plain words or Scryfall syntax both work.{hidden && <> <button className="link" onClick={() => updateSettings({ freeTryHidden: false })}>Show Ideas</button></>}</p>}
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
            <select id="free-target" className="input" value={own && !ownList ? 'new' : targetList && targetList.id !== SAVED_ID ? `list:${targetList.id}` : targetDeck ? targetDeck.id : ''} onChange={(e) => pickTarget(e.target.value)}>
              <option value="">{savedList?.name || SAVED_NAME}</option>
              {own && !ownList && <option value="new">{own.name}</option>}
              {lists.some((l) => l.id !== SAVED_ID) && <optgroup label="Lists">{lists.filter((l) => l.id !== SAVED_ID).map((l) => <option key={l.id} value={`list:${l.id}`}>{l.name}</option>)}</optgroup>}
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
              {examples}
              <AdvancedSearch box={text} form={advForm} setForm={setAdvForm} onSearch={advGo}
                onClear={() => { setText(''); setColors([]); setAdvForm(emptyAdvanced()); }}
                onClose={run ? () => { setText(run.q); setColors(run.colors); setAdv(false); } : () => { updateSettings({ freeForm: false }); setAdv(false); setIdeas(true); }}
                closeLabel={run ? undefined : 'Simple Search'} />
            </>
          ) : <>
          {run && !ideas && (
            <p className="muted small free-read">
              {plain && query ? <>Searching <code>{query}</code>. </> : null}
              {found && !found.error && (found.total ? `${found.total.toLocaleString()} card${found.total === 1 ? '' : 's'}` : 'No cards match.')}
              {run.order && SORT_NAME[run.order] ? ` By ${SORT_NAME[run.order]}${run.dir === 'desc' ? ', high to low' : run.dir === 'asc' ? ', low to high' : ''}.` : ''}
              {run.order === 'random' && found?.total ? ', in random order.' : ''}
              {found?.warning ? ` ${found.warning}` : ''}
            </p>
          )}
          {run && !ideas && found?.error && <div className="flag-box free-error">{found.error}</div>}
          {!run || ideas ? (
            <div className="free-start">
              {hidden && <p className="muted">Swipe through any search, no deck needed. Save the cards you like and send them to a deck later.</p>}
              {opening}
              {run && <button className="btn ghost" onClick={() => { setText(run.q); setColors(run.colors); setIdeas(false); }}>Back to Your Last Search</button>}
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
                    {!busy && !!shownList?.cards.length && <button className="btn ghost" onClick={() => setListOpen(shownList.id)}>See {shownList.name} ({shownList.cards.length})</button>}
                  </div>
                }
              />
              <div className="swipe-buttons">
                <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" disabled={!cur}>✕</button></Cap>
                <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo last swipe" disabled={!steps.length}>↺</button></Cap>
                <Cap label={addWord}><button className="round yes" {...savePress} aria-label={targetDeck ? `Add to ${targetDeck.name}` : targetList || own ? `Save to ${(targetList || own)!.name}` : 'Save'} disabled={!cur}>✓</button></Cap>
              </div>
              <KeyHint maybe={false} right={addWord} />
            </>
          )}
          </>}
        </div>
      </main>
      {details && cur && (
        <Sheet side onClose={() => setDetails(false)}>
          <CardDetails card={cur} actions={
            <>
              <button className="btn" onClick={() => { setDetails(false); swipeVia('right'); }}>{addWord}</button>
              <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>Skip</button>
              <button className="btn ghost" onClick={() => setDetails(false)}>Back to Swiping</button>
            </>
          } />
        </Sheet>
      )}
    </div>
  );
}
