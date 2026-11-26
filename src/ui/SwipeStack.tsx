import { useEffect, useRef, useState } from 'react';
import type { Card, SwipeDir } from '../data/types';
import { tuning } from '../config/tuning';

/**
 * The swipe card. Shows only the card image (plus a tiny bracket flag
 * when relevant). Tap opens details; swipe right/left/up.
 */
export function CardImage({ card, face = 0, className = '' }: { card: Card; face?: number; className?: string }) {
  const [shown, setShown] = useState(face);
  const boxRef = useRef<HTMLSpanElement>(null);
  const busy = useRef(false);
  useEffect(() => { setShown(face); }, [card.name, face]);
  // Warm the cache for the other face so the turn never shows a blank card.
  useEffect(() => { card.images.slice(1).forEach((u) => { new Image().src = u; }); }, [card.images]);
  const src = card.images[shown] || card.images[0];
  if (!src) return (
    <div className={'card-img card-fallback ' + className}>
      <b>{card.name}</b>
      <span>{card.manaCost}</span>
      <i>{card.typeLine}</i>
      <p>{card.oracle}</p>
    </div>
  );
  const img = <img className={card.images.length > 1 ? 'face-img' : 'card-img ' + className} src={src} alt={card.name} draggable={false} />;
  if (card.images.length < 2) return img;

  // Double-faced: a little 3D card turn. Rotate edge-on, swap the face, rotate back.
  const flip = async (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (busy.current) return;
    busy.current = true;
    const el = boxRef.current;
    const next = (shown + 1) % card.images.length;
    const turn = (from: number, to: number, easing: string) =>
      el?.animate?.([{ transform: `perspective(900px) rotateY(${from}deg) scale(${from ? 0.96 : 1})` }, { transform: `perspective(900px) rotateY(${to}deg) scale(${to ? 0.96 : 1})` }], { duration: 170, easing }).finished;
    try { await turn(0, 90, 'ease-in'); } catch { /* no animation support */ }
    setShown(next);
    try { await turn(-90, 0, 'cubic-bezier(.2,1.4,.5,1)'); } catch { /* ignore */ }
    busy.current = false;
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <span ref={boxRef} className={'card-img card-flip ' + className}>
      {img}
      {!/\bmini\b/.test(className) && (
        <button className="flip-btn" onPointerDown={stop} onPointerUp={stop} onTouchStart={stop} onClick={flip} aria-label="Turn card over" title="Turn card over">⟲</button>
      )}
    </span>
  );
}

/** Small corner stamp for cards on the Commander Game Changers list. */
export function GcStamp({ small }: { small?: boolean }) {
  return <span className={'gc-stamp' + (small ? ' small' : '')} title="Game Changer: on the official Commander Game Changers list (counts toward your bracket)">GC</span>;
}

interface Props {
  card?: Card;
  upcoming?: Card[];
  flags?: string[];
  combo?: string;
  onSwipe: (dir: SwipeDir) => void;
  onTap: () => void;
  allowUp?: boolean;
  labels?: Partial<Record<SwipeDir, string>>;
  overlay?: React.ReactNode;
}

const THRESH = 90;
/** When the hammer lands, in ms (matches the .strike CSS timing). */
const STRIKE_MS = 150;

export function SwipeStack({ card, upcoming = [], flags = [], combo = '', onSwipe, onTap, allowUp = true, labels, overlay }: Props) {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [fly, setFly] = useState<SwipeDir | null>(null);
  const [hit, setHit] = useState(0);
  const start = useRef({ x: 0, y: 0, t: 0 });
  const stackRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setFly(null); setDrag({ x: 0, y: 0, active: false }); }, [card?.name]);

  // Preload the next few images
  useEffect(() => {
    for (const c of upcoming.slice(0, tuning.feed.lookahead)) for (const src of c.images.slice(0, 1)) new Image().src = src;
  }, [upcoming]);

  const pending = useRef(false);
  useEffect(() => { pending.current = false; }, [card?.name]);
  const commit = (dir: SwipeDir) => {
    if (pending.current) return; // one decision per card, even mid-animation
    pending.current = true;
    // Adding a card: a hammer strikes it on the anvil, sparks fly, then it flies into the deck.
    const strike = dir === 'right' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!strike) {
      if (navigator.vibrate) navigator.vibrate(8);
      setFly(dir);
      setTimeout(() => onSwipe(dir), 180);
      return;
    }
    setHit((h) => h + 1);
    setTimeout(() => {
      if (navigator.vibrate) navigator.vibrate(18);
      stackRef.current?.animate?.(
        [{ transform: 'translate(0,0)' }, { transform: 'translate(-3px,4px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'translate(-1px,1px)' }, { transform: 'translate(0,0)' }],
        { duration: 200, easing: 'ease-out' },
      );
      stackRef.current?.querySelector('.stack-card.top .card-frame')?.animate?.(
        [{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(.95,.93)', filter: 'brightness(1.6) sepia(.4)' }, { transform: 'scale(1)', filter: 'brightness(1)' }],
        { duration: 160, easing: 'ease-out' },
      );
      setTimeout(() => { setFly(dir); setTimeout(() => onSwipe(dir), 180); }, 110);
    }, STRIKE_MS);
  };

  // Expose button-triggered swipes
  useEffect(() => {
    const h = (e: Event) => commit((e as CustomEvent).detail as SwipeDir);
    window.addEventListener('sc-swipe', h);
    return () => window.removeEventListener('sc-swipe', h);
  });

  const strikeFx = hit > 0 && (
    <div key={hit} className="strike" aria-hidden>
      <svg className="hammer" viewBox="0 0 120 120">
        <defs>
          <linearGradient id="hm-head" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9aa1aa" /><stop offset="1" stop-color="#363a41" /></linearGradient>
          <linearGradient id="hm-handle" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a0673f" /><stop offset="1" stop-color="#5a3520" /></linearGradient>
        </defs>
        <rect x="42" y="29" width="72" height="12" rx="6" fill="url(#hm-handle)" />
        <path d="M10 14 Q10 8 16 8 L36 8 Q42 8 42 14 L44 56 Q44 62 38 62 L14 62 Q8 62 8 56 Z" fill="url(#hm-head)" /><path d="M14 8 L38 8 L35 2 L17 2 Z" fill="#6c727b" />
        <rect x="9" y="56" width="35" height="6" rx="3" fill="#ffb070" opacity=".55" />
      </svg>
      <span className="strike-flash" />
      {Array.from({ length: 14 }, (_, i) => <span key={i} className="strike-spark" style={{ ['--a' as string]: `${-160 + i * (140 / 13) + (i % 3) * 4}deg`, ['--d' as string]: `${90 + (i * 37) % 90}px` }} />)}
    </div>
  );

  if (!card) return <div className="stack empty">{overlay}{strikeFx}</div>;

  const dir: SwipeDir | null =
    drag.x > THRESH / 2 ? 'right' : drag.x < -THRESH / 2 ? 'left' : allowUp && drag.y < -THRESH / 2 && Math.abs(drag.y) > Math.abs(drag.x) ? 'up' : null;

  const flyTransform = fly === 'right' ? 'translate(140vw, 0) rotate(25deg)' : fly === 'left' ? 'translate(-140vw, 0) rotate(-25deg)' : fly === 'up' ? 'translate(0, -130vh)' : null;
  const transform = flyTransform || `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`;
  const L = { right: 'Add', left: 'Skip', up: 'Maybe', ...labels };

  const pull = (side: number) => Math.max(0, Math.min(1, (side * (fly === 'right' ? THRESH * 2 : fly === 'left' ? -THRESH * 2 : drag.x)) / THRESH));
  return (
    <div className="stack" ref={stackRef}>
      {strikeFx}
      <div className="edge-glow left" style={{ opacity: 0.3 + 0.5 * pull(-1) }} aria-hidden />
      <div className="edge-glow right" style={{ opacity: 0.3 + 0.5 * pull(1) }} aria-hidden />
      <div
        key={card.name}
        className={'stack-card top' + (drag.active ? ' dragging' : '')}
        style={{ transform }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          start.current = { x: e.clientX, y: e.clientY, t: Date.now() };
          setDrag({ x: 0, y: 0, active: true });
        }}
        onPointerMove={(e) => {
          if (!drag.active) return;
          setDrag({ x: e.clientX - start.current.x, y: Math.min(0, e.clientY - start.current.y) * (allowUp ? 1 : 0.2), active: true });
        }}
        onPointerUp={(e) => {
          const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
          const moved = Math.abs(dx) + Math.abs(dy);
          setDrag({ x: 0, y: 0, active: false });
          if (moved < 8 && Date.now() - start.current.t < 400) return onTap();
          if (dx > THRESH) commit('right');
          else if (dx < -THRESH) commit('left');
          else if (allowUp && dy < -THRESH && Math.abs(dy) > Math.abs(dx)) commit('up');
        }}
        onPointerCancel={() => setDrag({ x: 0, y: 0, active: false })}
      >
        <div className="card-frame">
          <CardImage card={card} />
          {card.gameChanger && <GcStamp />}
        </div>
        {(flags.length > 0 || combo) && (
          <div className="pills">
            {flags.length > 0 && <div className="flag-pill" title={flags.join(', ')}>⚠ {flags[0]}{flags.length > 1 ? ` +${flags.length - 1}` : ''}</div>}
            {combo && <div className="flag-pill combo-pill">{combo}</div>}
          </div>
        )}
        {dir && <div className={'swipe-label ' + dir}>{L[dir]}</div>}
      </div>
    </div>
  );
}

export function swipeVia(dir: SwipeDir) {
  window.dispatchEvent(new CustomEvent('sc-swipe', { detail: dir }));
}
