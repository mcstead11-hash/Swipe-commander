import { useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { upgradePairs } from '../engine/upgrade';
import { useStats } from './hooks';
import { CardImage, swipeVia } from './SwipeStack';
import { SwipeStack } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { FinishSheet } from './Finish';
import { UpgradeGoalText } from './Setup';

/** Swipe through cut/add pairs for the deck's upgrade goal. */
export function UpgradeView() {
  const { deck, stats } = useStats();
  const { pool, poolCards, baseline, settings, identity, upgradeDismissed, acceptUpgrade, rejectUpgrade, undo, updateDeck, loading } = useStore();
  const [details, setDetails] = useState(false);
  const [finish, setFinish] = useState(false);
  const goal = deck?.upgradeGoal || 'powerUp';
  const pairs = useMemo(
    () => (deck && stats ? upgradePairs(goal, pool, poolCards, { deck, stats, baseline, settings }, identity, upgradeDismissed, 5) : []),
    [deck, stats, pool, poolCards, baseline, settings, identity, upgradeDismissed, goal],
  );
  if (!deck) return null;
  const pair = pairs[0];
  return (
    <div className="swipe-view">
      <div className="chips center">
        {Object.entries(tuning.upgradeGoals).map(([k, g]) => (
          <button key={k} className={'chip' + (goal === k ? ' on' : '')} onClick={() => updateDeck({ upgradeGoal: k })}>{g.label}</button>
        ))}
      </div>
      {goal === 'custom' && <UpgradeGoalText />}
      {stats && stats.size < 100 && (
        <button className="finish-banner" onClick={() => setFinish(true)}>{stats.size}/100 · ✨ Finish my deck</button>
      )}
      {pair && (
        <div className="cut-strip">
          <span className="muted small">Cut</span>
          <CardImage card={pair.cut.card} className="mini" />
          <span className="small">{pair.cut.card.name}<br /><span className="muted">{pair.note}</span></span>
        </div>
      )}
      <SwipeStack
        card={pair?.add.card}
        allowUp={false}
        labels={{ right: 'Swap', left: 'Keep' }}
        onTap={() => setDetails(true)}
        onSwipe={(dir) => pair && (dir === 'right' ? acceptUpgrade(pair.cut.card.name, pair.add.card.name) : rejectUpgrade(pair.cut.card.name, pair.add.card.name))}
        overlay={<div className="empty-note">{loading || 'No more swaps for this goal. Try another goal, or the Swipe tab.'}</div>}
      />
      <div className="swipe-buttons">
        <button className="round small" onClick={undo} aria-label="Undo">↺</button>
        <button className="round" onClick={() => swipeVia('left')} disabled={!pair}>✕</button>
        <button className="round yes" onClick={() => swipeVia('right')} disabled={!pair}>✓</button>
      </div>
      {finish && <FinishSheet onClose={() => setFinish(false)} />}
      {details && pair && (
        <Sheet onClose={() => setDetails(false)}>
          <CardDetails card={pair.add.card} scored={pair.add} />
          <h5>Replacing</h5>
          <CardDetails card={pair.cut.card} scored={pair.cut} />
        </Sheet>
      )}
    </div>
  );
}
