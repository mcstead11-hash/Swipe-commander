import { useEffect, useState } from 'react';

const LINES = ['Shuffling the library…', 'Scrying the top cards…', 'Tapping for mana…', 'Consulting the oracle text…', 'Searching for a basic land…', 'Drawing seven…'];
const COLORS = ['w', 'u', 'b', 'r', 'g'];

/** Full-area loading state: five mana-colored cards fan out and shuffle back. */
export function Loader({ text, full }: { text?: string; full?: boolean }) {
  const [i, setI] = useState(0);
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
    </div>
  );
}
