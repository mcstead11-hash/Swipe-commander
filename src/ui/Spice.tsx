import { useBack } from './back';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { spiceLevel } from '../engine/score';
import { adminOn } from '../engine/steerLog';
import { useStats } from './hooks';
import { BudgetTracker } from './Budget';
import { SteerLogSheet } from './SteerLog';

const LEVELS = [1, 2, 3, 4, 5];
/** Flaming (5) gets a flame; the rest are chilies. */
const icon = (n: number) => (n === 5 ? '🔥' : '🌶');

/** Five tappable chilies (1-5), the level's name and a plain line on what it does to picks. */
export function SpiceSteps({ level, onChange }: { level: number; onChange: (n: number) => void }) {
  const info = tuning.spice.levels[level];
  return (
    <div className="spice-steps">
      <div className="spice-row" role="radiogroup" aria-label="Spice level">
        {LEVELS.map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={n === level}
            aria-label={`${tuning.spice.levels[n].label} (${n} of 5)`}
            className={'spice-step heat-' + n + (n <= level ? ' lit' : '') + (n === level ? ' cur' : '')}
            onClick={() => onChange(n)}
          ><span className={'spice-ico' + (n <= level ? ' heat-' + n : '')}>{icon(n)}</span></button>
        ))}
      </div>
      <div className="spice-name">{info.label}</div>
      <div className="spice-blurb">{info.blurb}</div>
    </div>
  );
}

/**
 * The pepper at the top of the swipe screen; tap to pick how adventurous the suggestions are. Its popover also holds the
 * budget tracker (budget decks) and the admin steering log. It hangs off the page, not the top bar: the bar's blur would
 * trap anything fixed inside it.
 */
export function SpiceControl() {
  const deck = useDeck();
  const { stats } = useStats();
  const updateDeck = useStore((s) => s.updateDeck);
  const [at, setAt] = useState<{ top: number; right: number }>();
  const [log, setLog] = useState(false);
  const [note, setNote] = useState(false);
  const open = !!at;
  const close = () => setAt(undefined);
  useBack(open, close);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!deck) return null;
  const level = spiceLevel(deck);
  const pick = (n: number) => {
    if (n === level) return;
    updateDeck({ spice: n });
    setNote(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(false), 2200);
  };
  const toggle = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setAt(open ? undefined : { top: r.bottom + 6, right: Math.max(8, document.documentElement.clientWidth - r.right) });
  };
  return (
    <>
      <button className={'link spice-icon' + (open ? ' on' : '')} onClick={(e) => toggle(e.currentTarget)} aria-expanded={open}
        aria-label={`Spice: ${tuning.spice.levels[level].label}. Tap to change.`} title={`Spice: ${tuning.spice.levels[level].label}`}>
        <span aria-hidden className={'spice-ico heat-' + level}>{icon(level)}</span>
      </button>
      {at && createPortal(
        <>
          <div className="spice-scrim" onClick={close} />
          <div className="spice-pop hung" style={at}>
            <div className="spice-title">Spice</div>
            <div className="muted small">How adventurous your suggestions are</div>
            <SpiceSteps level={level} onChange={pick} />
            <div className={'spice-note' + (note ? ' show' : '')} aria-live="polite">{note ? 'Feed reshuffled' : ''}</div>
            {deck.budgetDeck && stats ? <div className="spice-more budget-pop"><div className="spice-title">Budget</div><BudgetTracker deck={deck} stats={stats} /></div> : null}
            {adminOn() && <button className="log-pill" onClick={() => { close(); setLog(true); }} title="Steering log (admin)">🛠 Log</button>}
          </div>
        </>, document.body)}
      {log && createPortal(<SteerLogSheet deckId={deck.id} onClose={() => setLog(false)} />, document.body)}
    </>
  );
}
