import { useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { cached } from '../data/cards';
import { planFinish, type FinishAdd } from '../engine/finish';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';

const GROUP_ORDER = ['Synergy', ...tuning.roles.map((r) => r.label), 'Lands', 'Basic lands'];

/** Proposes cards to fill the deck to 100; review, remove or swap, then accept. */
export function FinishSheet({ onClose }: { onClose: () => void }) {
  const deck = useDeck();
  const { baseline, settings, pool, poolCards, landCards, identity, combos, applyFinish, loading, loadMore } = useStore();
  const plan = useMemo(
    () => (deck ? planFinish({ deck, baseline, settings, pool, poolCards, landCards, identity, combos }) : null),
    // Plan once per open (and when more cards load), not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [poolCards.length, landCards.length],
  );
  const [items, setItems] = useState<FinishAdd[] | null>(null);
  const [swapAt, setSwapAt] = useState<number | null>(null);
  const [balanceOn, setBalanceOn] = useState<Set<number>>(new Set());
  if (!deck || !plan) return null;
  const list = items ?? plan.adds;
  const total = list.reduce((n, a) => n + a.qty, 0);
  const spells = list.filter((a) => a.kind === 'spell').length;
  const open = Math.max(0, 100 - deck.commanders.length - deck.cards.filter((c) => c.board === 'main').reduce((n, c) => n + c.qty, 0));
  const shortBy = open - total;
  const inList = new Set(list.map((a) => a.name));

  const remove = (i: number) => { setItems(list.filter((_, j) => j !== i)); setSwapAt(null); };
  const replace = (i: number, name: string, reason: string) => {
    setItems(list.map((a, j) => (j === i ? { ...a, name, reason } : a)));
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
          {cached(sw.add) && <CardImage card={cached(sw.add)!} className="thumb" />}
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
          </div>
          {shortBy > 0 && !loading && <button className="btn ghost small" onClick={() => loadMore()}>Find More Candidates</button>}
          {loading && <div className="muted small">{loading}</div>}
          {groups.map((g) => (
            <section key={g}>
              <h5>{g} <span className="muted">{list.filter((a) => a.group === g).reduce((n, a) => n + a.qty, 0)}</span></h5>
              {list.map((a, i) => a.group !== g ? null : (
                <div key={a.name + i}>
                  <div className="finish-row">
                    {cached(a.name) && a.kind !== 'basic' ? <CardImage card={cached(a.name)!} className="thumb" /> : <span className="finish-qty">{a.qty}×</span>}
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
