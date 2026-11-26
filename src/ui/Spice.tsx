import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import { spiceLevel } from '../engine/score';

/** Small chili pill at the top of the swipe screen; tap for a 1-5 slider. */
export function SpiceControl() {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const [open, setOpen] = useState(false);
  if (!deck) return null;
  const level = spiceLevel(deck);
  return (
    <div className="spice">
      <button className={'spice-btn' + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-label={`Spice level ${level}`} title={`Spice ${level} of 5: how deep the suggestions go. Tap to change.`}>
        <span>🌶</span><b>{level}</b><span className="muted">Spice</span>
      </button>
      {open && (
        <>
          <div className="spice-scrim" onClick={() => setOpen(false)} />
          <div className="spice-pop">
            <div className="spice-head"><b>Spice {level}</b><span className="muted small">{tuning.spice.levels[level].label}</span></div>
            <input type="range" min={1} max={5} step={1} value={level} onChange={(e) => updateDeck({ spice: Number(e.target.value) })} />
            <div className="spice-ends muted small"><span>Consensus</span><span>Deep cuts</span></div>
          </div>
        </>
      )}
    </div>
  );
}
