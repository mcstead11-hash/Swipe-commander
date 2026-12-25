import { useBack } from './back';
import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { spiceLevel } from '../engine/score';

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

/** Small chili pill at the top of the swipe screen; tap to pick how adventurous the suggestions are. */
export function SpiceControl() {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(false);
  useBack(open, () => setOpen(false));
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
  return (
    <div className="spice">
      <button className={'spice-btn' + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-label={`Spice: ${tuning.spice.levels[level].label}. Tap to change.`}>
        <span aria-hidden className={'spice-ico heat-' + level}>{icon(level)}</span>
        <span>{tuning.spice.levels[level].label}</span>
      </button>
      {open && (
        <>
          <div className="spice-scrim" onClick={() => setOpen(false)} />
          <div className="spice-pop">
            <div className="spice-title">Spice</div>
            <div className="muted small">How adventurous your suggestions are</div>
            <SpiceSteps level={level} onChange={pick} />
            <div className={'spice-note' + (note ? ' show' : '')} aria-live="polite">{note ? 'Feed reshuffled' : ''}</div>
          </div>
        </>
      )}
    </div>
  );
}
