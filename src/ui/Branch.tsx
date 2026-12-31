import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { cached, getCard } from '../data/cards';
import { useStore } from '../state/store';
import { askLabel, branchChips, emptyAsk, findBranch, leanAfter, traitLabel, withTyped, type Ask } from '../engine/branch';
import { comboBadge, comboPieces } from '../engine/combos';
import { asksHowMany } from '../engine/copies';
import { peerIndexNow } from '../engine/quality';
import { excluded, scoreCard } from '../engine/score';
import { bracketFlags, bracketStatus } from '../engine/stats';
import { priceTag } from '../engine/budget';
import { useBack, LEVEL } from './back';
import { Cap } from './Cap';
import { useStats } from './hooks';
import { HowManyStrip } from './SwipeView';
import { Icon } from './Icons';
import { useNote } from './LearnNote';
import { CardDetails, Sheet } from './Sheets';
import { CardImage, KeyHint, SwipeStack, swipeVia, useLongPress } from './SwipeStack';

/**
 * Branch Off (Matt 2026-12-30): from any card, pick exactly what you want more of, swipe a few cards that do all of it,
 * then go back to where you were. engine/branch.ts finds the cards.
 */
interface Run { id: number; deckId: string; ask: Ask; cards: string[]; /** The tab it was opened from. */ tab: string }
export const useBranch = create<{ /** The card whose sheet is open. */ picking?: string; /** Reopened from a branch: what was asked for. */ start?: Ask; run?: Run }>(() => ({}));

export function BranchButton({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button className="btn with-icon branch-btn" onClick={() => { onOpen(); useBranch.setState({ picking: name, start: undefined }); }}>
      <Icon name="fork" size={18} /> Branch Off
    </button>
  );
}

export function BranchSheet({ tab }: { tab: string }) {
  const name = useBranch((s) => s.picking);
  return name ? <Picker key={name} name={name} tab={tab} /> : null;
}

function Picker({ name, tab }: { name: string; tab: string }) {
  const { deck, stats } = useStats();
  const [card, setCard] = useState<Card | undefined>(() => cached(name));
  useEffect(() => { if (!card) void getCard(name).then(setCard); }, [name]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<string[]>(() => useBranch.getState().start?.keys ?? []);
  const [typed, setTyped] = useState(() => useBranch.getState().start?.rest ?? '');
  const [found, setFound] = useState<{ key: string; cards: Card[]; ok: boolean }>();
  const [again, setAgain] = useState(0);
  const close = () => useBranch.setState({ picking: undefined });
  const chips = useMemo(() => (card ? branchChips(card) : { own: [], partners: [] }), [card]);
  const read = useMemo(() => withTyped([], typed), [typed]);
  const ask: Ask = { from: name, ...withTyped(picked, typed) };
  const empty = emptyAsk(ask);
  const key = JSON.stringify([ask.keys, ask.rest]);
  useEffect(() => {
    if (empty || !deck || !stats) return;
    let live = true;
    const t = setTimeout(() => {
      const s = useStore.getState();
      findBranch(ask, { deck, stats, baseline: s.baseline, settings: s.settings, identity: s.identity, pool: s.pool, poolCards: s.poolCards })
        .then((r) => { if (live) setFound({ key, ...r }); }).catch(() => { if (live) setFound({ key, cards: [], ok: false }); });
    }, 350); // a couple of chips tapped in a row is one search
    return () => { live = false; clearTimeout(t); };
  }, [key, empty, again]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!deck || !stats) return null;
  const now = found?.key === key && !empty ? found : undefined;
  const n = now?.cards.length ?? 0;
  const go = () => {
    if (!now || !n) return;
    useBranch.setState({ picking: undefined, run: { id: Date.now(), deckId: deck.id, ask, cards: now.cards.map((c) => c.name), tab } });
  };
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const row = (title: string, keys: string[]) => keys.length > 0 && (
    <>
      <h5>{title}</h5>
      <div className="chips" role="group" aria-label={title}>
        {keys.map((k) => <button key={k} className={'chip' + (ask.keys.includes(k) ? ' on' : '')} aria-pressed={ask.keys.includes(k)} onClick={() => toggle(k)}>{traitLabel(k)}</button>)}
      </div>
    </>
  );
  const offered = new Set([...chips.own, ...chips.partners]);
  const more = picked.filter((k) => !offered.has(k)); // from an earlier typed ask
  const extra = [...read.keys.filter((k) => !offered.has(k) && !picked.includes(k)).map(traitLabel), ...(read.rest ? [`“${read.rest}”`] : [])];
  return (
    <Sheet onClose={close} title="Branch Off" className="branch-sheet">
      <div className="branch-from">
        {card && <CardImage card={card} className="mini" zoom />}
        <div><b>{name}</b><div className="muted small">Pick what you want. Cards have to do all of it.</div></div>
      </div>
      {row('More That Do This', chips.own)}
      {row('Goes Well With It', chips.partners)}
      <h5>Or Say It</h5>
      <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="equipment that draws cards" aria-label="Say what you want" enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); } }} />
      {extra.length + more.length > 0 && <div className="chips branch-typed">{more.map((k) => <button key={k} className="chip on" aria-pressed onClick={() => toggle(k)}>{traitLabel(k)}</button>)}{extra.map((x) => <span key={x} className="chip on">{x}</span>)}</div>}
      <div className="branch-foot">
        {!empty && <div className="branch-peek" aria-hidden={!n}>
          {(now?.cards ?? []).slice(0, tuning.branch.preview).map((c) => <CardImage key={c.name} card={c} className="mini" zoom />)}
          {!empty && now && !n && <p className="muted small">{now.ok ? 'No cards left that do all of that. Turn one off.' : 'Scryfall didn\'t answer.'}</p>}
        </div>}
        {now && !n && !now.ok ? <button className="btn wide" onClick={() => { setFound(undefined); setAgain((x) => x + 1); }}>Retry</button>
          : <button className="btn wide" disabled={!n} onClick={go}>{empty ? 'Pick at Least One' : !now ? 'Finding Cards…' : `Swipe ${n} ${n === 1 ? 'Card' : 'Cards'}`}</button>}
      </div>
    </Sheet>
  );
}

/** The branch itself: the usual swipe screen, with a bar saying what you're in and the way back. */
export function BranchView({ onLeave, backTo }: { onLeave: () => void; backTo: string }) {
  const run = useBranch((s) => s.run)!;
  const { deck, stats } = useStats();
  const { swipe, undo, baseline, settings, identity, pool, poolCards, combos, updateDeck, keepCards } = useStore();
  const [trail, setTrail] = useState<string[]>([]); // cards decided on, in order
  const [limit, setLimit] = useState<number>(tuning.branch.batch);
  const [details, setDetails] = useState(false);
  const [copies, setCopies] = useState({ name: '', n: 1 });
  const skipPress = useLongPress(() => swipeVia('left'), () => swipeVia('left', true));
  const addPress = useLongPress(() => swipeVia('right'), () => swipeVia('right', true));
  const ctx = useMemo(() => (deck && stats ? { deck, stats, baseline, settings, identity, pool, peers: peerIndexNow(poolCards, pool), momentum: null } : undefined), [deck, stats, baseline, settings, identity, pool, poolCards]);
  // Passed signposts count here (engine/branch.ts), so they're not left out again.
  const open = useMemo(() => {
    if (!deck || !stats) return [];
    const d = { ...deck, vision: deck.vision && { ...deck.vision, passed: undefined } };
    return run.cards.filter((n) => { const c = cached(n); return !!c && !trail.includes(n) && !excluded(c, d, stats, identity); });
  }, [deck, stats, identity, run, trail]);
  const added = trail.filter((n) => deck?.cards.some((c) => c.name === n && c.board === 'main'));
  const leave = () => {
    if (deck && added.length && open.length) {
      updateDeck(leanAfter(deck, run.ask, open));
      void keepCards(open.slice(0, tuning.branch.leanCards));
      if (settings.learnNotes !== false && backTo === 'swipe') {
        const label = askLabel(run.ask);
        useNote.setState({ note: { id: 'branch', text: 'Leaning toward your branch', why: `You added ${added.length} from ${label}, so the feed shows more of that for about ${tuning.branch.leanSwipes} swipes.` }, open: false });
      }
    }
    onLeave();
  };
  useBack(true, leave, LEVEL.step);
  if (!deck || !stats || !ctx) return null;
  const done = trail.length >= limit || !open.length;
  const name = done ? undefined : open[0];
  const card = name ? cached(name) : undefined;
  const total = Math.min(limit, trail.length + open.length);
  const scored = card && details ? scoreCard(card, pool.get(card.name), ctx) : undefined;
  const flags = card ? bracketFlags(card, deck, stats, bracketStatus(deck, stats, combos.included), combos.almost) : [];
  const many = card && asksHowMany(card) ? card : undefined;
  const count = many && copies.name === many.name ? copies.n : 1;
  // Undo steps back through the branch, never past its start.
  const last = deck.history[deck.history.length - 1];
  const canUndo = trail.length > 0 && last?.kind === 'swipe' && last.name === trail[trail.length - 1];
  const back = () => { if (canUndo) { undo(); setTrail((t) => t.slice(0, -1)); } };
  const home = backTo === 'swipe' ? 'Main Feed' : 'Your Deck';
  const label = askLabel(run.ask);
  return (
    <div className="swipe-view branch-view">
      <div className="branch-bar">
        <Icon name="fork" size={18} />
        <div className="branch-what">
          <span className="muted small">{run.ask.from.split(',')[0]}{!done && ` · ${trail.length + 1} of ${total}`}</span>
          <b>{label}</b>
        </div>
        <button className="btn ghost" onClick={leave}>← {home}</button>
      </div>
      <SwipeStack
        card={card}
        upcoming={open.slice(1, 1 + Math.min(3, limit - trail.length - 1)).map((n) => cached(n)!)}
        flags={flags}
        combo={card ? comboBadge(card.name, comboPieces(combos.almost, deck).get(card.name)) : ''}
        price={card && priceTag(card, deck, stats)}
        onTap={() => setDetails(true)}
        upStrong
        onUndo={back}
        onSwipe={(dir, strong) => {
          if (!card) return;
          swipe(card.name, dir, strong, dir === 'right' && many ? count : undefined, true);
          setTrail((t) => [...t, card.name]);
        }}
        overlay={
          <div className="branch-done">
            <h3>{open.length ? `You Added ${added.length} of ${trail.length}` : trail.length ? 'That\'s All of Them' : 'Nothing Left Here'}</h3>
            {added.length > 0 && <div className="branch-peek">{added.slice(-tuning.branch.batch).map((n) => <CardImage key={n} card={cached(n)!} className="mini" zoom />)}</div>}
            {added.length > 0 && open.length > 0 && <p className="muted small">Your main feed will lean this way for a while.</p>}
            {open.length > 0 && <button className="btn wide" onClick={() => setLimit(trail.length + tuning.branch.batch)}>{Math.min(tuning.branch.batch, open.length)} More</button>}
            <button className={'btn wide' + (open.length ? ' ghost' : '')} onClick={leave}>Back to {home}</button>
            <button className="btn ghost wide" onClick={() => useBranch.setState({ picking: run.ask.from, start: run.ask })}>Change What You Want</button>
            {canUndo && <button className="link" onClick={back}>Undo Last</button>}
          </div>
        }
      />
      {many && <HowManyStrip card={many} qty={count} onSet={(n) => setCopies({ name: many.name, n })} />}
      <div className="swipe-buttons">
        <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" title="Skip this card (swipe left). Hold: never show it again" disabled={!card}>✕</button></Cap>
        <Cap label="Undo"><button className="round small" onClick={back} aria-label="Undo last swipe" title="Undo last swipe" disabled={!canUndo}>↺</button></Cap>
        <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" title="Put it in the maybe pile" disabled={!card}>?</button></Cap>
        <Cap label="Add"><button className="round yes" {...addPress} aria-label="Add" title="Add to deck (swipe right). Hold or swipe up: definitely yes" disabled={!card}>✓</button></Cap>
      </div>
      <KeyHint up="Love It" />
      {details && card && (
        <Sheet side onClose={() => setDetails(false)}>
          <CardDetails card={card} scored={scored} flags={flags} actions={
            <>
              <div className="details-swipe">
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>✕ Skip</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right'); }}>✓ Add</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right', true); }}>★ Love It</button>
              </div>
              <BranchButton name={card.name} onOpen={() => setDetails(false)} />
              <button className="btn ghost back-to-swipe" onClick={() => setDetails(false)}>Back to Swiping</button>
            </>
          } />
        </Sheet>
      )}
    </div>
  );
}
