import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { cached, getCard } from '../data/cards';
import { useStore } from '../state/store';
import { askLabel, branchChips, branchGuesses, emptyAsk, findBranch, leanAfter, poolBranch, toggled, traitLabel, withTyped, type Ask } from '../engine/branch';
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
import { Loader } from './Loader';
import { CardDetails, Sheet } from './Sheets';
import { CardImage, KeyHint, SwipeStack, swipeVia, useLongPress } from './SwipeStack';

/**
 * Branch Off (Matt 2026-12-31: "too many steps to get to the swiping"): one tap on a card and you're swiping cards that
 * do what it does, on the app's best guess. The chips on top narrow it. After a few adds it asks once: keep going, or back?
 * engine/branch.ts makes the guess and finds the cards.
 */
interface Run {
  id: number;
  deckId: string;
  from: string; // the card it started at
  tab: string; // the tab to go back to
}
export const useBranch = create<{ /** The open tab outside a branch (App.tsx). */ tab: string; run?: Run }>(() => ({ tab: 'swipe' }));

/** Start swiping from a card. From inside a branch, going back still leads to where the first one began. */
export function startBranch(name: string) {
  const { run, tab } = useBranch.getState();
  const deckId = useStore.getState().currentDeckId;
  if (deckId) useBranch.setState({ run: { id: Date.now(), deckId, from: name, tab: run?.tab ?? tab } });
}

export function BranchButton({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button className="btn with-icon branch-btn" onClick={() => { onOpen(); startBranch(name); }}>
      <Icon name="fork" size={18} /> Branch Off
    </button>
  );
}

/** On the swipe bar, beside Maybe. */
export function ForkButton({ card }: { card?: Card }) {
  return (
    <div className="cap">
      <button className="round small fork-btn" onClick={() => card && startBranch(card.name)} disabled={!card} aria-label="Branch Off" title="Branch Off: swipe more cards like this one"><Icon name="fork" size={20} /></button>
    </div>
  );
}

const short = (name: string) => name.split(',')[0].split(' // ')[0];

export function BranchView({ onLeave }: { onLeave: () => void }) {
  const run = useBranch((s) => s.run)!;
  const { deck, stats } = useStats();
  const { swipe, undo, baseline, settings, identity, pool, poolCards, combos, updateDeck, keepCards } = useStore();
  const [from, setFrom] = useState<Card | undefined>(() => cached(run.from));
  useEffect(() => { if (!from) void getCard(run.from).then(setFrom); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [ask, setAsk] = useState<Ask>();
  const [found, setFound] = useState<{ cards: string[]; ok: boolean; /** Scryfall is still looking for the rest. */ more?: boolean }>();
  const [chips, setChips] = useState<string[]>([]); // their order never moves once shown
  const [saying, setSaying] = useState(false);
  const [trail, setTrail] = useState<string[]>([]);
  const [before, setBefore] = useState(0); // cards decided on when a sheet last closed
  const [asked, setAsked] = useState(false); // it asks once, then runs to its end
  const [asking, setAsking] = useState(false);
  const [details, setDetails] = useState(false);
  const [copies, setCopies] = useState({ name: '', n: 1 });
  const skipPress = useLongPress(() => swipeVia('left'), () => swipeVia('left', true));
  const addPress = useLongPress(() => swipeVia('right'), () => swipeVia('right', true));

  // Tries each way of asking until one has enough cards; the fullest wins if none does. Newest search only.
  const turn = useRef(0);
  const look = async (asks: Ask[], enough = 1) => {
    const mine = ++turn.current;
    setFound(undefined);
    setAsk(asks[0]);
    let best: { ask: Ask; cards: Card[]; ok: boolean } | undefined;
    for (const a of asks) {
      const s = useStore.getState();
      const d = s.decks.find((x) => x.id === run.deckId);
      if (!d || !stats) return;
      const c = { deck: d, stats, baseline: s.baseline, settings: s.settings, identity: s.identity, pool: s.pool, poolCards: s.poolCards };
      const now = poolBranch(a, c).map((x) => x.name);
      const instant = now.length >= tuning.branch.instantFrom;
      if (instant) { setAsk(a); setFound({ cards: now, ok: true, more: true }); }
      const r = await findBranch(a, c)
        .catch(() => ({ cards: [] as Card[], ok: false }));
      if (turn.current !== mine) return;
      if (!best || r.cards.length > best.cards.length) best = { ask: a, ...r };
      if (instant) {
        // Already being swiped: the card on screen and the one behind it stay put, the rest is re-ranked around them.
        const top = showing.current;
        const all = [...top, ...r.cards.map((x) => x.name).filter((n) => !top.includes(n)), ...now.filter((n) => !top.includes(n) && !r.cards.some((x) => x.name === n))];
        setFound({ cards: all, ok: true });
        return;
      }
      if (!r.ok || best.cards.length >= enough) break;
    }
    if (!best) return;
    setAsk(best.ask);
    setFound({ cards: best.cards.map((c) => c.name), ok: best.ok });
  };
  useEffect(() => {
    if (!from) return;
    const { own, partners } = branchChips(from);
    const guesses = branchGuesses(from).map((keys) => ({ from: from.name, keys, rest: '' }));
    setChips([...new Set([...guesses[0].keys, ...own, ...partners])]);
    void look(guesses, tuning.branch.enough);
    return () => { turn.current++; };
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tapping a chip narrows. If nothing does all of it, it switches to just that one instead of a dead end.
  const tap = (k: string) => {
    if (!ask) return;
    const next = toggled(ask, k);
    if (emptyAsk(next)) return; // the last one stays on
    void look(next.keys.includes(k) && next.keys.length + (next.rest ? 1 : 0) > 1 ? [next, { ...next, keys: [k], rest: '' }] : [next]);
  };
  const say = (text: string) => {
    setSaying(false);
    const read = withTyped([], text);
    if (emptyAsk(read)) return;
    setChips((c) => [...new Set([...read.keys, ...c])]);
    void look([{ from: run.from, ...read }]);
  };

  const ctx = useMemo(() => (deck && stats ? { deck, stats, baseline, settings, identity, pool, peers: peerIndexNow(poolCards, pool), momentum: null } : undefined), [deck, stats, baseline, settings, identity, pool, poolCards]);
  // Passed signposts count here (engine/branch.ts), so they're not left out again.
  const open = useMemo(() => {
    if (!deck || !stats || !found) return [];
    const d = { ...deck, vision: deck.vision && { ...deck.vision, passed: undefined } };
    return found.cards.filter((n) => { const c = cached(n); return !!c && !trail.includes(n) && !excluded(c, d, stats, identity); });
  }, [deck, stats, identity, found, trail]);
  const showing = useRef<string[]>([]);
  showing.current = open.slice(0, 2);
  const inDeck = (n: string) => !!deck?.cards.some((c) => c.name === n && c.board === 'main');
  const added = trail.filter(inDeck);
  const more = Math.max(0, added.length - tuning.branch.adds); // since it asked
  const ended = added.length >= tuning.branch.adds + tuning.branch.moreAdds;
  const enough = ended || (!asked && added.length >= tuning.branch.adds);
  const out = !!found?.cards.length && !found.more && !open.length && trail.length > before;
  const leave = () => {
    if (deck && ask && trail.some(inDeck) && open.length) {
      updateDeck(leanAfter(deck, ask, open));
      void keepCards(open.slice(0, tuning.branch.leanCards));
    }
    onLeave();
  };
  useBack(true, leave, LEVEL.step);
  // It asks once, after the first few adds; then nothing interrupts until its end, which says so instead of just leaving
  // (Matt 2026-12-31). The last card flies off first, and Undo in that moment still counts.
  const done = enough || out;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setAsking(true), tuning.branch.askMs);
    return () => clearTimeout(t);
  }, [done]);
  const keepOn = (switchTo?: string) => {
    setAsking(false);
    setBefore(trail.length);
    if (added.length >= tuning.branch.adds) setAsked(true);
    if (switchTo) void look([{ from: run.from, keys: [switchTo], rest: '' }]);
  };
  if (!deck || !stats || !ctx) return null;
  const others = chips.filter((k) => !ask?.keys.includes(k)).slice(0, tuning.branch.switchTo);
  const card = !open.length ? undefined : cached(open[0]);
  const scored = card && details ? scoreCard(card, pool.get(card.name), ctx) : undefined;
  const flags = card ? bracketFlags(card, deck, stats, bracketStatus(deck, stats, combos.included), combos.almost) : [];
  const many = card && asksHowMany(card) ? card : undefined;
  const count = many && copies.name === many.name ? copies.n : 1;
  // Undo steps back through the branch, never past its start.
  const last = deck.history[deck.history.length - 1];
  const canUndo = trail.length > 0 && last?.kind === 'swipe' && last.name === trail[trail.length - 1];
  const back = () => { if (canUndo) { undo(); setTrail((t) => t.slice(0, -1)); setBefore((b) => Math.min(b, trail.length - 1)); } };
  return (
    <div className="swipe-view branch-view">
      <div className="branch-bar">
        <div className="branch-top">
          <Icon name="fork" size={16} />
          <span className="branch-from">From {short(run.from)}</span>
          {asked ? <span className="branch-more" aria-label={`Added ${more} of ${tuning.branch.moreAdds} more`}>{more}/{tuning.branch.moreAdds}</span> : (
            <span className="branch-dots" role="img" aria-label={`Added ${added.length} of ${tuning.branch.adds}`}>
              {Array.from({ length: tuning.branch.adds }, (_, i) => <i key={i} className={i < added.length ? 'full' : ''} />)}
            </span>
          )}
          <button className="link" onClick={() => setSaying((x) => !x)} aria-label="Say what you want" title="Say what you want" aria-expanded={saying}><Icon name="search" size={18} /></button>
          <button className="link" onClick={leave} aria-label="Leave the branch" title="Go back">✕</button>
        </div>
        {saying ? (
          <form onSubmit={(e) => { e.preventDefault(); say(String(new FormData(e.currentTarget).get('say') ?? '')); }}>
            <input className="input" name="say" autoFocus placeholder="equipment that draws cards" aria-label="Say what you want" enterKeyHint="search" autoComplete="off" />
          </form>
        ) : (
          <div className="branch-chips" role="group" aria-label="What to look for">
            {ask?.rest && <button className="chip on" aria-pressed onClick={() => { if (ask.keys.length) void look([{ ...ask, rest: '' }]); }}>“{ask.rest}”</button>}
            {chips.map((k) => <button key={k} className={'chip' + (ask?.keys.includes(k) ? ' on' : '')} aria-pressed={!!ask?.keys.includes(k)} onClick={() => tap(k)}>{traitLabel(k)}</button>)}
          </div>
        )}
      </div>
      <SwipeStack
        card={card}
        upcoming={open.slice(1, 4).map((n) => cached(n)!)}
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
        overlay={!found || found.more ? <Loader what="branch" onRetry={() => { if (ask) void look([ask]); }} /> : (
          <div className="empty-note">
            {found.ok ? `No cards left for ${ask ? askLabel(ask) : 'this'}. Pick something else above.` : 'Scryfall didn\'t answer.'}
            {!found.ok && <button className="btn ghost" onClick={() => { if (ask) void look([ask]); }}>Retry</button>}
          </div>
        )}
      />
      {many && <HowManyStrip card={many} qty={count} onSet={(n) => setCopies({ name: many.name, n })} />}
      <div className="swipe-buttons">
        <Cap label="Skip"><button className="round" {...skipPress} aria-label="Skip" title="Skip this card (swipe left). Hold: never show it again" disabled={!card}>✕</button></Cap>
        <Cap label="Undo"><button className="round small" onClick={back} aria-label="Undo last swipe" title="Undo last swipe" disabled={!canUndo}>↺</button></Cap>
        <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" title="Put it in the maybe pile" disabled={!card}>?</button></Cap>
        <ForkButton card={card} />
        <Cap label="Add"><button className="round yes" {...addPress} aria-label="Add" title="Add to deck (swipe right). Hold or swipe up: definitely yes" disabled={!card}>✓</button></Cap>
      </div>
      <KeyHint up="Love It" />
      {asking && (
        <Sheet onClose={ended ? leave : () => keepOn()} title={ended ? `Branch Done, ${added.length} Added` : out ? 'That\'s All of Them' : `${added.length} Added`} className="branch-ask">
          {added.length > 0 && <div className="branch-added">{added.map((n) => <CardImage key={n} card={cached(n)!} className="mini" zoom />)}</div>}
          {!out && !ended && <button className="btn wide" onClick={() => keepOn()}>Keep Swiping</button>}
          <button className={'btn wide' + (out || ended ? '' : ' ghost')} onClick={leave}>Back to {run.tab === 'swipe' ? 'Main Feed' : 'Your Deck'}</button>
          {!ended && others.length > 0 && (
            <>
              <h5>Or Switch To</h5>
              <div className="chips">{others.map((k) => <button key={k} className="chip" onClick={() => keepOn(k)}>{traitLabel(k)}</button>)}</div>
            </>
          )}
        </Sheet>
      )}
      {details && card && !asking && (
        <Sheet side onClose={() => setDetails(false)}>
          <CardDetails card={card} scored={scored} flags={flags} actions={
            <>
              <div className="details-swipe">
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('left'); }}>✕ Skip</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right'); }}>✓ Add</button>
                <button className="btn ghost" onClick={() => { setDetails(false); swipeVia('right', true); }}>★ Love It</button>
              </div>
              <button className="btn ghost back-to-swipe" onClick={() => setDetails(false)}>Back to Swiping</button>
            </>
          } />
        </Sheet>
      )}
    </div>
  );
}
