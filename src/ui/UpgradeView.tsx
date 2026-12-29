import { Icon } from './Icons';
import { useBack } from './back';
import { useMemo, useState } from 'react';
import { Loader } from './Loader';
import { Cap } from './Cap';
import { cached, fold } from '../data/cards';
import type { Card } from '../data/types';
import { rolesOf } from '../engine/roles';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { upgradePairs, rankCuts } from '../engine/upgrade';
import { useStats } from './hooks';
import { CardImage, swipeVia } from './SwipeStack';
import { KeyHint, SwipeStack } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { lazyNamed, Lazy } from './lazy';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
import { UpgradeGoalText } from './Setup';
import { CopyExport } from './CopyExport';
import { CutView } from './CutView';
import { cutOrder, overBy } from '../engine/cut';

/** Swipe through cut/add pairs for the deck's upgrade goal. */
export function UpgradeView() {
  const deck = useStore((s) => s.decks.find((d) => d.id === s.currentDeckId));
  const { updateDeck } = useStore();
  if (!deck) return null;
  // Old decks already swapping stay on swaps; everything else starts with the cuts question.
  const step = deck.upgradeStep ?? (deck.history.some((h) => h.kind === 'upgradePair') ? 'swaps' : undefined);
  // Cuts made: the deck turns into a build deck under 100, so the Swipe feed refills it.
  // A finished deck being reworked has no use for the Halfway check-in.
  const refill = () => updateDeck({ mode: 'build', upgradeStep: undefined, cutKept: undefined, halfwayCheck: true });
  if (step === 'cutSwipe') return <CutView onDone={refill} />;
  if (step === 'swaps') return <SwapView />;
  return <CutStart onRefill={refill} />;
}

/** "Do you know what to cut?" Pick from the list, or swipe the deck weakest-first. Swaps stay one link away. */
function CutStart({ onRefill }: { onRefill: () => void }) {
  const { deck, stats } = useStats();
  const { pool, baseline, identity, cutCard, updateDeck } = useStore();
  const [picking, setPicking] = useState(false);
  if (!deck || !stats) return null;
  const suggested = () => cutOrder(deck, stats, baseline, pool, undefined, identity).slice(0, 8).map((p) => p.card.name);
  return (
    <div className="pad cut-start">
      <h3>Know what you want to cut?</h3>
      <button className="cut-start-opt" onClick={() => setPicking(true)}>
        <b>Yes, I'll Pick My Cuts</b><span className="muted small">Choose them from your list</span>
      </button>
      <button className="cut-start-opt" onClick={() => updateDeck({ upgradeStep: 'cutSwipe' })}>
        <b>No, Help Me Find Cuts</b><span className="muted small">Swipe your deck, weakest cards first</span>
      </button>
      <p className="muted small">Cuts go to your Maybe Deck, then you swipe for replacements.</p>
      <button className="link small" onClick={() => updateDeck({ upgradeStep: 'swaps' })}>Or swap one card at a time</button>
      {picking && <CutPicker suggested={suggested()} lands
        onCut={(names) => { names.forEach((n) => cutCard(n)); setPicking(false); onRefill(); }} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** Swipe through cut/add pairs for the deck's upgrade focus. */
function SwapView() {
  const { deck, stats } = useStats();
  const { pool, poolCards, baseline, settings, identity, upgradeDismissed, acceptUpgrade, rejectUpgrade, addCard, removeCard, undo, updateDeck, loading, loadProgress } = useStore();
  const [details, setDetails] = useState(false);
  const [finish, setFinish] = useState(false);
  const [override, setOverride] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState(false);
  const [review, setReview] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useBack(drawer, () => setDrawer(false));
  const goal = deck?.upgradeGoal && tuning.upgradeGoals[deck.upgradeGoal] ? deck.upgradeGoal : 'best';
  const pairs = useMemo(
    () => (deck && stats ? upgradePairs(goal, pool, poolCards, { deck, stats, baseline, settings }, identity, upgradeDismissed, 5) : []),
    [deck, stats, pool, poolCards, baseline, settings, identity, upgradeDismissed, goal],
  );
  if (!deck) return null;
  const pair = pairs[0];
  const cutName = pair ? override[pair.add.card.name] || pair.cut.card.name : '';
  const cutCard = cutName ? cached(cutName) : undefined;
  const chosenAlt = pair && override[pair.add.card.name];
  const pick = (name: string) => pair && setOverride({ ...override, [pair.add.card.name]: name });
  return (
    <div className="swipe-view">
      <div className="swipe-top">
        <FocusControl goal={goal} onChange={(k) => updateDeck({ upgradeGoal: k })} />
      </div>
      {goal === 'custom' && <UpgradeGoalText />}
      {stats && stats.size < 100 && (
        <button className="finish-banner" onClick={() => setFinish(true)}>{stats.size}/100 · <Icon name="spark" size={16} /> Finish My Deck</button>
      )}
      {stats && overBy(stats) > 0 && (
        <button className="finish-banner over" onClick={() => setReview(true)}>{stats.size}/100 · ✂ Choose {stats.size - 100} Cut{stats.size - 100 > 1 ? 's' : ''}</button>
      )}
      {pair && cutCard && (
        <button className="cut-strip" onClick={() => setDrawer(true)} aria-label="Choose what to cut">
          <span className="muted small">Cut</span>
          <CardImage card={cutCard} className="mini" />
          <span className="small grow">{cutCard.name}<br /><span className="muted">{chosenAlt ? 'Your pick' : pair.note}</span></span>
          <span className="cut-change">Change ›</span>
        </button>
      )}
      <SwipeStack
        card={pair?.add.card}
        labels={{ right: 'Swap', left: 'Keep', up: 'Add, cut later' }}
        onUndo={undo}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => pair && (dir === 'right' ? acceptUpgrade(cutName, pair.add.card.name) : dir === 'up' ? addCard(pair.add.card.name, 'swap') : rejectUpgrade(pair.cut.card.name, pair.add.card.name))}
        overlay={loading ? <Loader progress={loadProgress} what="upgrade feed" onRetry={() => void useStore.getState().openDeck()} /> : <div className="empty-note">No more swaps for this focus.</div>}
      />
      <div className="swipe-buttons">
        <Cap label="Keep"><button className="round" onClick={() => swipeVia('left')} disabled={!pair} title="Keep your card, skip this swap">✕</button></Cap>
        <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo" title="Undo last action">↺</button></Cap>
        <Cap label="Add only"><button className="round small" onClick={() => swipeVia('up')} disabled={!pair} aria-label="Add, cut later" title="Add now, choose a cut later">＋</button></Cap>
        <Cap label="Swap"><button className="round yes" onClick={() => swipeVia('right')} disabled={!pair} title="Swap: cut the card above, add this one">✓</button></Cap>
      </div>
      <KeyHint left="Keep" right="Swap" up="Add, Cut Later" maybe={false} />
      {deck.history.some((h) => (h.kind === 'upgradePair' && h.accepted) || h.kind === 'finish') && <CopyExport compact />}
      {finish && <Lazy quiet><FinishSheet onClose={() => setFinish(false)} /></Lazy>}
      {drawer && pair && (
        <div className="drawer-backdrop" onClick={() => setDrawer(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h3>Cut what for {pair.add.card.name}?</h3>
              <button className="link" onClick={() => setDrawer(false)} aria-label="Close">✕</button>
            </div>
            <button className="btn ghost wide" onClick={() => { setDrawer(false); setPicker(true); }}>Pick from the Whole Deck…</button>
            <div className="drawer-grid">
              {[pair.cut, ...pair.alts].slice(0, tuning.upgrade.cutOptions + 1).map((a) => (
                <button key={a.card.name} className={'drawer-card' + (a.card.name === cutName ? ' on' : '')}
                  onClick={() => { pick(a.card.name); setDrawer(false); }}>
                  <CardImage card={a.card} />
                  <span className="small">{a.card.name === pair.cut.card.name ? 'Suggested' : a.roles.some((r) => pair.add.roles.includes(r)) ? 'Same role' : 'Weak fit'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {picker && pair && <CutPicker addCard={pair.add.card} onPick={(n) => { pick(n); setPicker(false); }} onClose={() => setPicker(false)} />}
      {review && stats && (
        <CutPicker need={stats.size - 100}
          suggested={rankCuts(goal, pool, { deck, stats, baseline, settings }).cuts.map((c) => c.card.name).slice(0, Math.max(6, (stats.size - 100) * 2))}
          onCut={(names) => { names.forEach((n) => removeCard(n)); setReview(false); }} onClose={() => setReview(false)} />
      )}
      {details && pair && (
        <Sheet side onClose={() => setDetails(false)}>
          <CardDetails card={pair.add.card} scored={pair.add} />
          <h5>Replacing</h5>
          {cutCard && <CardDetails card={cutCard} scored={cutName === pair.cut.card.name ? pair.cut : undefined} />}
        </Sheet>
      )}
    </div>
  );
}

/** Focus pill (like spice): what the swaps aim for. Best Swaps unless you pick another. */
function FocusControl({ goal, onChange }: { goal: string; onChange: (k: string) => void }) {
  const [open, setOpen] = useState(false);
  useBack(open, () => setOpen(false));
  return (
    <div className="spice">
      <button className={'spice-btn' + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-label={`Focus: ${tuning.upgradeGoals[goal].label}. Tap to change.`}>
        <Icon name="target" size={16} /><span>{tuning.upgradeGoals[goal].label}</span>
      </button>
      {open && (
        <>
          <div className="spice-scrim" onClick={() => setOpen(false)} />
          <div className="spice-pop focus-pop">
            <div className="spice-title">Focus</div>
            {Object.entries(tuning.upgradeGoals).map(([k, g]) => (
              <button key={k} className={'focus-opt' + (goal === k ? ' on' : '')} onClick={() => { onChange(k); setOpen(false); }}>
                <b>{g.label}</b><span className="muted small">{g.blurb}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Every card in the deck, grouped by role, searchable: pick what to cut. */
export function CutPicker({ addCard, onPick, need = 0, suggested = [], onCut, onClose, lands, singles }: {
  addCard?: Card; onPick?: (name: string) => void; need?: number; suggested?: string[]; onCut?: (names: string[]) => void; onClose: () => void; lands?: boolean;
  singles?: boolean; // one-copy cards only, for a one-for-one swap
}) {
  const [marked, setMarked] = useState<string[]>([]);
  const multi = !!onCut;
  const tap = (name: string) => {
    if (!multi) return onPick?.(name);
    setMarked(marked.includes(name) ? marked.filter((n) => n !== name) : [...marked, name]);
  };
  const { deck } = useStats();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'role' | 'mv' | 'color' | 'type'>('role');
  if (!deck) return null;
  const cards = deck.cards
    .filter((c) => c.board === 'main' && !deck.commanders.includes(c.name) && (!singles || c.qty === 1))
    .map((c) => cached(c.name))
    .filter((c): c is Card => !!c && (lands || !c.isLand))
    .filter((c) => !fold(q) || fold(c.name).includes(fold(q)));
  const addRoles = addCard ? rolesOf(addCard) : [];
  const typeOf = (c: Card) => (c.typeLine.split(' // ')[0].match(/Creature|Planeswalker|Battle|Artifact|Enchantment|Instant|Sorcery|Land/)?.[0] || 'Other');
  const COLOR_NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  const label = (c: Card): string => {
    if (sort === 'mv') return `${Math.min(c.mv, 7)}${c.mv >= 7 ? '+' : ''} mana`;
    if (sort === 'color') return c.colors.length === 0 ? 'Colorless' : c.colors.length > 1 ? 'Multicolor' : COLOR_NAMES[c.colors[0]];
    if (sort === 'type') return typeOf(c) + 's';
    const r = rolesOf(c)[0];
    return r ? tuning.roles.find((x) => x.key === r)?.label || 'Other' : typeOf(c) + 's';
  };
  const groups = new Map<string, Card[]>();
  for (const c of cards.sort((a, b) => a.name.localeCompare(b.name))) {
    const g = label(c);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(c);
  }
  const addRoleLabels = addRoles.map((r) => tuning.roles.find((x) => x.key === r)?.label);
  const same = (g: string) => !!addCard && (sort === 'role' ? addRoleLabels.includes(g) : g === label(addCard));
  const ORDERS: Record<string, string[]> = {
    color: ['White', 'Blue', 'Black', 'Red', 'Green', 'Multicolor', 'Colorless'],
    type: ['Creatures', 'Planeswalkers', 'Battles', 'Artifacts', 'Enchantments', 'Instants', 'Sorcerys', 'Lands', 'Others'],
  };
  const rank = (g: string) => (sort === 'mv' ? parseInt(g) : ORDERS[sort]?.indexOf(g) ?? 0);
  const order = [...groups.keys()].sort((a, b) =>
    sort === 'role' ? Number(!same(a)) - Number(!same(b)) || a.localeCompare(b) : rank(a) - rank(b) || a.localeCompare(b));
  const row = (c: Card) => (
    <button key={c.name} className={'picker-row' + (marked.includes(c.name) ? ' marked' : '')} onClick={() => tap(c.name)}>
      <CardImage card={c} className="thumb" zoom />
      <span>{c.name}<br /><span className="muted small">{c.typeLine.split(' // ')[0]}</span></span>
      {multi && <span className="mark">{marked.includes(c.name) ? '✂' : ''}</span>}
    </button>
  );
  return (
    <Sheet onClose={onClose} title={addCard ? `Cut what for ${addCard.name}?` : need ? `Cut ${need} card${need > 1 ? 's' : ''} to get to 100` : 'Pick your cuts'}>
      {multi && (
        <div className="sheet-actions sticky">
          <button className="btn wide" disabled={!marked.length} onClick={() => onCut!(marked)}>
            Cut {marked.length || ''} Card{marked.length === 1 ? '' : 's'}{need && marked.length && marked.length !== need ? ` (${need} needed)` : ''}
          </button>
        </div>
      )}
      {!q.trim() && suggested.length > 0 && (
        <section>
          <h5>Suggested Cuts <span className="muted">{need ? 'Weakest for your goal' : 'Weakest in the deck'}</span></h5>
          {suggested.map((n) => cached(n)).filter((c): c is Card => !!c).map((c) => row(c))}
        </section>
      )}
      <input className="input" autoFocus placeholder="Search your deck" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <span className="muted small">Group by</span>
        {([['role', 'Role'], ['mv', 'Mana value'], ['color', 'Color'], ['type', 'Type']] as const).map(([k, l]) => (
          <button key={k} className={'chip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{l}</button>
        ))}
      </div>
      {order.map((g) => (
        <section key={g}>
          <h5>{g === 'Sorcerys' ? 'Sorceries' : g}{same(g) ? (sort === 'role' ? ' · same role' : ' · like the new card') : ''} <span className="muted">{groups.get(g)!.length}</span></h5>
          {groups.get(g)!.map((c) => row(c))}
        </section>
      ))}
      {!cards.length && <div className="muted">No cards match.</div>}
    </Sheet>
  );
}
