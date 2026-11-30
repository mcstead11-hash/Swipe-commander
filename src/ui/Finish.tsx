import { useEffect, useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { cached } from '../data/cards';
import { planFinish, applyAdds, resplitBasics, stapleRoles, stapleOptions, type FinishAdd, type FinishInput } from '../engine/finish';
import { deckStats } from '../engine/stats';
import { money } from '../engine/budget';
import type { Card } from '../data/types';
import { CardImage, GcStamp } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { longPress } from './hooks';

const GROUP_ORDER = ['Synergy', ...tuning.roles.map((r) => r.label), 'Lands', 'Basic lands'];

/** Proposes cards to fill the deck to 100; review, remove or swap, then accept. */
export function FinishSheet({ onClose }: { onClose: () => void }) {
  const deck = useDeck();
  const { baseline, settings, pool, poolCards, landCards, identity, combos } = useStore();
  // First: pick rounds for the staples you're short on. Then the review.
  const [picks, setPicks] = useState<{ picked: { name: string; role: string }[]; passed: string[] } | null>(null);
  if (!deck) return null;
  const input: FinishInput = { deck, baseline, settings, pool, poolCards, landCards, identity, combos };
  if (!picks) return <StapleRounds input={input} onClose={onClose} onDone={setPicks} />;
  return <FinishReview input={{ ...input, ...picks }} onClose={onClose} onBack={() => setPicks(null)} />;
}

interface Round { role: string; shown: Card[]; picks: string[] }

/**
 * Like the signpost rounds: 3 cards per short role, tap any that fit (or none).
 * "Just Build It" skips straight to the fill with the usual staple counts.
 */
function StapleRounds({ input, onClose, onDone }: { input: FinishInput; onClose: () => void; onDone: (p: { picked: { name: string; role: string }[]; passed: string[] }) => void }) {
  const [log, setLog] = useState<Round[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [peek, setPeek] = useState<Card | null>(null);
  const picked = useMemo(() => log.flatMap((r) => r.picks), [log]);
  const seen = useMemo(() => log.flatMap((r) => r.shown.map((c) => c.name)), [log]);
  const done = new Set(log.map((r) => r.role));
  // Re-check after each round: a ramp pick that also draws can close the draw gap.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const short = useMemo(() => stapleRoles(input, picked), [picked, input.poolCards.length]);
  // Roles with nothing new to offer in your pool are skipped (Finish still fills them if it can).
  const rounds = useMemo(
    () => short.filter((r) => !done.has(r.role)).map((r) => ({ ...r, options: stapleOptions(input, r.role, picked, seen).map((s) => s.card) })).filter((r) => r.options.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [short, seen],
  );
  const todo = rounds;
  const role = rounds[0];
  const options = role?.options || [];
  const total = log.length + todo.length;
  const finish = (rounds: Round[]) => onDone({
    picked: rounds.flatMap((r) => r.picks.map((name) => ({ name, role: r.role }))),
    passed: rounds.flatMap((r) => r.shown.filter((c) => !r.picks.includes(c.name)).map((c) => c.name)),
  });
  // Nothing short (or no open slots): go straight to the review.
  const skip = !role && !log.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (skip) finish([]); }, [skip]);

  const next = () => {
    const rounds = [...log, { role: role!.role, shown: options, picks: options.filter((c) => selected.has(c.name)).map((c) => c.name) }];
    setSelected(new Set());
    // The last round, or nothing else is still short once these picks are in.
    if (rounds.length >= total || !stapleRoles(input, rounds.flatMap((r) => r.picks)).some((r) => !rounds.some((x) => x.role === r.role))) finish(rounds);
    else setLog(rounds);
  };
  const back = () => { setSelected(new Set(log[log.length - 1]?.picks)); setLog(log.slice(0, -1)); };
  const toggle = (c: Card) => setSelected((s) => { const n = new Set(s); if (n.has(c.name)) n.delete(c.name); else n.add(c.name); return n; });
  const justBuild = <button className="link" onClick={() => finish(log)}>Just Build It</button>;

  if (!role) return null;
  return (
    <Sheet onClose={onClose} title="Finish My Deck">
      <div className="subhead staple-head">
        <span className="subhead-left">{log.length > 0 && <button className="link" onClick={back}>‹ Back</button>}</span>
        <span className="muted small">Round {log.length + 1} of {total}</span>
        {justBuild}
      </div>
      <h4 className="staple-title">{role.label}</h4>
      <p className="muted small center">You have {role.have} of about {role.want}. Tap any you'd play, hold for details. Finish fills in the rest.</p>
      <div className="staple-row">
        {options.map((c) => (
          <div key={c.name} className="direction-card">
            <button className={'direction-hit' + (selected.has(c.name) ? ' selected' : '')} aria-pressed={selected.has(c.name)} {...longPress(() => setPeek(c), () => toggle(c))}>
              <CardImage card={c} />
              {c.gameChanger && <GcStamp />}
            </button>
          </div>
        ))}
      </div>
      <div className="row center">
        <button className={selected.size ? 'btn' : 'link'} onClick={next}>{selected.size ? `Next (${selected.size} picked)` : 'None of These'}</button>
      </div>
      {picked.length > 0 && <div className="muted small center">So far: {picked.join(' · ')}</div>}
      {peek && <Sheet onClose={() => setPeek(null)}><CardDetails card={peek} actions={<button className="btn" onClick={() => { setPeek(null); toggle(peek); }}>{selected.has(peek.name) ? 'Unpick' : 'Pick This'}</button>} /></Sheet>}
    </Sheet>
  );
}

function FinishReview({ input, onClose, onBack }: { input: FinishInput; onClose: () => void; onBack: () => void }) {
  const { deck } = input;
  const { poolCards, landCards, applyFinish, loading, loadMore } = useStore();
  const plan = useMemo(
    () => planFinish({ ...input, poolCards, landCards }),
    // Plan once per open (and when more cards load), not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [poolCards.length, landCards.length],
  );
  const [items, setItems] = useState<FinishAdd[] | null>(null); // spells and nonbasics; basics are derived below
  const [swapAt, setSwapAt] = useState<number | null>(null);
  const [balanceOn, setBalanceOn] = useState<Set<number>>(new Set());
  const [basicCut, setBasicCut] = useState<{ names: string[]; qty: number }>({ names: [], qty: 0 });
  const nonbasic = items ?? plan.adds.filter((a) => a.kind !== 'basic');
  const planBasics = plan.adds.filter((a) => a.kind === 'basic');
  // Basics go last: re-split them from whatever the review now holds (swaps, removals, balance swaps all move pips).
  const basics = useMemo(() => {
    if (!items && !balanceOn.size && !basicCut.names.length) return planBasics;
    let adds = nonbasic.map(({ name, qty }) => ({ name, qty }));
    const cuts: string[] = [];
    for (const i of balanceOn) {
      const sw = plan.swaps[i];
      if (adds.some((a) => a.name === sw.cut)) adds = adds.map((a) => (a.name === sw.cut ? { name: sw.add, qty: 1 } : a));
      else { cuts.push(sw.cut); adds.push({ name: sw.add, qty: 1 }); }
    }
    const count = planBasics.reduce((n, a) => n + a.qty, 0) - basicCut.qty;
    return resplitBasics(deck, input.identity, adds, count, cuts, basicCut.names);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, balanceOn, basicCut, plan]);
  const list = [...nonbasic, ...basics];
  const total = list.reduce((n, a) => n + a.qty, 0);
  const spells = list.filter((a) => a.kind === 'spell').length;
  const open = Math.max(0, 100 - deck.commanders.length - deck.cards.filter((c) => c.board === 'main').reduce((n, c) => n + c.qty, 0));
  const shortBy = open - total;
  const inList = new Set(list.map((a) => a.name));
  // With a deck budget, show where the finished deck lands (basics alone can push a tiny budget over).
  const after = deck.budgetDeck ? deckStats({ ...deck, cards: applyAdds(deck.cards, list) }).price : 0;

  const remove = (i: number) => {
    const a = list[i];
    if (a.kind === 'basic') setBasicCut((b) => ({ names: [...b.names, a.name], qty: b.qty + a.qty }));
    else setItems(nonbasic.filter((_, j) => j !== i));
    setSwapAt(null);
  };
  const replace = (i: number, name: string, reason: string) => {
    setItems(nonbasic.map((a, j) => (j === i ? { ...a, name, reason } : a)));
    setSwapAt(null);
  };
  const altsFor = (a: FinishAdd) => {
    const src = a.kind === 'land' ? plan.landAlternates : plan.alternates;
    const free = src.filter((s) => !inList.has(s.card.name));
    const same = free.filter((s) => s.roles.some((r) => tuning.roles.find((x) => x.key === r)?.label === a.group));
    return [...same, ...free.filter((s) => !same.includes(s))].slice(0, tuning.finish.alternates);
  };
  const groups = GROUP_ORDER.filter((g) => list.some((a) => a.group === g));
  const toggleSwap = (i: number) => setBalanceOn((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  /** The accepted list with the chosen balance swaps applied: a swap of one of Finish's own picks just replaces it. */
  const accept = () => {
    let adds = list.map(({ name, qty }) => ({ name, qty }));
    const cuts: string[] = [];
    for (const i of balanceOn) {
      const sw = plan.swaps[i];
      if (adds.some((a) => a.name === sw.cut)) adds = adds.map((a) => (a.name === sw.cut ? { name: sw.add, qty: 1 } : a));
      else { cuts.push(sw.cut); adds.push({ name: sw.add, qty: 1 }); }
    }
    applyFinish(adds, cuts);
    onClose();
  };
  const balance = plan.swaps.length > 0 && (
    <section>
      <h5>Balance <span className="muted">optional</span></h5>
      <div className="muted small">Still short on {[...new Set(plan.swaps.map((s) => s.role.toLowerCase()))].join(', ')}. Tap a swap to take it.</div>
      {plan.swaps.map((sw, i) => (
        <div key={sw.cut + sw.add} className={'finish-row' + (balanceOn.has(i) ? '' : ' muted')}>
          {cached(sw.add) && <CardImage card={cached(sw.add)!} className="thumb" zoom />}
          <div className="name">
            <div>{sw.add}</div>
            <div className="muted small">{sw.role} ({sw.reason}), in for {sw.cut}</div>
          </div>
          <button className={'btn small' + (balanceOn.has(i) ? '' : ' ghost')} onClick={() => toggleSwap(i)} aria-pressed={balanceOn.has(i)}>{balanceOn.has(i) ? 'Swapped' : 'Swap'}</button>
        </div>
      ))}
    </section>
  );

  return (
    <Sheet onClose={onClose} title="Finish My Deck">
      {open === 0 ? <><div className="muted">Your deck already has 100 cards.</div>{balance}
        {balanceOn.size > 0 && <div className="sheet-actions"><button className="btn wide" onClick={accept}>Make {balanceOn.size} Swap{balanceOn.size > 1 ? 's' : ''}</button></div>}</> : (
        <>
          <div className="muted small">
            {total} of {open} open slots: {spells} spells, {total - spells} lands. Built from your vision, spice, bracket, combo setting and budget.
            {shortBy > 0 && ` ${shortBy} slot${shortBy > 1 ? 's' : ''} left open.`}
            {deck.budgetDeck ? <> Deck total <span className={after > deck.budgetDeck ? 'over-budget' : undefined}>{money(after, undefined, 0)}</span> of your {money(deck.budgetDeck, undefined, 0)} budget.</> : null}
          </div>
          {(input.picked?.length || input.passed?.length) ? <button className="link small" onClick={onBack}>‹ Back to Picks</button> : null}
          {shortBy > 0 && !loading && <button className="btn ghost small" onClick={() => loadMore()}>Find More Candidates</button>}
          {loading && <div className="muted small">{loading}</div>}
          {groups.map((g) => (
            <section key={g}>
              <h5>{g} <span className="muted">{list.filter((a) => a.group === g).reduce((n, a) => n + a.qty, 0)}</span></h5>
              {list.map((a, i) => a.group !== g ? null : (
                <div key={a.name + i}>
                  <div className="finish-row">
                    {cached(a.name) && a.kind !== 'basic' ? <CardImage card={cached(a.name)!} className="thumb" zoom /> : <span className="finish-qty">{a.qty}×</span>}
                    <div className="name">
                      <div>{a.name}</div>
                      {a.reason && <div className="muted small">{a.reason}</div>}
                    </div>
                    {a.kind !== 'basic' && <button className="link" onClick={() => setSwapAt(swapAt === i ? null : i)} aria-label={`Swap ${a.name}`}>⇄</button>}
                    <button className="link" onClick={() => remove(i)} aria-label={`Remove ${a.name}`}>✕</button>
                  </div>
                  {swapAt === i && (
                    <div className="finish-alts">
                      {altsFor(a).length === 0 && <div className="muted small">No other options right now.</div>}
                      {altsFor(a).map((s) => (
                        <button key={s.card.name} className="finish-alt" onClick={() => replace(i, s.card.name, s.reasons[0] || '')}>
                          <CardImage card={s.card} />
                          <span className="small">{s.card.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          ))}
          {balance}
          <div className="sheet-actions">
            <button className="btn wide" disabled={!total && !balanceOn.size} onClick={accept}>Add {total} Cards{balanceOn.size ? `, ${balanceOn.size} Swap${balanceOn.size > 1 ? 's' : ''}` : ''}</button>
            <div className="muted small center">“Undo Finish” on the Deck tab (or ↺ while swiping) removes them all in one step.</div>
          </div>
        </>
      )}
    </Sheet>
  );
}
