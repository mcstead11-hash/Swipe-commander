import { useEffect, useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { cached, getCard, getCards, autocomplete, norm } from '../data/cards';
import type { Card } from '../data/types';
import { nextRound, visionFeatures, cardThemes, rejectedFeatures, type DirectionRound } from '../engine/direction';
import { goalFeatures, goalPlan, goalAvoid, goalVision, rankChips } from '../engine/goal';
import { readGoalAI, readGoalAIWithin } from '../engine/goalAI';
import { steeringFeatures } from '../engine/roles';
import { featureLabel, chipLabel, chipKey } from '../engine/score';
import { CardImage, GcStamp } from './SwipeStack';
import { Loader } from './Loader';
import { Sheet, CardDetails } from './Sheets';
import { longPress } from './hooks';

/**
 * Deck direction: a few rounds of "pick 1 of 3" right after choosing the
 * commander. Picks set the deck's vision; they aren't added unless you choose.
 */
export function DirectionScreen({ onDone, onHome }: { onDone: () => void; onHome: () => void }) {
  const home = <button className="link home-btn" onClick={onHome} aria-label="Home" title="Home (progress is saved)">⌂ Home</button>;
  const deck = useDeck();
  const { poolCards, pool, loading, updateDeck, addCard, loadGoalCards } = useStore();
  const [goalLoading, setGoalLoading] = useState(false);
  const [picks, setPicks] = useState<Card[]>([]);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<DirectionRound[]>([]);
  const round = log.length;
  const [options, setOptions] = useState<Card[]>([]);
  const [q, setQ] = useState('');
  const [goal, setGoal] = useState(deck?.vision?.goal || '');
  const [goalDone, setGoalDone] = useState(false);
  const [aiTick, setAiTick] = useState(0); // bumps when the model's reading of the goal arrives
  const goalFeats = useMemo(() => goalFeatures(goal, poolCards), [goal, poolCards, aiTick]);
  // Ask the model to read the goal once typing pauses; the phrase list shows meanwhile.
  useEffect(() => {
    if (!goal.trim() || goalDone) return;
    let alive = true;
    const t = setTimeout(() => readGoalAI(goal, deck?.commanders).then((r) => { if (r && alive) setAiTick((n) => n + 1); }), tuning.goal.ai.debounceMs);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal, goalDone]);
  const [hits, setHits] = useState<string[]>([]);
  const [peek, setPeek] = useState<Card | null>(null);
  const [addPicks, setAddPicks] = useState<Set<string>>(new Set());
  const [perfect, setPerfect] = useState<Set<string>>(new Set());
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [starToggle, setStarToggle] = useState<Map<string, boolean>>(new Map());
  const D = tuning.direction;
  const [done, setDone] = useState(false);
  const finished = done || round >= D.rounds;
  const [selected, setSelected] = useState<Set<string>>(new Set()); // this round's picks so far
  const ready = !loading && poolCards.length > 0;

  // Resume a half-finished set of rounds saved on the deck.
  const [restored, setRestored] = useState(!deck?.directionDraft);
  const [optRound, setOptRound] = useState(-1);
  useEffect(() => {
    const d = deck?.directionDraft;
    if (!d) return;
    const roundPicks = (r: (typeof d.log)[number]) => r.picks ?? (r.pick ? [r.pick] : []);
    const names = [...new Set([...d.options, ...d.log.flatMap((r) => [...r.shown, ...roundPicks(r)])])];
    getCards(names).then((db) => {
      const get = (n: string) => cached(n) || db.get(norm(n));
      const all = (ns: string[]) => ns.map(get).filter((c): c is Card => !!c);
      const lg: DirectionRound[] = d.log.map((r) => ({ shown: all(r.shown), picks: all(roundPicks(r)) }));
      setGoal(d.goal); setGoalDone(d.goalDone); setLog(lg);
      setPicks(lg.flatMap((r) => r.picks));
      setOptions(all(d.options)); setOptRound(d.options.length ? d.log.length : -1);
      setShown(new Set(d.shown)); setPerfect(new Set(d.perfect)); setAddPicks(new Set(d.addPicks)); setDone(d.done);
      setRestored(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored || !deck) return;
    updateDeck({ directionDraft: {
      goal, goalDone, log: log.map((r) => ({ shown: r.shown.map((c) => c.name), picks: r.picks.map((c) => c.name) })),
      options: options.map((o) => o.name), shown: [...shown], perfect: [...perfect], addPicks: [...addPicks], done,
    } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, goal, goalDone, log, options, perfect, addPicks, done]);

  useEffect(() => {
    if (!deck || !restored || !ready || finished || !goalDone || optRound === round) return;
    setOptRound(round);
    const opts = nextRound(poolCards, pool, picks, shown, deck, perfect, Math.random, goalFeats, rejectedFeatures(log));
    setOptions(opts);
    setShown((s) => new Set([...s, ...opts.map((o) => o.name)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, ready, goalDone, restored]);

  useEffect(() => {
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q]);

  const commanders = useMemo(() => (deck?.commanders.map((n) => cached(n)).filter(Boolean) as Card[]) || [], [deck]);
  const inferred = useMemo(() => visionFeatures(picks, commanders, perfect), [picks, commanders, perfect]);
  const chips = (() => {
    const seen = new Set<string>();
    return [...goalFeats, ...inferred.features].filter((f) => !dropped.has(f) && !seen.has(chipKey(f)) && !!seen.add(chipKey(f)));
  })();
  const rankedChips = useMemo(() => rankChips(tuning.goal.chips, commanders, poolCards, steeringFeatures), [commanders, poolCards]);
  const [moreChips, setMoreChips] = useState(false);
  const isStar = (f: string) => starToggle.get(f) ?? inferred.starred.includes(f);

  // Hold the round until every option's image has loaded, so the three appear together.
  const optKey = options.map((o) => o.name).join('|');
  const [imgsReady, setImgsReady] = useState('');
  useEffect(() => {
    if (!options.length) return setImgsReady(optKey);
    let left = options.length, alive = true;
    const doneOne = () => { if (--left <= 0 && alive) setImgsReady(optKey); };
    for (const o of options) { const im = new Image(); im.onload = im.onerror = doneOne; im.src = o.images[0] || ''; if (!o.images[0]) doneOne(); }
    const t = setTimeout(() => alive && setImgsReady(optKey), 8000);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optKey]);

  if (!deck) return null;
  if (!restored) return <div className="direction-screen"><Loader full text="Picking up where you left off" /></div>;

  /** Tap toggles a card in this round's selection; ★ selects it as a perfect fit. */
  const toggle = (c: Card, isPerfect = false) => {
    const on = selected.has(c.name);
    const s = new Set(selected);
    if (isPerfect) {
      s.add(c.name);
      setPerfect((p) => { const n = new Set(p); if (n.has(c.name) && on) n.delete(c.name); else n.add(c.name); return n; });
    } else if (on) { s.delete(c.name); setPerfect((p) => { const n = new Set(p); n.delete(c.name); return n; }); } else s.add(c.name);
    setSelected(s);
  };
  const [extra, setExtra] = useState<Card[]>([]); // your own signpost cards added this round
  const addOwn = (c: Card) => { setExtra((x) => (x.some((y) => y.name === c.name) ? x : [...x, c])); setSelected((s) => new Set([...s, c.name])); setQ(''); setHits([]); };
  const next = () => {
    const chosen = [...options, ...extra].filter((c) => selected.has(c.name));
    setPicks((p) => [...p, ...chosen]);
    setLog((l) => [...l, { shown: options, picks: chosen }]);
    setSelected(new Set()); setExtra([]);
  };
  const back = () => {
    if (done) return setDone(false);
    const last = log[log.length - 1];
    if (!last) return;
    const names = new Set(last.picks.map((c) => c.name));
    setPicks((p) => p.slice(0, p.length - last.picks.length));
    setPerfect((s) => new Set([...s].filter((n) => !names.has(n))));
    setSelected(new Set()); setExtra([]);
    setLog((l) => l.slice(0, -1));
  };
  const finish = async () => {
    updateDeck({ directionDraft: undefined, vision: { picks: picks.map((p) => p.name), features: chips, perfect: [...perfect], starred: chips.filter(isStar), ...goalVision(goal, poolCards),
      passed: [...shown].filter((n) => !picks.some((p) => p.name === n)), passedAt: deck?.swipeCount ?? 0 } });
    for (const name of addPicks) await addCard(name, 'search');
    onDone();
  };

  if (!goalDone) {
    const toggleChip = (c: string) => {
      const parts = goal.split(/\s*,\s*/).filter(Boolean);
      const has = parts.some((p) => p.toLowerCase() === c.toLowerCase());
      setGoal((has ? parts.filter((p) => p.toLowerCase() !== c.toLowerCase()) : [...parts, c]).join(', '));
    };
    return (
      <div className="pad direction goal-step">
        <div className="subhead">
          <span className="subhead-left">{home}</span>
          <span>Deck direction</span>
          <button className="link" onClick={() => { updateDeck({ vision: undefined, directionDraft: undefined }); onDone(); }}>Skip All</button>
        </div>
        <h2 className="goal-q">What do you want this deck to do?</h2>
        <textarea className="input" rows={3} placeholder="e.g. Make a huge elf army and swing with everything" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <div className="chips goal-chips">
          {(() => {
            const parts = new Set(goal.split(/\s*,\s*/).map((p) => p.toLowerCase()));
            const on = (c: string) => parts.has(c.toLowerCase());
            const shown = moreChips ? rankedChips : rankedChips.filter((c, i) => i < tuning.goal.chipsShown || on(c));
            return <>
              {shown.map((c) => <button key={c} className={'chip' + (on(c) ? ' on' : '')} onClick={() => toggleChip(c)}>{c}</button>)}
              {rankedChips.length > shown.length && <button className="chip more" onClick={() => setMoreChips(true)}>More…</button>}
            </>;
          })()}
        </div>
        {goalFeats.length > 0 && (() => {
          const plan = goalPlan(goal);
          const no = goalAvoid(goal);
          const not = no.length ? <div className="muted small">Not: {[...new Set(no.map(featureLabel))].slice(0, 4).join(', ')}</div> : null;
          const eng = [...new Set(plan.filter((x) => x.role === 'engine').map((x) => featureLabel(x.features[0])))];
          const fin = [...new Set(plan.filter((x) => x.role === 'finisher').map((x) => featureLabel(x.features[0])))];
          return <>{plan.length > 1 && fin.length
            ? <div className="muted small">Engine: {eng.join(', ') || '—'} · Finish: {fin.join(', ')}</div>
            : <div className="muted small">Looking for: {goalFeats.slice(0, 6).map(featureLabel).join(', ')}</div>}{not}</>;
        })()}
        <button className="btn wide" disabled={goalLoading} onClick={async () => {
          setGoalLoading(true);
          if (goal.trim()) await readGoalAIWithin(goal, deck.commanders, tuning.goal.ai.waitOnNextMs); // a reading still on its way
          const feats = goalFeatures(goal, poolCards);
          if (feats.length) await loadGoalCards(feats).catch(() => {});
          setGoalLoading(false); setAiTick((n) => n + 1);
          setGoalDone(true);
        }}>{goalLoading ? 'Finding cards for your goal…' : goal.trim() ? 'Next: Pick Cards' : 'Skip to Picking Cards'}</button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="pad direction">
        <div className="subhead"><span className="subhead-left">{home}<button className="link" onClick={back}>‹ Back</button></span><span>Deck vision</span></div>
        <p className="muted small">These steer your suggestions. Tap ★ on a card to mark it a perfect fit (much more weight). Tick any you also want in the deck.</p>
        <div className="vision-picks">
          {picks.map((c) => (
            <label key={c.name} className="vision-pick">
              <div className="pick-wrap">
                <CardImage card={c} />
                <button className={'star-btn' + (perfect.has(c.name) ? ' on' : '')} aria-label="Perfect fit" onClick={(e) => {
                  e.preventDefault();
                  const n = new Set(perfect);
                  if (n.has(c.name)) n.delete(c.name); else n.add(c.name);
                  setPerfect(n);
                }}>★</button>
              </div>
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
        {goal.trim() && <div className="goal-line">“{goal.trim()}”</div>}
        {chips.length > 0 && (
          <>
            <h5>Themes (tap to star, × to drop)</h5>
            <div className="chips">
              {chips.map((f) => (
                <span key={f} className={'chip on' + (isStar(f) ? ' star' : '')}>
                  <button onClick={() => setStarToggle(new Map(starToggle).set(f, !isStar(f)))}>{isStar(f) ? '★ ' : ''}{chipLabel(f)}</button>
                  <button onClick={() => setDropped(new Set([...dropped, f]))}>×</button>
                </span>
              ))}
            </div>
          </>
        )}
        <button className="btn wide" onClick={finish}>Start Swiping</button>
      </div>
    );
  }

  if (!restored || !ready || imgsReady !== optKey) {
    return <div className="direction-screen"><Loader full text={round === 0 ? 'Finding cards that could define this deck' : `Round ${round + 1}`} /></div>;
  }

  return (
    <div className="direction-screen">
      <div className="subhead">
        <span className="subhead-left">{home}{round > 0 ? <button className="link" onClick={back}>‹ Back</button> : <button className="link" onClick={() => setGoalDone(false)}>‹ Goal</button>}</span>
        <span>Round {round + 1} of {D.rounds}</span>
        <button className="link" onClick={() => { updateDeck({ vision: undefined, directionDraft: undefined }); onDone(); }}>Skip All</button>
      </div>
      <p className="muted small center">Tap every card that feels like your deck (or none). ★ for a perfect fit, hold for details.</p>
      {(
        <div className="direction-row">
          {options.map((c) => (
            <div key={c.name} className="direction-card">
              <button className={'direction-hit' + (selected.has(c.name) ? ' selected' : '')} aria-pressed={selected.has(c.name)} {...longPress(() => setPeek(c), () => toggle(c))}>
                <CardImage card={c} />
                {c.gameChanger && <GcStamp />}
              </button>
              {(() => { const t = cardThemes(c, poolCards); return t.length > 0 && <div className="card-themes">{t.map(chipLabel).join(' · ')}</div>; })()}
              <button className={'perfect-btn' + (perfect.has(c.name) && selected.has(c.name) ? ' on' : '')} onClick={() => toggle(c, true)}>★ Perfect Fit</button>
            </div>
          ))}
          {!options.length && <div className="empty-note">No more ideas from the pool. Search your own or skip.</div>}
        </div>
      )}
      <div className="pad tight">
        <input className="input" placeholder="Add your own signpost card…" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.length > 0 && (
          <ul className="list">
            {hits.slice(0, 6).map((h) => <li key={h} onClick={async () => { const c = await getCard(h); if (c) addOwn(c); }}>{h}</li>)}
          </ul>
        )}
        <div className="row center">
          <button className={selected.size ? 'btn' : 'link'} onClick={next}>{selected.size ? `Next (${selected.size} picked)` : 'None of These'}</button>
          {(picks.length > 0 || selected.size > 0) && round < D.rounds - 1 && <button className="link" onClick={() => { next(); setDone(true); }}>Done</button>}
        </div>
        {extra.length > 0 && <div className="muted small center">Your own: {extra.map((c) => c.name).join(' · ')}</div>}
        <div className="muted small center">"None of These" steers the next round away from these ideas.</div>
        {picks.length > 0 && <div className="muted small center">So far: {picks.map((p) => (perfect.has(p.name) ? '★ ' : '') + p.name).join(' · ')}</div>}
      </div>
      {peek && <Sheet onClose={() => setPeek(null)}><CardDetails card={peek} actions={<><button className="btn" onClick={() => { setPeek(null); toggle(peek); }}>{selected.has(peek.name) ? 'Unpick' : 'Pick This'}</button><button className="btn ghost" onClick={() => { setPeek(null); toggle(peek, true); }}>★ Perfect Fit</button></>} /></Sheet>}
    </div>
  );
}

/** Small summary on the Overview tab with a way back into the rounds. */
export function VisionSummary({ onEdit }: { onEdit: () => void }) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const v = deck?.vision;
  const starred = new Set(v?.starred || []);
  const perfect = new Set(v?.perfect || []);
  const togglePerfect = (name: string) => {
    if (!v || !deck) return;
    const p = new Set(perfect);
    if (p.has(name)) p.delete(name); else p.add(name);
    const picks = v.picks.map((n) => cached(n)).filter(Boolean) as Card[];
    const commanders = deck.commanders.map((n) => cached(n)).filter(Boolean) as Card[];
    const { starred: auto } = visionFeatures(picks, commanders, p);
    updateDeck({ vision: { ...v, perfect: [...p], starred: v.features.filter((f) => auto.includes(f)) } });
  };
  return (
    <div className="vision-summary">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h5 style={{ margin: 0 }}>Deck vision</h5>
        <button className="link" onClick={onEdit}>{v ? 'Redo' : 'Set Direction'}</button>
      </div>
      {v ? (
        <>
          <div className="vision-thumbs">
            {v.picks.map((n) => {
              const c = cached(n);
              return (
                <button key={n} className="thumb-wrap" onClick={() => togglePerfect(n)} aria-label={`Toggle perfect fit for ${n}`}>
                  {c ? <CardImage card={c} className="mini" /> : <span className="small">{n}</span>}
                  {perfect.has(n) && <span className="mini-star">★</span>}
                </button>
              );
            })}
          </div>
          <div className="muted small">Tap a card or theme to star it as a perfect fit.</div>
          <GoalEditor />
          <div className="chips">
            {v.features.map((f) => (
              <span key={f} className={'chip on' + (starred.has(f) ? ' star' : '')}>
                <button onClick={() => updateDeck({ vision: { ...v, starred: starred.has(f) ? [...starred].filter((x) => x !== f) : [...starred, f] } })}>{starred.has(f) ? '★ ' : ''}{chipLabel(f)}</button>
                <button onClick={() => updateDeck({ vision: { ...v, features: v.features.filter((x) => x !== f), starred: [...starred].filter((x) => x !== f) } })}>×</button>
              </span>
            ))}
          </div>
        </>
      ) : <><div className="muted small">No direction set. Pick a few cards to steer suggestions.</div><GoalEditor /></>}
    </div>
  );
}

function GoalEditor() {
  const deck = useDeck();
  const { updateDeck, poolCards } = useStore();
  const [text, setText] = useState(deck?.vision?.goal || '');
  if (!deck) return null;
  const save = () => {
    const v = deck.vision || { picks: [], features: [] };
    readGoalAIWithin(text, deck.commanders, tuning.goal.ai.timeoutMs).finally(() => updateDeck({ vision: { ...v, ...goalVision(text, poolCards) } }));
  };
  return (
    <label className="field">What this deck should do
      <input className="input" value={text} placeholder="e.g. Steal opponents' stuff" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      {(deck.vision?.goalFeatures?.length || 0) > 0 && <span className="muted small">Looking for: {deck.vision!.goalFeatures!.map(featureLabel).join(', ')}</span>}
    </label>
  );
}
