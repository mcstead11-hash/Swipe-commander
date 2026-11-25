import { useLayoutEffect, useRef, useState } from 'react';

const ROW = 46; // px per row

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/**
 * A slot-machine reel. While `waiting`, it loops through decoys; when `spinId`
 * changes with a value, it decelerates and lands on that value.
 */
export function Reel({ label, value, decoys, spinId, waiting, duration, length, onTap, onLanded }: {
  label: string; value: string; decoys: string[]; spinId: number; waiting: boolean;
  duration: number; length: number; onTap?: () => void; onLanded?: () => void;
}) {
  const [strip, setStrip] = useState<string[]>(['', value, '']);
  const [y, setY] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [landed, setLanded] = useState(true);
  const prevValue = useRef(value);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    if (waiting || !value) return;
    // Build a strip: what was showing, a run of decoys, then the result. Pad so a row sits above and below.
    const pool = decoys.filter((d) => d !== value);
    const run: string[] = [];
    while (run.length < length && pool.length) run.push(...shuffle(pool));
    const s = ['', prevValue.current || '', ...run.slice(0, length), value, ''];
    prevValue.current = value;
    setStrip(s);
    setAnimate(false);
    setY(0);
    setLanded(false);
    const end = -(s.length - 3) * ROW;
    const r1 = requestAnimationFrame(() => requestAnimationFrame(() => { setAnimate(true); setY(end); }));
    return () => cancelAnimationFrame(r1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinId, waiting]);

  const ms = reduced ? 150 : duration;
  return (
    <button className={'reel' + (landed && !waiting ? ' landed' : '')} onClick={onTap} aria-label={`Spin ${label}`}>
      <span className="reel-label">{label}</span>
      <div className="reel-window" style={{ height: ROW * 3 }}>
        {waiting ? (
          <div className="reel-strip looping">
            {[...decoys, ...decoys].map((d, i) => <div key={i} className="reel-row" style={{ height: ROW }}>{d}</div>)}
          </div>
        ) : (
          <div className="reel-strip" style={{ transform: `translateY(${y}px)`, transition: animate ? `transform ${ms}ms cubic-bezier(.12,.75,.18,1)` : 'none' }}
            onTransitionEnd={() => { setLanded(true); onLanded?.(); }}>
            {strip.map((d, i) => <div key={i} className={'reel-row' + (i === strip.length - 2 ? ' result' : '')} style={{ height: ROW }}>{d}</div>)}
          </div>
        )}
        <div className="reel-mark" style={{ top: ROW, height: ROW }} />
      </div>
    </button>
  );
}
