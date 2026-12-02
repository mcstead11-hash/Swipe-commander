import { useEffect, useRef, useState } from 'react';

const LINES = ['Shuffling the library…', 'Scrying the top cards…', 'Tapping for mana…', 'Consulting the oracle text…', 'Searching for a basic land…', 'Drawing seven…'];
const COLORS = ['w', 'u', 'b', 'r', 'g'];

/**
 * Full-area loading state: five mana-colored cards fan out and shuffle back.
 * Pass `progress` (0..1, from real load steps) to show a thin ember bar; it only ever moves forward.
 */
export function Loader({ text, full, progress }: { text?: string; full?: boolean; progress?: number }) {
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
      {progress != null && (
        <div className="loader-progress" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="loader-progress-fill" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
      )}
    </div>
  );
}
