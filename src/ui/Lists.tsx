import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import type { Card } from '../data/types';
import { cached, getCards } from '../data/cards';
import { ideasLeft, ideaSearch, type ListIdea } from '../config/listIdeas';
import { cardCount, leads, listsOf, withCards, withoutCards } from '../engine/lists';
import { CardPicker } from './Setup';
import { CardDetails, Sheet } from './Sheets';
import { DeckTargets, sentNote } from './SendToDeck';
import { LIST_NAME_MAX, ListPicker, NewListForm } from './ListPicker';
import { OnceTip, tipDone } from './OnceTip';
import { Pic } from './picture';
import { Icon } from './Icons';

/** Enough loose cards that using them as a package makes sense. */
const PACKAGE_TIP_AT = 5;
const artOf = (n: string) => cached(n)?.images[0]?.replace('/normal/', '/art_crop/');

/** Look up cards a list names, and redraw once they're in. */
function useCards(names: string[]) {
  const [, loaded] = useState(0);
  const key = names.join('|');
  useEffect(() => {
    if (!names.some((n) => !cached(n))) return;
    let live = true;
    void getCards(names).then(() => { if (live) loaded((x) => x + 1); }).catch(() => undefined);
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Lists: loose piles of cards or commanders, no deck rules. A commander on one starts a deck in a tap,
 * other cards can be sent to any deck.
 */
export function ListsScreen({ open, onOpen, onHome, onBuild, onSwipe, back }: {
  back?: string; /** What a list's back button goes to, when that isn't Lists. */
  open?: string; onOpen: (id?: string) => void; onHome: () => void;
  onBuild: (commander: string, listId: string) => void;
  /** Free Swipe saving to this list, starting on `q` (none: on the search form). */
  onSwipe: (listId: string, q?: string) => void;
}) {
  const packages = useStore((s) => s.packages);
  const savePackage = useStore((s) => s.savePackage);
  const lists = useMemo(() => listsOf(packages), [packages]);
  const cur = lists.find((l) => l.id === open);
  useCards(cur ? cur.cards : lists.flatMap((l) => l.cards.slice(0, 3)));
  useEffect(() => { window.scrollTo(0, 0); }, [cur?.id]);
  const create = (name: string) => { savePackage({ name, cards: [], list: true }); const { id } = useStore.getState().packages[0]; onOpen(id); return id; };
  const start = (idea: ListIdea) => onSwipe(create(idea.name), idea.q); // straight to filling it; Back lands on the list

  if (cur) return <OneList key={cur.id} id={cur.id} back={back} onBack={() => onOpen(undefined)} onBuild={onBuild} onSwipe={onSwipe} />;
  const ideas = ideasLeft(lists.map((l) => l.name));
  return (
    <div className="pad lists">
      <div className="subhead"><button className="link home-btn" onClick={onHome} aria-label="Home"><Icon name="home" size={18} /> Home</button><span>Lists</span></div>
      {!lists.length && <p className="muted">Keep commanders and cards you like here, then use them in a deck.</p>}
      {lists.length > 0 && (
        <ul className="hm-rows">
          {lists.map((l) => (
            <li key={l.id} onClick={() => onOpen(l.id)}>
              <div className="hm-thumb" aria-hidden>{l.cards.slice(0, 3).map(artOf).filter(Boolean).map((a) => <span key={a} style={{ backgroundImage: `url(${a})` }} />)}</div>
              <button className="hm-row-body list-open"><b>{l.name}</b><span className="muted small">{cardCount(l.cards.length)}</span></button>
              <Icon name="chevron" size={16} />
            </li>
          ))}
        </ul>
      )}
      <NewListForm onCreate={create} />
      {ideas.length > 0 && <div className="row wrap" role="group" aria-label="List ideas">{ideas.map((x) => <button key={x.name} className="chip small" onClick={() => start(x)}>+ {x.name}</button>)}</div>}
    </div>
  );
}

type Show = 'all' | 'commanders' | 'cards';

function OneList({ id, back = 'Lists', onBack, onBuild, onSwipe }: { id: string; back?: string; onBack: () => void; onBuild: (commander: string, listId: string) => void; onSwipe: (listId: string, q?: string) => void }) {
  const list = useStore((s) => s.packages.find((p) => p.id === id))!;
  const { savePackage, deletePackage, sendCards } = useStore();
  const [name, setName] = useState(list.name);
  const [show, setShow] = useState<Show>('all');
  const [card, setCard] = useState<Card>();
  const [sending, setSending] = useState<string[]>();
  const [packing, setPacking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const set = (cards: string[]) => savePackage({ ...list, cards });
  const rename = () => { const n = name.trim(); if (!n) setName(list.name); else if (n !== list.name) savePackage({ ...list, name: n }); };

  const isCmdr = (n: string) => { const c = cached(n); return !!c && leads(c); };
  const cmdrs = list.cards.filter(isCmdr);
  const mixed = cmdrs.length > 0 && cmdrs.length < list.cards.length;
  const shown = !mixed || show === 'all' ? list.cards : show === 'commanders' ? cmdrs : list.cards.filter((n) => !isCmdr(n));
  const idea = ideaSearch(list.name); // a list made from an idea keeps swiping what it's for
  const forCommanders = idea ? idea === 'is:commander' : list.cards.length ? cmdrs.length > list.cards.length / 2 : /commander/i.test(list.name);

  return (
    <div className="pad lists">
      <div className="subhead"><button className="link" onClick={onBack}>‹ {back}</button></div>
      <input className="input list-name" value={name} maxLength={LIST_NAME_MAX} aria-label="List name" onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      {note && <div className="free-note" role="status">{note}</div>}
      <CardPicker label="Add a Card" onPick={(c) => { if (c) { setNote(''); set(withCards(list.cards, [c.name])); } }} />
      <button className="btn ghost wide" onClick={() => onSwipe(id, idea ?? (forCommanders ? 'is:commander' : undefined))}>{forCommanders ? 'Swipe for Commanders' : 'Swipe for Cards'}</button>
      {list.cards.filter((n) => cached(n) && !isCmdr(n)).length >= PACKAGE_TIP_AT && (
        <OnceTip id="list-package" action="Save to a Package" onAction={() => { setNote(''); setPacking(true); }}>Want these in more than one deck? As a package they go into any deck in one tap.</OnceTip>
      )}
      {mixed && (
        <div className="hm-chips list-show" role="tablist">
          {([['all', 'All', list.cards.length], ['commanders', 'Commanders', cmdrs.length], ['cards', 'Other Cards', list.cards.length - cmdrs.length]] as const).map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={show === k} className={'hm-chip' + (show === k ? ' on' : '')} onClick={() => setShow(k)}>{label} {n}</button>
          ))}
        </div>
      )}
      {list.cards.length > 0 ? (
        <div className="pick-grid popular">
          {shown.map((n) => {
            const c = cached(n);
            return (
              <button key={n} className="pick-card" title={n} onClick={() => c && setCard(c)}>
                {c ? <Pic src={c.images[0]} alt={n} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{n}</span>} /> : <span className="pick-fallback">{n}</span>}
              </button>
            );
          })}
        </div>
      ) : <p className="muted">Nothing here yet.</p>}
      <div className="row wrap list-foot">
        {list.cards.length > 0 && <button className="btn ghost" onClick={() => { setNote(''); setSending(shown); }}>Send {shown.length === 1 ? '1 Card' : `${shown.length} Cards`} to a Deck</button>}
        {list.cards.length > 0 && <button className="btn ghost" onClick={() => { setNote(''); setPacking(true); }}>Save to a Package</button>}
        <button className="btn danger" onClick={() => { if (!list.cards.length || confirm(`Delete ${list.name}?`)) { onBack(); deletePackage(id); } }}>Delete List</button>
      </div>
      {card && !sending && (
        <Sheet onClose={() => setCard(undefined)}>
          <CardDetails card={card} actions={
            <>
              {leads(card) && <button className="btn" onClick={() => onBuild(card.name, id)}>Build a Deck</button>}
              <button className={leads(card) ? 'btn ghost' : 'btn'} onClick={() => { setNote(''); setSending([card.name]); }}>Send to a Deck</button>
              <button className="btn ghost" onClick={() => { set(withoutCards(list.cards, [card.name])); setCard(undefined); }}>Remove</button>
            </>
          } />
        </Sheet>
      )}
      {packing && (
        <ListPicker into="package" title="Save to a Package" suggest={list.name} hint="A package drops into any deck in one tap. Only cards that fit the deck go in, and your list stays as it is." names={shown} onClose={() => setPacking(false)} onMoved={(p) => {
          setPacking(false); tipDone('list-package'); setNote(`${cardCount(shown.length)} saved to ${p}. To use it, open a deck and tap Add > Add a Package or List.`); window.scrollTo(0, 0);
        }} />
      )}
      {sending && (
        <Sheet onClose={() => setSending(undefined)} title="Send to a Deck">
          <DeckTargets busy={busy} onPick={async (d, board) => {
            setBusy(true);
            try {
              const r = await sendCards(d.id, sending, board);
              setNote(sentNote(d.name, board, r.added.length, r.offColor.length, r.had.length));
            } catch { setNote("Couldn't look up those cards. Try again."); }
            setBusy(false); setSending(undefined); setCard(undefined); window.scrollTo(0, 0);
          }} />
        </Sheet>
      )}
    </div>
  );
}
