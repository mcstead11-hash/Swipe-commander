import { Cap } from './Cap';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { cached, fold } from '../data/cards';
import type { Card, Deck, DeadWhy, PlayedGame } from '../data/types';
import { addGame, editGame, gameLeans, markable, setWhy, wantsOf } from '../engine/games';
import { isGame, localDay } from '../engine/gameLog';
import { ResultPicker } from './GameLog';
import { askedCards, replaceLine, replacements } from '../engine/replace';
import { cutOrder } from '../engine/cut';
import { tuning } from '../config/tuning';
import { chipLabel } from '../engine/score';
import { CutPicker } from './UpgradeView';
import { peerIndex } from '../engine/quality';
import { longPress, useStats } from './hooks';
import { CardDetails, Sheet } from './Sheets';
import { groupOf } from '../engine/deckPage';
import { SwipeStack, swipeVia, KeyHint } from './SwipeStack';
import { CardArt } from './CardArt';
import { Icon } from './Icons';
import { Loader } from './Loader';

type Mark = 'dead' | 'good';
type Marks = Record<string, Mark>;
/** Taps and words you haven't saved yet, per deck, so closing the sheet by accident doesn't lose them. */
interface Draft { marks: Marks; note: string; won?: boolean; day?: string }
const drafts = new Map<string, Draft>();

const WHYS: [DeadWhy, string][] = [['slow', 'Too Slow'], ['help', 'Needed Help'], ['weak', 'Too Weak']];
/** One group per card type, in the Deck tab's order, A to Z inside each (Matt 2026-12-27). */
export function byType(cards: Card[]): [string, Card[]][] {
  const groups = new Map<string, { order: number; cards: Card[] }>();
  for (const c of cards) {
    const { key, order } = groupOf(c, 'type');
    if (!groups.has(key)) groups.set(key, { order, cards: [] });
    groups.get(key)!.cards.push(c);
  }
  return [...groups].sort((a, b) => a[1].order - b[1].order).map(([k, g]) => [k, g.cards.sort((a, b) => a.name.localeCompare(b.name))]);
}

/**
 * "How did it play?" (Matt 2026-12-25): tap the cards that felt dead or carried, swipe in replacements for the dead
 * ones, then see what changed. Nothing leaves the deck without a swipe. Saving happens before the swaps, so closing
 * partway keeps the game. You can also leave a note (Matt 2026-12-27): it's only saved, and shows on the Deck tab
 * and Stats. `find` opens Find Cards for a saved note, which only ever happens from there.
 */
export function GamesSheet({ find, onClose }: { find?: number; onClose: () => void }) {
  const { deck } = useStats();
  const { updateDeck, swapCard, undoSwap } = useStore();
  const [draft, setDraft] = useState<Draft>(() => (deck && drafts.get(deck.id)) || { marks: {}, note: '' });
  const [step, setStep] = useState<'pick' | 'swap' | 'find' | 'done'>(find ? 'find' : 'pick');
  const [gameId, setGameId] = useState(find ?? 0);
  const [queue, setQueue] = useState<string[]>([]); // dead cards still to look at, the first on screen
  const [of, setOf] = useState(0);
  const [swaps, setSwaps] = useState<{ out: string; in: string }[]>([]);
  if (!deck) return null;
  const game = deck.games?.find((g) => g.at === gameId);
  const change = (p: Partial<Draft>) => { const d = { ...draft, ...p }; setDraft(d); drafts.set(deck.id, d); };

  const save = (swapNow: boolean) => {
    const { marks, won } = draft, note = draft.note.trim();
    const inDeck = new Set(markable(deck).map((c) => c.name)); // a card that left since it was tapped doesn't count
    const names = (m: Mark) => Object.keys(marks).filter((n) => marks[n] === m && inDeck.has(n));
    const dead = names('dead'), good = names('good');
    const at = Date.now();
    const played = won !== undefined || dead.length || good.length || draft.day; // a note by itself isn't a game
    updateDeck({ games: addGame(deck.games, { at, dead: dead.map((name) => ({ name })), good, ...(won !== undefined ? { won } : {}), ...(played ? { day: draft.day || localDay(at) } : {}), ...(note ? { note } : {}) }) });
    drafts.delete(deck.id);
    if (!dead.length && !good.length && !note) return onClose(); // just the result: two taps and you're out
    setGameId(at); setQueue(dead); setOf(dead.length);
    setStep(swapNow && dead.length ? 'swap' : 'done');
  };
  const edit = (fn: (g: PlayedGame) => PlayedGame) => updateDeck({ games: editGame(deck.games, gameId, fn) });
  const next = () => { const rest = queue.slice(1); setQueue(rest); if (!rest.length) setStep('done'); };

  return (
    <Sheet onClose={onClose}>
      <div className={'gp gp-' + step}>
        {step === 'pick' && <PickCards deck={deck} draft={draft} onChange={change} onSave={save} />}
        {step === 'swap' && queue[0] && game && (
          <SwapOne key={queue[0]} name={queue[0]} at={of - queue.length + 1} of={of} why={game.dead.find((d) => d.name === queue[0])?.why}
            onWhy={(w) => edit((g) => setWhy(g, queue[0], w))}
            onKeep={next}
            onSwap={(into) => { swapCard(queue[0], into); setSwaps([...swaps, { out: queue[0], in: into }]); next(); }} />
        )}
        {step === 'find' && game && (
          <FindAsked game={game} onDone={() => setStep('done')} onSwap={(out, into) => { swapCard(out, into); setSwaps([...swaps, { out, in: into }]); }} />
        )}
        {step === 'done' && game && (
          <Recap game={game} swaps={swaps} 
            onUndo={(s) => { undoSwap(s.out, s.in); setSwaps(swaps.filter((x) => x !== s)); }}
            onSwap={(name) => { setQueue([name]); setOf(1); setStep('swap'); }}
            onOff={(key) => edit((g) => ({ ...g, off: [...(g.off || []), key] }))}
            onClose={onClose} />
        )}
      </div>
    </Sheet>
  );
}

function PickCards({ deck, draft, onChange, onSave }: { deck: Deck; draft: Draft; onChange: (p: Partial<Draft>) => void; onSave: (swapNow: boolean) => void }) {
  const { marks, note, won, day } = draft;
  const [brush, setBrush] = useState<Mark>('dead');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<string>();
  const groups = useMemo(() => byType(markable(deck)), [deck]);
  const inDeck = new Set(groups.flatMap(([, cards]) => cards.map((c) => c.name)));
  const count = (m: Mark) => Object.keys(marks).filter((n) => marks[n] === m && inDeck.has(n)).length;
  const dead = count('dead'), good = count('good');
  const tap = (n: string) => { const { [n]: was, ...rest } = marks; onChange({ marks: was === brush ? rest : { ...rest, [n]: brush } }); };
  const q = fold(filter);
  const shownGroups = groups.map(([k, cards]) => [k, q ? cards.filter((c) => fold(c.name).includes(q)) : cards] as const).filter(([, c]) => c.length);
  const openCard = open ? cached(open) : undefined;
  return (
    <>
      <h3 className="gp-title">How Did It Play?</h3>
      <ResultPicker won={won} day={day} onWon={(w) => onChange({ won: w })} onDay={(d) => onChange({ day: d })} />
      <div className="gp-note">
        <input className="input" value={note} maxLength={tuning.games.noteLength} onChange={(e) => onChange({ note: e.target.value })} enterKeyHint="done"
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} placeholder="Add a note, like “needs haste enablers”" aria-label="Add a note" />
      </div>
      <p className="gp-sub">Did any cards stand out? Tap them, or hold one to read it.</p>
      <div className="gp-bar">
        <div className="gp-brush" role="radiogroup" aria-label="Mark cards as">
          <button role="radio" aria-checked={brush === 'dead'} className={'dead' + (brush === 'dead' ? ' on' : '')} onClick={() => setBrush('dead')}>✕ Felt Dead <b>{dead}</b></button>
          <button role="radio" aria-checked={brush === 'good'} className={'good' + (brush === 'good' ? ' on' : '')} onClick={() => setBrush('good')}>★ Carried <b>{good}</b></button>
        </div>
        <label className="deck-filter">
          <Icon name="search" size={16} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a card" aria-label="Find a card" />
          {filter && <button className="link" aria-label="Clear" onClick={() => setFilter('')}><Icon name="close" size={14} /></button>}
        </label>
      </div>
      <div className="gp-cards">
        {shownGroups.map(([k, cards]) => (
          <section key={k}>
            <h5>{k} <span className="muted">{cards.length}</span></h5>
            <ul className="gp-grid">
              {cards.map((c) => {
                const m = marks[c.name];
                return (
                  <li key={c.name}>
                    <button className={'gp-tile' + (m ? ' ' + m : '')} aria-pressed={!!m} aria-label={c.name + (m === 'dead' ? ', felt dead' : m ? ', carried' : '')}
                      {...longPress(() => setOpen(c.name), () => tap(c.name))}
                      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(c.name); } }}>
                      <CardArt name={c.name}>{m && <span className="gp-mark" aria-hidden>{m === 'dead' ? '✕' : '★'}</span>}</CardArt>
                      <span className="gp-name">{c.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!shownGroups.length && <p className="muted small">No cards match.</p>}
      </div>
      <div className="gp-foot">
        <button className="btn" disabled={!dead && !good && !note.trim() && won === undefined} onClick={() => onSave(false)}>Save</button>
        {dead > 0 && <button className="btn" onClick={() => onSave(true)}>See Swaps for {dead}</button>}
      </div>
      {openCard && <Sheet onClose={() => setOpen(undefined)}><CardDetails card={openCard} /></Sheet>}
    </>
  );
}

function SwapOne({ name, at, of, why, onWhy, onKeep, onSwap }: { name: string; at: number; of: number; why?: DeadWhy; onWhy: (w?: DeadWhy) => void; onKeep: () => void; onSwap: (into: string) => void }) {
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, baseline, settings, identity, loading, loadProgress } = useStore();
  const [i, setI] = useState(0);
  const [detail, setDetail] = useState(false);
  const original = cached(name);
  const peers = useMemo(() => peerIndex(poolCards, pool), [poolCards, pool]);
  const stack = useMemo(
    () => (deck && stats && original && !loading ? replacements(original, { deck, stats, baseline, settings, identity, pool, poolCards, landCards, peers }, why) : []),
    [name, why, !!loading], // eslint-disable-line react-hooks/exhaustive-deps -- the order holds still while you swipe
  );
  if (!original) return null;
  const cur = stack[i], up = stack[i + 1];
  const pick = (w: DeadWhy) => { setI(0); onWhy(w === why ? undefined : w); };
  return (
    <>
      <div className="gp-out">
        <CardArt name={name} />
        <span><b>{name}</b><span className="muted small">Felt dead{of > 1 ? ` · ${at} of ${of}` : ''}</span></span>
      </div>
      {!original.isLand && (
        <>
          <div className="muted small">What was wrong?</div>
          <div className="gp-why" role="group" aria-label="What was wrong">
            {WHYS.map(([k, label]) => <button key={k} className={'chip' + (why === k ? ' on' : '')} aria-pressed={why === k} onClick={() => pick(k)}>{label}</button>)}
          </div>
        </>
      )}
      <div className="gp-line small" aria-live="polite">{cur && <><b>{cur.card.name}</b>{replaceLine(original, cur.card) && ` · ${replaceLine(original, cur.card)}`}</>}</div>
      <div className="swap-stage" onTouchStart={(e) => e.stopPropagation()}>
        <SwipeStack
          key={why ?? 'any'}
          card={cur?.card}
          upcoming={up ? [up.card] : []}
          allowUp={false}
          holdLists={false}
          labels={{ right: 'Swap In', left: 'Next' }}
          onTap={() => setDetail(true)}
          onUndo={() => setI(Math.max(0, i - 1))}
          onSwipe={(dir) => (dir === 'right' && cur ? onSwap(cur.card.name) : setI(i + 1))}
          overlay={loading ? <Loader progress={loadProgress} what="replacements" onRetry={() => void useStore.getState().openDeck()} />
            : <div className="empty-note">{stack.length ? 'No more replacements.' : why ? 'Nothing fits that. Try another reason.' : 'No replacements found.'}{stack.length > 0 && <button className="btn ghost" onClick={() => setI(0)}>Go Through Again</button>}</div>}
        />
      </div>
      {cur && (
        <div className="swipe-buttons">
          <Cap label="Next"><button className="round" onClick={() => swipeVia('left')} aria-label="Next">✕</button></Cap>
          <Cap label="Swap In"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Swap In">✓</button></Cap>
        </div>
      )}
      {cur && <KeyHint left="Next" right="Swap In" maybe={false} undo={false} />}
      <button className="link gp-keep" onClick={onKeep}>Keep {name}</button>
      {detail && cur && <Sheet onClose={() => setDetail(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
    </>
  );
}

/** Cards for what the note asked for. Swapping one in asks what it replaces; nothing leaves without that tap. */
function FindAsked({ game, onDone, onSwap }: { game: PlayedGame; onDone: () => void; onSwap: (out: string, into: string) => void }) {
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, baseline, settings, identity, loading, loadProgress, loadGoalCards } = useStore();
  const [i, setI] = useState(0);
  const [ready, setReady] = useState(false);
  const [tries, setTries] = useState(0);
  const [detail, setDetail] = useState(false);
  const [into, setInto] = useState<Card>();
  const wants = useMemo(() => wantsOf(game), []); // eslint-disable-line react-hooks/exhaustive-deps -- fixed while you look
  useEffect(() => {
    if (loading) return;
    let live = true;
    void loadGoalCards(wants).catch(() => undefined).then(() => { if (live) setReady(true); }); // no answer: what's loaded already still counts
    return () => { live = false; };
  }, [!!loading, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const stack = useMemo(
    () => (deck && stats && ready ? askedCards(wants, { deck, stats, baseline, settings, identity, pool, poolCards, landCards, peers: peerIndex(poolCards, pool) }) : []),
    [ready], // eslint-disable-line react-hooks/exhaustive-deps -- the order holds still while you swipe
  );
  if (!deck || !stats) return null;
  const cur = stack[i], up = stack[i + 1];
  const suggested = () => {
    const inDeck = new Set(markable(deck).map((c) => c.name));
    return [...new Set([...game.dead.map((d) => d.name).filter((n) => inDeck.has(n)), ...cutOrder(deck, stats, baseline, pool, undefined, identity).map((p) => p.card).filter((c) => !c.isLand && inDeck.has(c.name)).map((c) => c.name)])].slice(0, 6);
  };
  return (
    <>
      <h3 className="gp-title">{wants.length ? [...new Set(wants.map(chipLabel))].join(', ') : 'Find Cards'}</h3>
      <div className="gp-line small">{cur && <b>{cur.card.name}</b>}</div>
      <div className="swap-stage" onTouchStart={(e) => e.stopPropagation()}>
        <SwipeStack
          card={cur?.card}
          upcoming={up ? [up.card] : []}
          allowUp={false}
          holdLists={false}
          labels={{ right: 'Swap In', left: 'Next' }}
          onTap={() => setDetail(true)}
          onUndo={() => setI(Math.max(0, i - 1))}
          onSwipe={(dir) => { if (dir === 'right' && cur) setInto(cur.card); setI(i + 1); }}
          overlay={!ready ? <Loader progress={loading ? loadProgress : undefined} what="cards" onRetry={() => setTries(tries + 1)} />
            : <div className="empty-note">{stack.length ? 'That\'s all of them.' : 'No cards found for that.'}{stack.length > 0 && <button className="btn ghost" onClick={() => setI(0)}>Go Through Again</button>}</div>}
        />
      </div>
      {cur && (
        <div className="swipe-buttons">
          <Cap label="Next"><button className="round" onClick={() => swipeVia('left')} aria-label="Next">✕</button></Cap>
          <Cap label="Swap In"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Swap In">✓</button></Cap>
        </div>
      )}
      {cur && <KeyHint left="Next" right="Swap In" maybe={false} undo={false} />}
      <button className="link gp-keep" onClick={onDone}>Done</button>
      {detail && cur && <Sheet onClose={() => setDetail(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
      {into && <CutPicker addCard={into} singles suggested={suggested()} onPick={(out) => { onSwap(out, into.name); setInto(undefined); }} onClose={() => { setInto(undefined); setI(Math.max(0, i - 1)); }} />}
    </>
  );
}

function Recap({ game, swaps, onUndo, onSwap, onOff, onClose }: { game: PlayedGame; swaps: { out: string; in: string }[]; onUndo: (s: { out: string; in: string }) => void; onSwap: (name: string) => void; onOff: (key: string) => void; onClose: () => void }) {
  const leans = gameLeans(game).filter((l) => !game.off?.includes(l.key));
  const kept = game.dead.filter((d) => !swaps.some((s) => s.out === d.name));
  return (
    <>
      <h3 className="gp-title">{swaps.length ? `${swaps.length} Card${swaps.length === 1 ? '' : 's'} Swapped` : isGame(game) ? 'Game Saved' : 'Note Saved'}</h3>
      {game.note && <p className="gp-said">“{game.note}”</p>}
      {(swaps.length > 0 || kept.length > 0) && (
        <ul className="gp-list">
          {swaps.map((s) => (
            <li key={s.in}><CardArt name={s.in} /><span className="gp-who"><b>{s.in}</b><span className="muted small">for {s.out}</span></span>
              <button className="link" aria-label={`Undo ${s.in} for ${s.out}`} onClick={() => onUndo(s)}>Undo</button></li>
          ))}
          {kept.map((d) => (
            <li key={d.name}><CardArt name={d.name} /><span className="gp-who"><b>{d.name}</b><span className="muted small">Kept for now</span></span>
              <button className="link" aria-label={`Swap ${d.name}`} onClick={() => onSwap(d.name)}>Swap</button></li>
          ))}
        </ul>
      )}
      {leans.length > 0 && (
        <div className="gp-lean">
          <b>Your suggestions will lean</b>
          <ul>
            {leans.map((l) => (
              <li key={l.key}><i className={l.up ? 'up' : 'down'} aria-label={l.up ? 'More' : 'Fewer'}>{l.up ? '↑' : '↓'}</i><span>{l.label}{l.key.startsWith('theme:') && <span className="muted">, like {l.from}</span>}</span>
                <button aria-label={`Don't lean on ${l.label}`} onClick={() => onOff(l.key)}>✕</button></li>
            ))}
          </ul>
        </div>
      )}
      <button className="btn wide" onClick={onClose}>Done</button>
    </>
  );
}
