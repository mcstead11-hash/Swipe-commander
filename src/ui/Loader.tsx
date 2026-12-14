import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { reportError } from '../engine/errorLog';

const LINES = ['Shuffling the library…', 'Scrying the top cards…', 'Tapping for mana…', 'Consulting the oracle text…', 'Searching for a basic land…', 'Drawing seven…'];
const COLORS = ['w', 'u', 'b', 'r', 'g'];

/**
 * Full-area loading state: five mana-colored cards fan out and shuffle back.
 * Pass `progress` (0..1, from real load steps) to show a thin ember bar; it only ever moves forward.
 * Still showing after tuning.network.stuckAfterMs, it offers Retry (`onRetry`, or a page reload) and
 * logs the hang (engine/errorLog.ts), so no load can spin forever with no way out.
 */
export function Loader({ text, full, progress, onRetry, what }: { text?: string; full?: boolean; progress?: number; onRetry?: () => void; what?: string }) {
  const [stuck, again] = useStuck(what || text || 'loader', progress);
  const [i, setI] = useState(0);
  const high = useRef(0);
  if (progress != null) high.current = Math.max(high.current, Math.min(1, Math.max(0, progress)));
  const pct = Math.round(high.current * 100);
  const [order, setOrder] = useState(COLORS); // back to front
  const [moved, setMoved] = useState('');
  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 1800);
    // Shuffle: pull a card from the back half and slide it onto the front of the fan.
    const s = setInterval(() => setOrder((o) => {
      const from = Math.floor(Math.random() * (o.length - 1));
      const c = o[from];
      setMoved(c);
      return [...o.slice(0, from), ...o.slice(from + 1), c];
    }), 900);
    return () => { clearInterval(t); clearInterval(s); };
  }, []);
  return (
    <div className={'loader' + (full ? ' full' : '')} role="status" aria-live="polite">
      <div className="loader-fan">
        {COLORS.map((c) => {
          const k = order.indexOf(c);
          return (
          <div key={c} className={`loader-card c-${c}` + (moved === c ? ' pulled' : '')} style={{ ['--k' as string]: k - 2, zIndex: k }}>
            <span className="loader-pip" />
          </div>
          );
        })}
      </div>
      <div className="loader-text">{LINES[i % LINES.length]}</div>
      {text && <div className="muted small">{text}</div>}
      {stuck && (
        <div className="loader-stuck">
          <span className="muted small">{typeof navigator !== 'undefined' && navigator.onLine === false ? "You're offline." : 'This is taking longer than usual.'}</span>
          <button className="btn small" onClick={() => { if (!onRetry) return location.reload(); again(); onRetry(); }}>Retry</button>
        </div>
      )}
      {progress != null && (
        <div className="loader-progress" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="loader-progress-fill" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
      )}
    </div>
  );
}

/**
 * True once a loader has been up for tuning.network.stuckAfterMs. Reports the hang once, with how far
 * the progress bar got. Starts over when the loader is shown again (a Retry remounts or resets it).
 */
export function useStuck(what: string, progress?: number, ms = tuning.network.stuckAfterMs): [boolean, () => void] {
  const [stuck, setStuck] = useState(false);
  const [round, setRound] = useState(0);
  const last = useRef(progress);
  last.current = progress;
  useEffect(() => {
    if (!(ms > 0)) return;
    const t = setTimeout(() => {
      setStuck(true);
      reportError('stuck', `Still loading after ${Math.round(ms / 1000)}s: ${what}`, { data: last.current != null ? { progress: Math.round(last.current * 100) } : undefined });
    }, ms);
    return () => clearTimeout(t);
  }, [what, ms, round]);
  return [stuck, () => { setStuck(false); setRound((r) => r + 1); }];
}
