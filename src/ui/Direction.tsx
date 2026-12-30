import { LEVEL, useBack } from './back';
import { symbol } from '../engine/budget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { cached, getCard, getCards, autocomplete, norm } from '../data/cards';
import type { Card } from '../data/types';
import { challengeSkipsGoal, isFirstDeck, nextRound, visionFeatures, cardThemes, rejectedFeatures, themeOptions, defaultThemesOn, startVision, visionThemeGroups, setThemeOn, visionAdds, pickMode, chipPickCounts, type PickMode, type DirectionRound, type ThemeOption } from '../engine/direction';
import { logStep } from '../engine/events';
import { ruleHides } from '../engine/rules';
import { loadAllOtags, loadLearnedOtags } from '../engine/goalGuess';
import { GoalGuesses, GoalRead } from './GoalHints';
import { goalFeatures, goalVision, rankChips, challengeChip, chipInGoal, toggleGoalChip } from '../engine/goal';
import { steeringFeatures, rolesOf } from '../engine/roles';
import { featureLabels, chipLabel, chipKey } from '../engine/score';
import { deckThemes } from '../engine/analytics';
import { gradeCard, peerIndex } from '../engine/quality';
import { headline, starCards } from '../engine/reveal';
import { CardImage, GcStamp } from './SwipeStack';
import { Loader } from './Loader';
import { Sheet, CardDetails } from './Sheets';
import { Icon } from './Icons';
import { longPress } from './hooks';
import { CONCEPT_RULES, conceptWords } from '../engine/concept';
import type { DeckConcept } from '../data/types';
import { wantsTribe, tribeOptions, tribeInGoal, toggleTribe } from '../engine/tribes';

const NONE: string[] = [];

/**
 * Deck direction: a few rounds of "pick 1 of 3" right after choosing the
 * commander. Picks set the deck's vision; they aren't added unless you choose.
 */
export function DirectionScreen({ onDone, onHome }: { onDone: () => void; onHome: () => void }) {
  const home = <button className="link home-btn" onClick={onHome} aria-label="Home" title="Home (progress is saved)"><Icon name="home" size={18} /> Home</button>;
  const deck = useDeck();
  const { poolCards, pool, loading, loadProgress, signpostsReady, signpostProgress, updateDeck, addCard, loadGoalCards, loadConceptCards } = useStore();
  const [concept, setConcept] = useState<DeckConcept>(deck?.concept || { text: '', rules: [] });
  const [goalLoading, setGoalLoading] = useState(false);
  const [picks, setPicks] = useState<Card[]>([]);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<DirectionRound[]>([]);
  const round = log.length;
  const [options, setOptions] = useState<Card[]>([]);
  const [q, setQ] = useState('');
  const [goal, setGoal] = useState(deck?.vision?.goal || '');
  // A Challenge already picked the theme, so it starts at the cards; ‹ Goal still opens the goal box.
  const [fromWheel] = useState(() => !!deck && challengeSkipsGoal(deck));
  const [goalDone, setGoalDone] = useState(fromWheel);
  const [wheelCards, setWheelCards] = useState<'wait' | 'busy' | 'in'>(fromWheel ? 'wait' : 'in'); // its theme's cards, for round 1
  const cmdNames = deck?.commanders || [];
  const [goalOff, setGoalOff] = useState<Set<string>>(new Set(deck?.directionDraft?.goalOff));
  const [learned, setLearned] = useState(0); // Scryfall tags the goal box learned (Did you mean?) finished loading
  useEffect(() => { for (const load of [loadLearnedOtags, loadAllOtags]) void load().then((more) => { if (more) setLearned((n) => n + 1); }, () => undefined); }, []);
  const goalSeen = useMemo(() => goalVision(goal, poolCards, cmdNames), [goal, poolCards, cmdNames.join('|'), learned]);
  const goalFeats = useMemo(() => goalSeen.goalFeatures.filter((f) => !goalOff.has(chipKey(f))), [goalSeen, goalOff]);
  const [hits, setHits] = useState<string[]>([]);
  const [peek, setPeek] = useState<Card | null>(null);
  const [addPicks, setAddPicks] = useState<Set<string>>(new Set());
  const [addOff, setAddOff] = useState<Set<string>>(new Set());
  const [deckOnly, setDeckOnly] = useState<Set<string>>(new Set()); // Just Add: in the deck, themes don't count
  const [perfect, setPerfect] = useState<Set<string>>(new Set());
  const [themeToggle, setThemeToggle] = useState<Map<string, boolean>>(new Map());
  const D = tuning.direction;
  const [done, setDone] = useState(false);
  const finished = done || round >= D.rounds;
  const [selected, setSelected] = useState<Set<string>>(new Set()); // this round's picks so far
  // On a first deck one round with a pick is enough; the summary offers the others.
  const [first] = useState(() => !!deck && isFirstDeck(deck, useStore.getState().decks));
  const [moreRounds, setMoreRounds] = useState(false);
  // Round 1 starts once the commander's EDHREC cards are in; the rest of the pool keeps loading behind it
  // and later rounds (worked out after your picks) see whatever has arrived by then.
  const ready = (signpostsReady || !loading) && poolCards.length > 0 && wheelCards === 'in';
  // The goal step's Next button normally fetches the goal's cards. Without it, fetch them once the deck's colors are known.
  const colorsKnown = signpostProgress >= 0.15;
  useEffect(() => {
    if (wheelCards !== 'wait' || !colorsKnown) return;
    setWheelCards('busy');
    const late = new Promise<void>((done) => setTimeout(done, tuning.network.stuckAfterMs));
    void Promise.race([loadGoalCards(goalFeats).catch(() => undefined), late]).then(() => setWheelCards('in'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelCards, colorsKnown]);

  // Resume a half-finished set of rounds saved on the deck.
  const [restored, setRestored] = useState(!deck?.directionDraft);
  const [optRound, setOptRound] = useState(-1);
  useEffect(() => {
    const d = deck?.directionDraft, forDeck = deck;
    if (!d) return;
    const roundPicks = (r: (typeof d.log)[number]) => r.picks ?? (r.pick ? [r.pick] : []);
    const names = [...new Set([...d.options, ...d.log.flatMap((r) => [...r.shown, ...roundPicks(r)])])];
    getCards(names).then((db) => {
      const get = (n: string) => cached(n) || db.get(norm(n));
      const all = (ns: string[]) => ns.map(get).filter((c): c is Card => !!c);
      const lg: DirectionRound[] = d.log.map((r) => ({ shown: all(r.shown), picks: all(roundPicks(r)) }));
      setGoal(d.goal); setGoalDone(d.goalDone); setLog(lg);
      setPicks(lg.flatMap((r) => r.picks));
      // A rule you added since then can rule out a card of the open round: deal that round again.
      const open = all(d.options), stale = open.some((c) => ruleHides(c, forDeck));
      setOptions(stale ? [] : open); setOptRound(open.length && !stale ? d.log.length : -1);
      setShown(new Set(d.shown)); setPerfect(new Set(d.perfect)); setAddPicks(new Set(d.addPicks)); setAddOff(new Set(d.addOff ?? [])); setDeckOnly(new Set(d.deckOnly ?? [])); setDone(d.done);
      setRestored(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored || !deck) return;
    updateDeck({ directionDraft: {
      goal, goalOff: goalOff.size ? [...goalOff] : undefined, goalDone, log: log.map((r) => ({ shown: r.shown.map((c) => c.name), picks: r.picks.map((c) => c.name) })),
      options: options.map((o) => o.name), shown: [...shown], perfect: [...perfect], addPicks: [...addPicks], addOff: [...addOff], deckOnly: [...deckOnly], done,
    } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, goal, goalOff, goalDone, log, options, perfect, addPicks, addOff, deckOnly, done]);

  // The next round, worked out ahead from this round's current picks so its pictures load while you choose.
  // Used only when nothing it depends on changed by the time you tap Next.
  const ahead = useRef<{ key: string; opts: Card[] } | null>(null);
  const roundKey = (r: number, ps: Card[], perf: Set<string>) =>
    [r, poolCards.length, shown.size, goalFeats.join(','), ps.map((p) => p.name).join(','), [...perf].sort().join(',')].join('|');

  useEffect(() => {
    if (!deck || !restored || !ready || finished || !goalDone || optRound === round) return;
    setOptRound(round);
    const pre = ahead.current;
    ahead.current = null;
    const opts = pre && pre.key === roundKey(round, picks, perfect) ? pre.opts
      : nextRound(poolCards, pool, picks, shown, deck, perfect, Math.random, goalFeats, rejectedFeatures(log));
    setOptions(opts);
    setShown((s) => new Set([...s, ...opts.map((o) => o.name)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, ready, goalDone, restored]);

  useEffect(() => {
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q]);

  const commanders = useMemo(() => (deck?.commanders.map((n) => cached(n)).filter(Boolean) as Card[]) || [], [deck]);
  const adds = visionAdds(picks.map((p) => p.name), perfect, addPicks, addOff);
  // Just Add picks go in the deck but never shape the vision: their themes, stars and tribes are left out.
  const steerPicks = useMemo(() => picks.filter((p) => !deckOnly.has(p.name)), [picks, deckOnly]);
  const themeOpts = useMemo(() => themeOptions(goalFeats, steerPicks, commanders, perfect), [goalFeats, steerPicks, commanders, perfect]);
  const chipCounts = useMemo(() => chipPickCounts(themeOpts, steerPicks), [themeOpts, steerPicks]);
  const setMode = (name: string, m: PickMode) => {
    const s = new Set(addPicks), o = new Set(addOff), d = new Set(deckOnly), p = new Set(perfect);
    if (m === 'add') { d.add(name); p.delete(name); s.delete(name); o.delete(name); }
    else { d.delete(name); if (m === 'both') { s.add(name); o.delete(name); } else { s.delete(name); o.add(name); } }
    setAddPicks(s); setAddOff(o); setDeckOnly(d); setPerfect(p);
  };
  const themesOn = useMemo(() => defaultThemesOn(themeOpts), [themeOpts]);
  const isOn = (o: ThemeOption) => themeToggle.get(o.key) ?? themesOn.has(o.key);
  // A Challenge deck's theme leads the chips (its own chip when no archetype matches), so it shows as picked.
  const challengeTheme = deck?.challenge && deck.theme ? deck.theme : '';
  const pinnedChip = challengeTheme ? challengeChip(challengeTheme) : '';
  // The ideas are ranked from the commander's cards, which land a few seconds after this screen opens. Placeholders hold
  // their spot until then, and the order never changes after it's shown (Matt 2026-12-28).
  const [ideasLate, setIdeasLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setIdeasLate(true), D.ideasWaitMs); return () => clearTimeout(t); }, [D.ideasWaitMs]);
  const ideasReady = signpostsReady || ideasLate;
  const ideaOrder = useRef<string[]>();
  const rankedChips = useMemo(() => {
    if (ideaOrder.current || !ideasReady) return ideaOrder.current ?? NONE;
    const ranked = rankChips(tuning.goal.chips, commanders, poolCards, steeringFeatures);
    return (ideaOrder.current = pinnedChip ? [pinnedChip, ...ranked.filter((c) => c !== pinnedChip)] : ranked);
  }, [ideasReady, commanders, poolCards, pinnedChip]);
  const chipAliases = (c: string) => (c === pinnedChip ? [challengeTheme] : []);
  const [goalProgress, setGoalProgress] = useState(0);
  const [moreChips, setMoreChips] = useState(false);
  const isStar = (o: ThemeOption) => isOn(o) && o.starred;

  // Hold the round until every option's image has loaded, so the three appear together.
  const optKey = options.map((o) => o.name).join('|');
  const [imgsReady, setImgsReady] = useState('');
  const [imgsLoaded, setImgsLoaded] = useState(0);
  useEffect(() => {
    setImgsLoaded(0);
    if (!options.length) return setImgsReady(optKey);
    let left = options.length, alive = true;
    const doneOne = () => { if (!alive) return; setImgsLoaded((n) => n + 1); if (--left <= 0) setImgsReady(optKey); };
    for (const o of options) { const im = new Image(); im.onload = im.onerror = doneOne; im.src = o.images[0] || ''; if (!o.images[0]) doneOne(); }
    const t = setTimeout(() => alive && setImgsReady(optKey), tuning.direction.imageWaitMs);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optKey]);

  // Back walks the rounds the way ‹ Back and ‹ Goal do.
  useBack(goalDone && restored ? round + 1 : 0, () => (round ? back() : setGoalDone(false)), LEVEL.step);

  // How far through setup people get (insights.setup_steps).
  const step = !restored ? undefined : !goalDone ? 'goal' : finished ? 'vision' : optKey && imgsReady === optKey ? `round${round + 1}` : undefined;
  useEffect(() => { if (step && deck && !deck.swipeCount) logStep(step, deck); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const [extra, setExtra] = useState<Card[]>([]); // your own signpost cards added this round
  useEffect(() => {
    if (!deck || !ready || finished || !goalDone || round + 1 >= tuning.direction.rounds || !options.length || imgsReady !== optKey) return;
    const t = setTimeout(() => {
      const chosen = [...options, ...extra].filter((c) => selected.has(c.name));
      const nextPicks = [...picks, ...chosen];
      const opts = nextRound(poolCards, pool, nextPicks, shown, deck, perfect, Math.random, goalFeats, rejectedFeatures([...log, { shown: options, picks: chosen }]));
      ahead.current = { key: roundKey(round + 1, nextPicks, perfect), opts };
      for (const o of opts) if (o.images[0]) { const im = new Image(); im.decoding = 'async'; im.src = o.images[0]; }
    }, tuning.direction.prefetchDelayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, extra, perfect, imgsReady, optKey, round, ready, goalDone]);

  if (!deck) return null;
  if (!restored) return <div className="direction-screen"><Loader full what="direction restore" text="Picking up where you left off" /></div>;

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
  const addOwn = (c: Card) => { setExtra((x) => (x.some((y) => y.name === c.name) ? x : [...x, c])); setSelected((s) => new Set([...s, c.name])); setQ(''); setHits([]); };
  const next = () => {
    const chosen = [...options, ...extra].filter((c) => selected.has(c.name));
    setPicks((p) => [...p, ...chosen]);
    setLog((l) => [...l, { shown: options, picks: chosen }]);
    setSelected(new Set()); setExtra([]);
    if (first && !moreRounds && chosen.length) setDone(true);
  };
  const back = () => {
    setDone(false);
    const last = log[log.length - 1];
    if (!last) return;
    const names = new Set(last.picks.map((c) => c.name));
    setPicks((p) => p.slice(0, p.length - last.picks.length));
    setPerfect((s) => new Set([...s].filter((n) => !names.has(n))));
    setSelected(new Set()); setExtra([]);
    setLog((l) => l.slice(0, -1));
  };
  const finish = async () => {
    const vision = startVision(goalSeen, themeOpts, isOn, steerPicks, { perfect: [...perfect], goalOff: goalSeen.goalFeatures.filter((f) => goalOff.has(chipKey(f))), asked: (o) => themeToggle.get(o.key) === true });
    updateDeck({ directionDraft: undefined, vision: { ...vision,
      passed: [...shown].filter((n) => !picks.some((p) => p.name === n)), passedAt: deck?.swipeCount ?? 0 } });
    for (const p of steerPicks) if (adds.has(p.name)) await addCard(p.name, 'search');
    for (const p of picks) if (deckOnly.has(p.name)) await addCard(p.name, 'search', 'main', { quiet: true });
    onDone();
  };

  if (!goalDone && deck.bracket === 1) {
    return (
      <div className="pad direction goal-step">
        <div className="subhead">
          <span className="subhead-left">{home}</span>
          <span>Deck Concept</span>
          <button className="link skip-to-swipe" onClick={() => { updateDeck({ vision: undefined, directionDraft: undefined }); onDone(); }}>Skip to Swiping</button>
        </div>
        <h2 className="goal-q">What's the idea behind this deck?</h2>
        <p className="muted small">A flavor, a story or an art style. Cards that fit lead the way.</p>
        <ConceptForm value={concept} onChange={setConcept} />
        <button className="btn wide" disabled={goalLoading} onClick={async () => {
          setGoalLoading(true);
          const c = { text: concept.text.trim(), rules: concept.rules.filter((r) => !CONCEPT_RULES.find((x) => x.key === r.key)?.ask || r.value?.trim()) };
          updateDeck({ concept: c.text || c.rules.length ? c : undefined });
          setGoal(c.text);
          const feats = goalFeatures(c.text, poolCards, undefined, deck.commanders);
          await Promise.all([feats.length ? loadGoalCards(feats) : undefined, loadConceptCards(c)]).catch(() => {});
          setGoalLoading(false);
          setGoalDone(true);
        }}>{goalLoading ? 'Finding cards for your idea…' : 'Next'}</button>
      </div>
    );
  }

  if (!goalDone) {
    const inGoal = (c: string) => chipInGoal(goal, c, chipAliases(c));
    const keysOf = (c: string) => [...new Set(goalFeatures(c).map(chipKey))];
    const seen = new Set(goalSeen.goalFeatures.map(chipKey));
    // An idea goes into the goal and moves up to Looking For.
    const addIdea = (c: string) => {
      const ks = keysOf(c);
      setGoalOff((s) => new Set([...s].filter((k) => !ks.includes(k))));
      setGoal(toggleGoalChip(goal, c, chipAliases(c)));
    };
    // Tapping off a theme that came from one idea chip takes it back out of the goal; anything else is switched off.
    const toggleRead = (k: string) => {
      const idea = goalOff.has(k) ? undefined : rankedChips.find((c) => inGoal(c) && keysOf(c)[0] === k);
      if (idea) return setGoal(toggleGoalChip(goal, idea, chipAliases(idea)));
      setGoalOff((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });
    };
    const ideas = rankedChips.filter((c) => !inGoal(c) && !seen.has(keysOf(c)[0]));
    const shownIdeas = moreChips ? ideas : ideas.slice(0, tuning.goal.chipsShown);
    return (
      <div className="pad direction goal-step">
        <div className="subhead">
          <span className="subhead-left">{home}</span>
          <span>Deck Direction</span>
          <button className="link skip-to-swipe" onClick={() => { updateDeck({ vision: undefined, directionDraft: undefined }); onDone(); }}>Skip to Swiping</button>
        </div>
        {commanders.length > 0 && (
          <div className="goal-cmdrs">
            {commanders.map((c) => <CardImage key={c.name} card={c} className="goal-cmdr" zoom />)}
            <span className="muted small">{commanders.map((c) => c.name).join(' + ')}<br />Tap to see the card</span>
          </div>
        )}
        <h2 className="goal-q">What do you want this deck to do?</h2>
        <textarea className="input" rows={3} placeholder="e.g. Make a huge elf army and swing with everything" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <GoalRead features={goalSeen.goalFeatures} light={goalSeen.goalLight ?? NONE} off={goalOff} onToggle={toggleRead} />
        {goalSeen.goalAvoid && <div className="muted small">Not: {featureLabels(goalSeen.goalAvoid, 4).join(', ')}</div>}
        <GoalGuesses goal={goal} commanders={deck.commanders} onTake={setGoal} />
        {(shownIdeas.length > 0 || !ideasReady) && <div className="field-label goal-ideas">{goalSeen.goalFeatures.length ? 'Add More' : 'Ideas'}</div>}
        <div className="chips goal-chips" aria-busy={!ideasReady}>
          {!ideasReady && <GhostChips n={tuning.goal.chipsShown + 1} />}
          {shownIdeas.map((c) => <button key={c} className="chip" onClick={() => addIdea(c)}><span className="plus" aria-hidden>+</span>{c}</button>)}
          {ideas.length > shownIdeas.length && <button className="chip more" onClick={() => setMoreChips(true)}>More…</button>}
        </div>
        <TribePicker goal={goal} onChange={setGoal} commanders={commanders} ready={ideasReady} />
        <button className="btn wide goal-next" disabled={goalLoading} onClick={async () => {
          setGoalLoading(true);
          setGoalProgress(0);
          if (goalFeats.length) await loadGoalCards(goalFeats, (p) => setGoalProgress((x) => Math.max(x, p))).catch(() => {});
          setGoalLoading(false);
          setGoalDone(true);
        }}>{goalLoading ? 'Finding cards for your goal…' : 'Next'}
          {goalLoading && (
            <span className="goal-progress" role="progressbar" aria-label="Finding cards" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goalProgress * 100)}>
              <span className="loader-progress-fill" style={{ width: `${Math.max(3, Math.round(goalProgress * 100))}%` }} />
            </span>
          )}
        </button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="pad direction">
        <div className="subhead"><span className="subhead-left">{home}<button className="link" onClick={back}>‹ Back</button></span><span>Deck Vision</span></div>
        <h2 className="direction-q">Here's where your deck is headed</h2>
        {goal.trim() && <div className="goal-line">“{goal.trim()}”</div>}
        {themeOpts.length > 0 && (
          <>
            <h5>Themes</h5>
            <p className="muted small theme-hint">Suggestions lean toward these. Tap to turn off.</p>
            <ThemeChips items={themeOpts.map((o) => ({ key: o.key, label: o.label, on: isOn(o), starred: isStar(o), count: chipCounts.get(o.key) || undefined }))}
              onToggle={(k, on) => setThemeToggle(new Map(themeToggle).set(k, on))} />
          </>
        )}
        {picks.length > 0 && <><h5>Your Picks</h5><p className="muted small theme-hint">★ for extra weight. Just Add skips its themes.</p></>}
        <div className="vision-list">
          {picks.map((c) => {
            const mode = pickMode(c.name, adds, deckOnly);
            return (
              <div key={c.name} className={'vision-row' + (mode === 'add' ? ' just-add' : '')}>
                <div className="pick-wrap vision-row-thumb">
                  <CardImage card={c} zoom />
                  {mode !== 'add' && <button className={'star-btn' + (perfect.has(c.name) ? ' on' : '')} aria-label="Perfect fit" onClick={() => {
                    const n = new Set(perfect);
                    if (n.has(c.name)) n.delete(c.name);
                    else {
                      n.add(c.name);
                      // Starring again puts it back in the deck even if it was unticked earlier.
                      if (addOff.has(c.name)) { const o = new Set(addOff); o.delete(c.name); setAddOff(o); }
                    }
                    setPerfect(n);
                  }}>★</button>}
                </div>
                <div className="vision-row-body">
                  <b>{c.name}</b>
                  <CardTags card={c} pool={poolCards} />
                  <div className="seg" role="radiogroup" aria-label={`What ${c.name} does`}>
                    {(['steer', 'both', 'add'] as const).map((m) => (
                      <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(c.name, m)}>{PICK_MODE_LABEL[m]}</button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {picks.length === 0 && <div className="muted">No picks yet. That's fine.</div>}
        <button className="btn wide" onClick={finish}>Start Swiping</button>
        {round < D.rounds && <button className="btn ghost wide more-rounds" onClick={() => { setMoreRounds(true); setDone(false); }}>Pick From More Cards</button>}
      </div>
    );
  }

  if (!restored || !ready || imgsReady !== optKey) {
    // Real progress: the commander's EDHREC cards are most of the wait, then this round's three card images.
    const poolPart = ready ? 1 : Math.max(signpostProgress, loading ? loadProgress : 0);
    const imgPart = ready && options.length ? imgsLoaded / options.length : 0;
    const progress = round === 0 ? 0.85 * poolPart + 0.15 * imgPart : imgPart;
    return <div className="direction-screen"><Loader full progress={progress} what={round === 0 ? 'signposts' : `signpost round ${round + 1}`} text={round === 0 ? 'Finding cards that could define this deck' : `Round ${round + 1}`} onRetry={ready ? undefined : () => void useStore.getState().openDeck()} /></div>;
  }

  return (
    <div className={'direction-screen' + (options.length === 3 ? ' trio' : '')}>
      <div className="subhead">
        <span className="subhead-left">{home}{round > 0 ? <button className="link" onClick={back}>‹ Back</button> : <button className="link" onClick={() => setGoalDone(false)}>‹ Goal</button>}</span>
        <span>Round {round + 1}{first && !moreRounds ? '' : ` of ${D.rounds}`}</span>
        <button className="link skip-to-swipe" onClick={() => { updateDeck({ vision: undefined, directionDraft: undefined }); onDone(); }}>Skip to Swiping</button>
      </div>
      <h2 className="direction-q">{round === 0 ? 'Which of these feel like your deck?' : picks.length ? 'Any of these fit too?' : 'How about one of these?'}</h2>
      <p className="muted small center direction-hint">Tap to pick, hold to read.</p>
      {(
        <div className="direction-row">
          {options.map((c) => (
            <div key={c.name} className="direction-card">
              <button className={'direction-hit' + (selected.has(c.name) ? ' selected' : '')} aria-pressed={selected.has(c.name)} {...longPress(() => setPeek(c), () => toggle(c))}>
                <CardImage card={c} />
                {c.gameChanger && <GcStamp />}
              </button>
              <b className="direction-name">{c.name}</b>
              <CardTags card={c} pool={poolCards} />
              <button className={'perfect-btn' + (perfect.has(c.name) && selected.has(c.name) ? ' on' : '')} onClick={() => toggle(c, true)}>★ Perfect Fit</button>
            </div>
          ))}
          {!options.length && <div className="empty-note">No more ideas from the pool. Search your own or skip.</div>}
        </div>
      )}
      <div className="pad tight direction-foot">
        <input className="input" placeholder="Add your own card" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.length > 0 && (
          <ul className="list">
            {hits.slice(0, 6).map((h) => <li key={h} onClick={async () => { const c = await getCard(h); if (c) addOwn(c); }}>{h}</li>)}
          </ul>
        )}
        <div className="row center">
          <button className={selected.size ? 'btn' : 'link'} onClick={next}>{selected.size ? `Next (${selected.size} picked)` : 'None of These'}</button>
          {(picks.length > 0 || selected.size > 0) && round < D.rounds - 1 && !(first && !moreRounds && selected.size) && <button className="link" onClick={() => { next(); setDone(true); }}>Skip Other Rounds</button>}
        </div>
        {extra.length > 0 && <div className="muted small center">Your own: {extra.map((c) => c.name).join(' · ')}</div>}
                {picks.length > 0 && <div className="muted small center">So far: {picks.map((p) => (perfect.has(p.name) ? '★ ' : '') + p.name).join(' · ')}</div>}
      </div>
      {peek && <Sheet onClose={() => setPeek(null)}><CardDetails card={peek} actions={<><button className="btn" onClick={() => { setPeek(null); toggle(peek); }}>{selected.has(peek.name) ? 'Unpick' : 'Pick This'}</button><button className="btn ghost" onClick={() => { setPeek(null); toggle(peek, true); }}>★ Perfect Fit</button></>} /></Sheet>}
    </div>
  );
}

/** Chip-shaped placeholders while the real ones are being worked out, so nothing moves when they arrive. */
const GHOST_WIDTHS = [118, 114, 146, 92, 142, 98, 124, 102, 128, 96, 78];
function GhostChips({ n }: { n: number }) {
  return <>{Array.from({ length: n }, (_, i) => <span key={i} className="chip ghost-chip" aria-hidden style={{ width: GHOST_WIDTHS[i % GHOST_WIDTHS.length], animationDelay: `${i * 70}ms` }} />)}</>;
}

/** What a signpost card stands for, shown under it: its themes, or failing that the job it does (so no card goes unlabeled). */
/** The three things a Deck Vision pick can do (summary screen). */
export const PICK_MODE_LABEL: Record<PickMode, string> = { steer: 'Steer', both: 'Steer + Add', add: 'Just Add' };

function CardTags({ card, pool }: { card: Card; pool?: Card[] }) {
  let t = cardThemes(card, pool).map(chipLabel);
  if (!t.length) {
    const role = tuning.roles.find((r) => rolesOf(card).includes(r.key));
    if (role) t = [role.label];
  }
  // Always rendered, two lines tall, so the checkbox / Perfect Fit button below sits level across the row.
  const text = t.join(' · ');
  return <div className="card-themes" title={text || undefined}>{text}</div>;
}

/**
 * Overview's The Plan (Matt 2026-12-30): what the deck does in a sentence, the cards that do it and its themes.
 * Edit opens the goal, the picks it was read from and Redo Direction in the same place.
 */
export function DeckPlan({ onRedo, onOpenCard }: { onRedo: () => void; onOpenCard: (c: Card) => void }) {
  const deck = useDeck();
  const { updateDeck, combos, pool, poolCards, poolVersion } = useStore();
  const [editing, setEditing] = useState(false);
  const v = deck?.vision;
  const perfect = new Set(v?.perfect || []);
  const themes = useMemo(() => (deck ? deckThemes(deck) : []), [deck?.cards, poolVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // The deck's strongest cards on this plan; a new deck shows what you picked so far.
  const cards = useMemo(() => {
    if (!deck) return [];
    const own = [...new Set(deck.cards.filter((c) => c.board === 'main' && !deck.commanders.includes(c.name)).map((c) => c.name))]
      .map((n) => cached(n)).filter((c): c is Card => !!c && !c.isLand);
    const peers = peerIndex(poolCards, pool);
    const grade = (c: Card) => { try { return gradeCard(c, pool.get(c.name), deck, undefined, peers); } catch { return undefined; } };
    const best = starCards(own, { deck, pool, combos: combos.included, grade }, themes, tuning.overview.cards).map((s) => s.card);
    const picks = (v?.picks || []).map((n) => cached(n)).filter((c): c is Card => !!c);
    return [...new Map([...best, ...picks].map((c) => [c.name, c])).values()].slice(0, tuning.overview.cards);
  }, [deck?.cards, v, themes, pool, poolCards, combos.included]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!deck) return null;
  const togglePerfect = (name: string) => {
    if (!v) return;
    const p = new Set(perfect);
    if (p.has(name)) p.delete(name); else p.add(name);
    const picks = v.picks.map((n) => cached(n)).filter(Boolean) as Card[];
    const commanders = deck.commanders.map((n) => cached(n)).filter(Boolean) as Card[];
    const { starred: auto } = visionFeatures(picks, commanders, p);
    updateDeck({ vision: { ...v, perfect: [...p], starred: v.features.filter((f) => auto.includes(f)) } });
  };
  // Creature types the goal names have their own row in Edit, so they aren't repeated as theme chips there.
  const goal = v?.goal?.trim() || '';
  const groups = v ? visionThemeGroups(v).filter((g) => !(wantsTribe(goal) && g.features.every((f) => f.startsWith('sub:') && tribeInGoal(goal, f)))) : [];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const line = goal ? goal[0].toUpperCase() + goal.slice(1) : themes.length ? headline(themes.slice(0, 3).map((t) => t.label), deck.commanders) : '';
  return (
    <section className="panel deck-plan">
      <div className="plan-head">
        <h5>The Plan</h5>
        <button className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>
      </div>
      {!editing && (
        <>
          {line ? <p className="plan-line">{line}</p> : <p className="muted">No direction set yet.</p>}
          {cards.length > 0 && (
            <div className="plan-cards">{cards.map((c) => <button key={c.name} onClick={() => onOpenCard(c)} aria-label={c.name}><CardImage card={c} className="mini" /></button>)}</div>
          )}
        </>
      )}
      {editing && (
        <>
          {v && v.picks.length > 0 && (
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
              <div className="muted small">Your picks. Tap a card to ★ it.</div>
            </>
          )}
          <GoalEditor />
          <ConceptEditor />
        </>
      )}
      {groups.length > 0 && (
        <div className="vision-themes">
          {editing && <span className="field-label">Themes <span className="muted small">· tap to turn off or on</span></span>}
          <ThemeChips items={groups} onToggle={(k, on) => updateDeck({ vision: setThemeOn(v!, byKey.get(k)!.features, on) })} />
        </div>
      )}
      {editing && <button className="btn ghost wide" onClick={onRedo}>{v ? 'Redo Direction' : 'Set Direction'}</button>}
    </section>
  );
}

/**
 * Theme chips: on ones are filled with a ☆ for extra weight, off ones are greyed
 * and a tap turns them on. Off just means "don't prioritize": it never hides cards.
 */
export function ThemeChips({ items, onToggle, onStar }: {
  items: { key: string; label: string; on: boolean; starred: boolean; count?: number }[];
  onToggle: (key: string, on: boolean) => void;
  /** Leave out for plain on/off chips with no ☆ (the Halfway There sheet). */
  onStar?: (key: string, star: boolean) => void;
}) {
  return (
    <div className="chips theme-chips">
      {items.map((t) => (
        <span key={t.key} className={'chip theme-chip' + (t.on ? ' on' : ' off') + (onStar && t.starred ? ' star' : '')}>
          <button aria-pressed={t.on} onClick={() => onToggle(t.key, !t.on)}>{t.label}{t.count !== undefined && <span className="chip-count">{t.count}</span>}</button>
          {t.on && onStar && <button className="theme-star" aria-label={t.starred ? `Remove extra weight from ${t.label}` : `Give ${t.label} extra weight`} onClick={() => onStar(t.key, !t.starred)}>{t.starred ? '★' : '☆'}</button>}
        </span>
      ))}
    </div>
  );
}



function GoalEditor() {
  const deck = useDeck();
  const { updateDeck, poolCards, loadGoalCards } = useStore();
  const [text, setText] = useState(deck?.vision?.goal || '');
  useEffect(() => { void loadLearnedOtags().catch(() => undefined); void loadAllOtags(); }, []);
  const commanders = useMemo(() => (deck?.commanders.map((n) => cached(n)).filter(Boolean) as Card[]) || [], [deck?.commanders]);
  if (!deck) return null;
  const save = (next = text) => {
    if (next.trim() === (deck.vision?.goal || '')) return; // unchanged: keep themes you turned off
    const v = deck.vision || { picks: [], features: [] };
    const gv = goalVision(next, poolCards, deck.commanders);
    const named = new Set(gv.goalFeatures.map(chipKey));
    updateDeck({ vision: { ...v, ...gv, offThemes: v.offThemes?.filter((f) => !named.has(chipKey(f))) } });
    // Fetch the new goal's cards now (in the background), so the swipes show them without reopening the deck.
    if (gv.goalFeatures.length) loadGoalCards(gv.goalFeatures).catch(() => undefined);
  };
  return (
    <div className="field">
      <label className="field-label" htmlFor="goal-edit">Goal</label>
      <input id="goal-edit" className="input" value={text} placeholder="e.g. Steal opponents' stuff" onChange={(e) => setText(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      <GoalGuesses goal={text} commanders={deck.commanders} onTake={(g) => { setText(g); save(g); }} />
      <TribePicker goal={text} onChange={(g) => { setText(g); save(g); }} commanders={commanders} compact />
    </div>
  );
}

/**
 * Tribal goals: "Which creature type?" chips under the goal, types your commander is or cares about first, then the
 * ones your deck and pool have most of. A pick goes into the goal text as its plural ("Advisors").
 */
function TribePicker({ goal, onChange, commanders, compact = false, ready = true }: { goal: string; onChange: (goal: string) => void; commanders: Card[]; compact?: boolean; /** The commander's cards are in, so the order is final. */ ready?: boolean }) {
  const deck = useDeck();
  const poolCards = useStore((s) => s.poolCards);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const show = wantsTribe(goal);
  const deckKey = deck?.cards.map((c) => c.name).join('|') ?? '';
  const ranked = useMemo(() => (show && ready ? tribeOptions(commanders, poolCards, (deck?.cards || []).map((c) => cached(c.name)).filter((c): c is Card => !!c)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [show, ready, commanders, poolCards, deckKey]);
  // Types keep the order they were first shown in; ones that turn up as more cards load go at the end.
  const order = useRef<string[]>([]);
  const opts = useMemo(() => {
    const at = new Map(order.current.map((s, i) => [s, i]));
    const sorted = at.size ? [...ranked].sort((a, b) => (at.get(a.sub) ?? at.size) - (at.get(b.sub) ?? at.size)) : ranked;
    if (sorted.length) order.current = sorted.map((o) => o.sub);
    return sorted;
  }, [ranked]);
  if (show && !ready) return <div className="tribe-pick"><div className="muted small">Which creature type?</div><div className="chips goal-chips" aria-busy><GhostChips n={tuning.goal.tribe.shown} /></div></div>;
  if (!show || !opts.length) return null;
  const on = (sub: string) => tribeInGoal(goal, sub);
  const picked = opts.filter((o) => on(o.sub));
  // Overview: once a type is picked, show just that and a Change link, so the card stays tidy.
  if (compact && picked.length && !open) {
    return (
      <div className="tribe-pick tribe-pick-compact">
        <span className="field-label">Creature Type</span>
        <div className="chips">
          {picked.map((o) => <span key={o.sub} className="chip on">{o.label}</span>)}
          <button className="link" onClick={() => setOpen(true)}>Change</button>
        </div>
      </div>
    );
  }
  const f = find.trim().toLowerCase();
  const shown = more
    ? opts.filter((o) => on(o.sub) || !f || o.label.toLowerCase().includes(f) || o.sub.slice(4).includes(f))
    : opts.filter((o, i) => i < tuning.goal.tribe.shown || on(o.sub));
  return (
    <div className="tribe-pick">
      <div className={compact ? 'field-label' : 'muted small'}>{compact ? 'Creature Type' : 'Which creature type?'}</div>
      {more && <input className="input" placeholder="Find a type" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a creature type" />}
      <div className="chips goal-chips">
        {shown.map((o) => <button key={o.sub} className={'chip' + (on(o.sub) ? ' on' : '')} aria-pressed={on(o.sub)} onClick={() => onChange(toggleTribe(goal, o.sub))}>{o.label}</button>)}
        {!more && opts.length > shown.length && <button className="chip more" onClick={() => setMore(true)}>More…</button>}
        {compact && open && picked.length > 0 && <button className="link" onClick={() => { setOpen(false); setMore(false); setFind(''); }}>Done</button>}
      </div>
    </div>
  );
}

const IDEAS = ['Pirates', 'Dragons', 'Moon and night', 'Dinosaurs', 'Food', 'Cats', 'Knights', 'Ninjas'];

/** The bracket 1 concept: an idea in your own words, plus optional rules you set for yourself. */
export function ConceptForm({ value, onChange, compact = false }: { value: DeckConcept; onChange: (c: DeckConcept) => void; compact?: boolean }) {
  const has = (k: string) => value.rules.some((r) => r.key === k);
  const toggle = (k: DeckConcept['rules'][number]['key']) => {
    let rules = has(k) ? value.rules.filter((r) => r.key !== k) : [...value.rules, { key: k }];
    if (k === 'commonsOnly' && !has(k)) rules = rules.filter((r) => r.key !== 'noRares'); // commons only already covers it
    if (k === 'noRares' && !has(k)) rules = rules.filter((r) => r.key !== 'commonsOnly');
    onChange({ ...value, rules });
  };
  const setValue = (k: string, v: string) => onChange({ ...value, rules: value.rules.map((r) => (r.key === k ? { ...r, value: v } : r)) });
  const words = conceptWords(value);
  return (
    <div className="concept-form">
      <textarea className="input" rows={compact ? 2 : 3} placeholder="e.g. Pirates raiding the high seas, cards with moons, or Rebecca Guay art" value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} />
      {!compact && !value.text.trim() && (
        <div className="chips goal-chips">
          {IDEAS.map((c) => <button key={c} className="chip" onClick={() => onChange({ ...value, text: c })}>{c}</button>)}
        </div>
      )}
      {words.length > 0 && <div className="muted small">Looking for: {words.join(', ')}</div>}
      <h5>Your Rules <span className="muted small">(optional)</span></h5>
      <div className="chips">
        {CONCEPT_RULES.map((r) => <button key={r.key} className={'chip' + (has(r.key) ? ' on' : '')} onClick={() => toggle(r.key)}>{r.label.replace('$', symbol())}</button>)}
      </div>
      {CONCEPT_RULES.filter((r) => r.ask && has(r.key)).map((r) => (
        <label key={r.key} className="field">{r.ask}
          <input className="input" placeholder={r.placeholder} value={value.rules.find((x) => x.key === r.key)?.value || ''} onChange={(e) => setValue(r.key, e.target.value)} />
        </label>
      ))}
    </div>
  );
}

/** Overview: edit the concept (shown at bracket 1, or when the deck has one). */
function ConceptEditor() {
  const deck = useDeck();
  const { updateDeck, loadConceptCards } = useStore();
  const [c, setC] = useState<DeckConcept>(deck?.concept || { text: '', rules: [] });
  if (!deck || (deck.bracket !== 1 && !deck.concept)) return null;
  const dirty = JSON.stringify(c) !== JSON.stringify(deck.concept || { text: '', rules: [] });
  return (
    <div className="field">
      <span>Concept</span>
      <ConceptForm value={c} onChange={setC} compact />
      {dirty && <button className="btn ghost" onClick={() => {
        const clean = { text: c.text.trim(), rules: c.rules.filter((r) => !CONCEPT_RULES.find((x) => x.key === r.key)?.ask || r.value?.trim()) };
        const next = clean.text || clean.rules.length ? clean : undefined;
        updateDeck({ concept: next });
        if (next) loadConceptCards(next).catch(() => {});
      }}>Save Concept</button>}
    </div>
  );
}
