import { useEffect, useState } from 'react';

const LINES = ['Shuffling the library…', 'Scrying the top cards…', 'Tapping for mana…', 'Consulting the oracle text…', 'Searching for a basic land…', 'Drawing seven…'];
const COLORS = ['w', 'u', 'b', 'r', 'g'];

/** Full-area loading state: five mana-colored cards fan out and shuffle back. */
export function Loader({ text, full }: { text?: string; full?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <div className={'loader' + (full ? ' full' : '')} role="status" aria-live="polite">
      <div className="loader-fan">
        {COLORS.map((c, k) => (
          <div key={c} className={`loader-card c-${c}`} style={{ ['--k' as string]: k - 2 }}>
            <span className="loader-pip" />
          </div>
        ))}
      </div>
      <div className="loader-text">{LINES[i % LINES.length]}</div>
      {text && <div className="muted small">{text}</div>}
    </div>
  );
}
