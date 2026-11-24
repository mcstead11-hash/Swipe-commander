import { useEffect, useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { cached, getCard, autocomplete } from '../data/cards';
import type { Card } from '../data/types';
import { nextRound, visionFeatures } from '../engine/direction';
import { featureLabel } from '../engine/score';
import { CardImage } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { longPress } from './hooks';

/**
 * Deck direction: a few rounds of "pick 1 of 3" right after choosing the
 * commander. Picks set the deck's vision; they aren't added unless you choose.
 */
export function DirectionScreen({ onDone }: { onDone: () => void }) {
  const deck = useDeck();
  const { poolCards, pool, loading, updateDeck, addCard } = useStore();
  const [picks, setPicks] = useState<Card[]>([]);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [round, setRound] = useState(0);
  const [options, setOptions] = useState<Card[]>([]);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [peek, setPeek] = useState<Card | null>(null);
  const [addPicks, setAddPicks] = useState<Set<string>>(new Set());
  const [features, setFeatures] = useState<string[] | null>(null);
  const rounds = tuning.direction.rounds;
  const finished = round >= rounds;
  const ready = !loading && poolCards.length > 0;

  useEffect(() => {
    if (!deck || !ready || finished) return;
    const opts = nextRound(poolCards, pool, picks, shown, deck);
    setOptions(opts);
    setShown((s) => new Set([...s, ...opts.map((o) => o.name)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, ready]);

  useEffect(() => {
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q]);

  const commanders = useMemo(() => (deck?.commanders.map((n) => cached(n)).filter(Boolean) as Card[]) || [], [deck]);
  const inferred = useMemo(() => visionFeatures(picks, commanders), [picks, commanders]);
  const chips = features ?? inferred;

  if (!deck) return null;

  const choose = (c: Card | null) => {
    if (c) setPicks((p) => [...p, c]);
    setQ(''); setHits([]);
    setRound((r) => r + 1);
  };
  const back = () => {
    if (round === 0) return;
    setPicks((p) => p.slice(0, -1));
    setFeatures(null);
    setRound((r) => r - 1);
  };
  const finish = async () => {
    updateDeck({ vision: { picks: picks.map((p) => p.name), features: chips } });
    for (const name of addPicks) await addCard(name, 'search');
    onDone();
  };

  if (finished) {
    return (
      <div className="pad direction">
        <div className="subhead"><button className="link" onClick={back}>‹ Back</button><span>Deck vision</span></div>
        <p className="muted small">These steer your suggestions. Tick any you also want in the deck.</p>
        <div className="vision-picks">
          {picks.map((c) => (
            <label key={c.name} className="vision-pick">
              <CardImage card={c} />
              <span className="toggle small">
                <input type="checkbox" checked={addPicks.has(c.name)} onChange={(e) => {
                  const s = new Set(addPicks);
                  if (e.target.checked) s.add(c.name); else s.delete(c.name);
                  setAddPicks(s);
                }} />
                Add to deck
              </span>
            </label>
          ))}
        </div>
        {picks.length === 0 && <div className="muted">You skipped every round, so there's no vision yet. That's fine.</div>}
        {chips.length > 0 && (
          <>
            <h5>Themes (tap × to drop one)</h5>
            <div className="chips">
              {chips.map((f) => (
                <span key={f} className="chip on">{featureLabel(f)} <button onClick={() => setFeatures(chips.filter((x) => x !== f))}>×</button></span>
              ))}
            </div>
          </>
        )}
        <button className="btn wide" onClick={finish}>Start swiping</button>
      </div>
    );
  }

  return (
    <div className="direction-screen">
      <div className="subhead">
        {round > 0 ? <button className="link" onClick={back}>‹ Back</button> : <span />}
        <span>Deck direction · {round + 1} of {rounds}</span>
        <button className="link" onClick={() => { updateDeck({ vision: undefined }); onDone(); }}>Skip all</button>
      </div>
      <p className="muted small center">Which feels most like the deck you want? Scroll to see all {tuning.direction.cardsPerRound}. Tap to pick, hold for details.</p>
      {!ready ? (
        <div className="empty-note">{loading || 'Finding directions…'}</div>
      ) : (
        <div className="direction-row">
          {options.map((c) => (
            <button key={c.name} className="direction-card" {...longPress(() => setPeek(c), () => choose(c))}>
              <CardImage card={c} />
            </button>
          ))}
          {!options.length && <div className="empty-note">No more ideas from the pool. Search your own or skip.</div>}
        </div>
      )}
      <div className="pad tight">
        <input className="input" placeholder="Or pick your own card…" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.length > 0 && (
          <ul className="list">
            {hits.slice(0, 6).map((h) => <li key={h} onClick={async () => { const c = await getCard(h); if (c) choose(c); }}>{h}</li>)}
          </ul>
        )}
        <div className="row center"><button className="link" onClick={() => choose(null)}>Skip this round</button></div>
        {picks.length > 0 && <div className="muted small center">So far: {picks.map((p) => p.name).join(' · ')}</div>}
      </div>
      {peek && <Sheet onClose={() => setPeek(null)}><CardDetails card={peek} actions={<button className="btn" onClick={() => { setPeek(null); choose(peek); }}>Pick this</button>} /></Sheet>}
    </div>
  );
}

/** Small summary on the Overview tab with a way back into the rounds. */
export function VisionSummary({ onEdit }: { onEdit: () => void }) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const v = deck?.vision;
  return (
    <div className="vision-summary">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h5 style={{ margin: 0 }}>Deck vision</h5>
        <button className="link" onClick={onEdit}>{v ? 'Redo' : 'Set direction'}</button>
      </div>
      {v ? (
        <>
          <div className="vision-thumbs">{v.picks.map((n) => { const c = cached(n); return c ? <CardImage key={n} card={c} className="mini" /> : <span key={n} className="small">{n}</span>; })}</div>
          <div className="chips">
            {v.features.map((f) => (
              <span key={f} className="chip on">{featureLabel(f)} <button onClick={() => updateDeck({ vision: { ...v, features: v.features.filter((x) => x !== f) } })}>×</button></span>
            ))}
          </div>
        </>
      ) : <div className="muted small">No direction set. Pick a few cards to steer suggestions.</div>}
    </div>
  );
}
