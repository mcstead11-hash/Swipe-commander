import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';

const N = 12; // segments on the wheel
const SEG = 360 / N;

const shorten = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
/**
 * A slice label as one or two lines of at most n characters: long names (e.g. "Hakoda, Selfless Commander")
 * break at a space onto a second line instead of being cut short; only a label too long for two lines is shortened.
 */
export function labelLines(s: string, n: number): string[] {
  if (s.length <= n) return [s];
  const words = s.split(' ');
  let first = '';
  while (words.length && (first ? first.length + 1 : 0) + words[0].length <= n) first += (first ? ' ' : '') + words.shift();
  if (!first) return [shorten(s, n)]; // one very long word: no good break
  return [first, shorten(words.join(' '), n)];
}
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);
/** Every spin travels about this far (degrees) in tuning.challenge.wheel.spinMs. */
const travel = () => 360 * tuning.challenge.wheel.turns;
/** easeOut's starting speed, in degrees per ms. Free-spinning at it hands off to the landing without a jolt. */
const spinSpeed = () => (4 * travel()) / tuning.challenge.wheel.spinMs;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/**
 * A big prize wheel peeking in from one side of the screen. The pointer sits
 * on the inner edge; `spinId` changes spin it (free-spinning while `waiting`)
 * and it eases out to land `value` under the pointer, ticking past each segment.
 */
export function Wheel({ side, label, value, decoys, spinId, waiting, onSpin, onLanded, onPick, className = '', small = false, canSpin = true }: {
  side: 'left' | 'right'; label: string; value: string; decoys: string[]; spinId: number; waiting: boolean;
  onSpin: () => void; onLanded?: () => void;
  /** Dragged (not spun) onto an option. */
  onPick?: (value: string) => void;
  /** Extra classes on the wrapper (e.g. stacking/pop-out state). */
  className?: string;
  /** A smaller wheel (the partner wheel); fits fewer characters. */
  small?: boolean;
  /** False disables the reroll button (e.g. only one legal option). */
  canSpin?: boolean;
}) {
  const pointer = side === 'left' ? 0 : 180; // degrees, SVG frame (0 = pointing right)
  const [items, setItems] = useState<string[]>(() => fill(decoys, value));
  const [angle, setAngle] = useState(() => pointer - SEG / 2); // segment 0 starts under the pointer
  const [landed, setLanded] = useState(true);
  const [tick, setTick] = useState(0);
  const ang = useRef(angle);
  const raf = useRef(0);
  const lastSeg = useRef(0);
  const animating = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ prev: number; t: number; vel: number; moved: number } | null>(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const setA = (a: number) => {
    ang.current = a;
    setAngle(a);
    const seg = Math.floor(mod(pointer - a, 360) / SEG);
    if (seg !== lastSeg.current) { lastSeg.current = seg; setTick((t) => t + 1); }
  };
  const under = () => Math.floor(mod(pointer - ang.current, 360) / SEG);

  // Free-spin while waiting for a result.
  useEffect(() => {
    if (!waiting) return;
    setLanded(false);
    let prev = performance.now();
    const step = (now: number) => {
      setA(ang.current + (now - prev) * spinSpeed());
      prev = now;
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  // Land on the value.
  useEffect(() => {
    if (waiting || !value || spinId === 0) return;
    cancelAnimationFrame(raf.current);
    setLanded(false);
    // Put the value on a segment near the one opposite the pointer (off screen), so labels never change in view.
    // Of those, pick the one that makes this spin's distance closest to the standard travel, so every wheel
    // spins at the same speed and lands together.
    const a0 = ang.current;
    const ms = reduced ? 150 : tuning.challenge.wheel.spinMs;
    const want = reduced ? 0 : travel();
    const opposite = (under() + N / 2) % N;
    let k = opposite, a1 = 0, best = Infinity;
    for (const off of [0, -1, 1, -2, 2]) {
      const seg = mod(opposite + off, N);
      // Segment seg's centre sits at a + seg*SEG + SEG/2; land it on the pointer.
      const base = pointer - seg * SEG - SEG / 2;
      const dist = want + mod(base - (a0 + want) + 180, 360) - 180; // nearest landing to the standard travel
      const end = a0 + dist;
      if (Math.abs(end - a0 - want) < best) { best = Math.abs(end - a0 - want); k = seg; a1 = end; }
    }
    if (reduced) a1 = a0 + mod(pointer - k * SEG - SEG / 2 - a0, 360);
    setItems((it) => place(it, k, value, decoys));
    const t0 = performance.now();
    animating.current = true;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      setA(a0 + (a1 - a0) * easeOut(t));
      if (t < 1) raf.current = requestAnimationFrame(step);
      else { animating.current = false; setLanded(true); onLanded?.(); }
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinId, waiting]);

  // Drag the wheel by hand: a slow drag snaps to the nearest option (cheating!), a fast flick spins for real.
  const pointerAngle = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  const onDown = (e: React.PointerEvent) => {
    if (waiting || animating.current || !onPick) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    cancelAnimationFrame(raf.current);
    drag.current = { prev: pointerAngle(e), t: performance.now(), vel: 0, moved: 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const a = pointerAngle(e), now = performance.now();
    const delta = mod(a - d.prev + 180, 360) - 180;
    const dt = Math.max(1, now - d.t);
    d.vel = 0.6 * (delta / dt) + 0.4 * d.vel;
    d.moved += Math.abs(delta);
    d.prev = a; d.t = now;
    setLanded(false);
    setA(ang.current + delta);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved < 3) { setLanded(true); return; }
    if (Math.abs(d.vel) > tuning.challenge.wheel.flickSpeed) return onSpin(); // a real spin
    const seg = under();
    const a0 = ang.current;
    const target = pointer - seg * SEG - SEG / 2;
    const a1 = a0 + (mod(target - a0 + 180, 360) - 180);
    const t0 = performance.now();
    animating.current = true;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 220);
      setA(a0 + (a1 - a0) * easeOut(t));
      if (t < 1) raf.current = requestAnimationFrame(step);
      else { animating.current = false; setLanded(true); if (items[seg]) onPick?.(items[seg]); }
    };
    raf.current = requestAnimationFrame(step);
  };

  const R = 100;
  // How many characters fit in the visible slice of the wheel (mirrors the CSS sizes).
  const [maxChars, setMaxChars] = useState(26);
  useEffect(() => {
    const calc = () => {
      const d = Math.min(window.innerHeight * 0.64, 560);
      const narrow = window.innerWidth < 700;
      const peek = Math.min(300, Math.max(narrow ? 118 : 96, window.innerWidth * (narrow ? 0.3 : 0.24)));
      const k = small ? tuning.challenge.partnerWheel.scale : 1;
      const units = (100 * peek * (small ? 0.94 : 1)) / ((d * k) / 2) - 9; // in the wheel's own SVG units
      const font = small ? (narrow ? 4.8 : 5.6) : narrow ? 4.2 : 5.2; // mirrors .wheel-text sizes
      setMaxChars(Math.max(8, Math.min(28, Math.floor(units / (font * 0.56)))));
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const win = landed ? under() : -1;
  return (
    <div className={'wheel ' + side + (small ? ' small' : '') + (landed ? ' landed' : '') + (className ? ' ' + className : '')}>
      <svg ref={svgRef} viewBox="-100 -100 200 200" className="wheel-svg" aria-hidden
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <g transform={`rotate(${angle})`}>
          {items.map((t, i) => {
            const a0 = (i * SEG * Math.PI) / 180, a1 = ((i + 1) * SEG * Math.PI) / 180;
            const path = `M0 0 L${R * Math.cos(a0)} ${R * Math.sin(a0)} A${R} ${R} 0 0 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)} Z`;
            const mid = i * SEG + SEG / 2;
            return (
              <g key={i}>
                <path d={path} className={'wheel-seg' + (i % 2 ? ' alt' : '') + (i === win ? ' win' : '')} />
                <text transform={`rotate(${mid}) translate(${R * 0.93} 0)${side === 'right' ? ' rotate(180)' : ''}`}
                  textAnchor={side === 'right' ? 'start' : 'end'} dominantBaseline="middle" className="wheel-text">
                  {labelLines(t, maxChars).map((line, j, all) => (
                    <tspan key={j} x={0} y={`${(j - (all.length - 1) / 2) * 1.15}em`}>{line}</tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </g>
        <circle r={R - 0.6} className="wheel-rim" />
        <circle r={14} className="wheel-hub" />
      </svg>
      <div key={tick} className="wheel-pointer" />
      <button className="wheel-btn" onClick={onSpin} disabled={waiting || !canSpin} aria-label={`Spin ${label}`} title={`Reroll the ${label.toLowerCase()}`}>
        <span>↻</span>{label}
      </button>
    </div>
  );
}

/** Labels compare loosely, so "Dragons" and "dragons " count as the same slice. */
const norm = (s: string) => s.trim().toLowerCase();

/** Decoys with blanks, the value and same-label repeats removed. */
function uniquePool(decoys: string[], value: string): string[] {
  const seen = new Set([norm(value)]);
  const out: string[] = [];
  for (const d of decoys) {
    if (!d || seen.has(norm(d))) continue;
    seen.add(norm(d));
    out.push(d);
  }
  return out;
}

/**
 * The wheel's slices: `value` first, then decoys. Every slice is different
 * while there are enough decoys; only a tiny pool (e.g. Partner with) repeats.
 */
export function fill(decoys: string[], value: string, n = N): string[] {
  const pool = uniquePool(decoys, value);
  // With nothing else to show (e.g. Partner with), every slot carries the one legal option.
  if (!pool.length && value) pool.push(value);
  const out = [value || pool[0] || ''];
  // Shuffle the order a little (stride 7 when it visits every decoy) so neighbours vary between wheels.
  const step = pool.length > 1 && gcd(7, pool.length) === 1 ? 7 : 1;
  for (let i = 1; i < n; i++) out.push(pool.length ? pool[(i * step) % pool.length] : '');
  return out;
}

/**
 * Puts `value` on slice k. Any other slice already showing the same label is
 * swapped for a decoy that isn't on the wheel, so a value never shows twice.
 */
export function place(items: string[], k: number, value: string, decoys: string[]): string[] {
  const next = [...items];
  next[k] = value;
  const spare = uniquePool(decoys, value).filter((d) => !next.some((t) => norm(t) === norm(d)));
  for (let i = 0; i < next.length; i++) {
    if (i === k || norm(next[i]) !== norm(value)) continue;
    const swap = spare.shift();
    if (swap !== undefined) next[i] = swap;
  }
  return next;
}

function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a; }
