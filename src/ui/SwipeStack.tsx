import { useEffect, useRef, useState } from 'react';
import type { Card, SwipeDir } from '../data/types';
import { tuning } from '../config/tuning';
import { ManaCost, ManaText } from './Mana';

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
      <ManaCost cost={card.manaCost} />
      <i>{card.typeLine}</i>
      <p><ManaText text={card.oracle} /></p>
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
  /** A quiet price tag on the card's corner (budget decks only). `pricey`: a big bite of what's left. */
  price?: { text: string; pricey?: boolean };
  /** `strong`: definitely yes (right) / definitely not (left). */
  onSwipe: (dir: SwipeDir, strong?: boolean) => void;
  onTap: () => void;
  allowUp?: boolean;
  /** Swiping up means "definitely yes" (a strong right) instead of its own direction. */
  upStrong?: boolean;
  labels?: Partial<Record<SwipeDir, string>>;
  overlay?: React.ReactNode;
}

const THRESH = 90;
/** Hammer angle when fully raised (deg). It swings down to 0 as the card reaches the Add point. */
const RAISED = 40;

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function SwipeStack({ card, upcoming = [], flags = [], combo = '', price, onSwipe, onTap, allowUp = true, upStrong = false, labels, overlay }: Props) {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [fly, setFly] = useState<SwipeDir | null>(null);
  /** Brief ★ / ✕ stamp confirming a definitely yes / definitely not. */
  const [mark, setMark] = useState<'yes' | 'no' | null>(null);
  /** Impact counter: each strike remounts the flash + sparks. */
  const [hit, setHit] = useState(0);
  /** 'drag': hammer follows the finger; 'swing': Add button, hammer swings on its own; 'lift': strike done, hammer rises away. */
  const [mode, setMode] = useState<'idle' | 'drag' | 'swing' | 'lift'>('idle');
  /** Where the hammer lands, relative to the stack center (the card's spot at the Add point for drags). */
  const [hx, setHx] = useState(THRESH);
  const start = useRef({ x: 0, y: 0, t: 0 });
  const stackRef = useRef<HTMLDivElement>(null);
  const struck = useRef(false);

  useEffect(() => { setFly(null); setMark(null); setDrag({ x: 0, y: 0, active: false }); struck.current = false; }, [card?.name]);

  // Preload the next few images
  useEffect(() => {
    for (const c of upcoming.slice(0, tuning.feed.lookahead)) for (const src of c.images.slice(0, 1)) new Image().src = src;
  }, [upcoming]);

  /** The hammer lands: flash, sparks, buzz, shake, and the card squashes. */
  const impact = () => {
    struck.current = true;
    setHit((h) => h + 1);
    if (navigator.vibrate) navigator.vibrate(18);
    stackRef.current?.animate?.(
      [{ transform: 'translate(0,0)' }, { transform: 'translate(-3px,4px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'translate(-1px,1px)' }, { transform: 'translate(0,0)' }],
      { duration: 200, easing: 'ease-out' },
    );
    stackRef.current?.querySelector('.stack-card.top .card-frame')?.animate?.(
      [{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(.95,.93)', filter: 'brightness(1.6) sepia(.4)' }, { transform: 'scale(1)', filter: 'brightness(1)' }],
      { duration: 160, easing: 'ease-out' },
    );
  };

  const pending = useRef(false);
  useEffect(() => { pending.current = false; }, [card?.name]);
  const go = (dir: SwipeDir, delay = 0) => setTimeout(() => { setFly(dir); setTimeout(() => onSwipe(dir), 180); }, delay);
  /** Definitely yes / not: stamp ★ or ✕ on the card, then send it off (yes flies up, no flies left). */
  const commitStrong = (dir: 'right' | 'left') => {
    if (pending.current) return;
    pending.current = true;
    setMode('idle');
    struck.current = false;
    setMark(dir === 'right' ? 'yes' : 'no');
    if (navigator.vibrate) navigator.vibrate(dir === 'right' ? [12, 40, 22] : 25);
    setTimeout(() => { setFly(dir === 'right' ? 'up' : 'left'); setTimeout(() => onSwipe(dir, true), 180); }, reduced() ? 150 : 320);
  };
  const commit = (dir: SwipeDir, fromDrag = false) => {
    if (pending.current) return; // one decision per card, even mid-animation
    if (dir === 'up' && upStrong) return commitStrong('right');
    pending.current = true;
    if (dir !== 'right' || reduced()) {
      if (navigator.vibrate) navigator.vibrate(8);
      setMode('idle');
      go(dir);
      return;
    }
    if (fromDrag) {
      // The hammer already came down with the finger; a fast flick may have skipped the hit, so land it now.
      const late = !struck.current;
      if (late) impact();
      setMode('lift');
      go(dir, late ? 90 : 0);
      return;
    }
    // Add button: the hammer swings down on its own, onto the card where it sits.
    setHx(0);
    setMode('swing');
    setTimeout(() => { impact(); setMode('lift'); go(dir, 110); }, 150);
  };

  // Expose button-triggered swipes
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as SwipeDir | { dir: SwipeDir; strong?: boolean };
      if (typeof d === 'string') commit(d);
      else if (d.strong && d.dir !== 'up') commitStrong(d.dir);
      else commit(d.dir);
    };
    window.addEventListener('sc-swipe', h);
    return () => window.removeEventListener('sc-swipe', h);
  });

  // Hammer pose. While dragging right it lowers with the card, slowly at first, and touches down at the Add point.
  const p = Math.max(0, Math.min(1, drag.x / THRESH));
  const hammerStyle: React.CSSProperties =
    mode === 'drag' ? { transform: `rotate(${struck.current ? 0 : RAISED * (1 - p * p)}deg)`, opacity: Math.min(1, p * 2.2), transition: 'none' }
    : mode === 'lift' ? { transform: 'rotate(18deg)', opacity: 0, transition: 'transform .3s ease-out .06s, opacity .25s ease-out .1s' }
    : mode === 'swing' ? { transform: 'rotate(0deg)', opacity: 1, transition: 'transform .15s cubic-bezier(.55,0,.9,.5), opacity .06s' }
    : { transform: `rotate(${RAISED}deg)`, opacity: 0 };
  const strikeFx = (
    <div className="strike" aria-hidden style={{ ['--hx' as string]: `${hx}px` }}>
      <svg className="hammer" style={hammerStyle} viewBox="0 0 200 70">
        {/* Sledge: heavy double-faced head, long straight handle. Flat silhouette like the anvil. */}
        <path d="M8 66 L32 66 L36 62 L36 8 L32 4 L8 4 L4 8 L4 62 Z" />
        <path d="M34 29.5 L191 30.6 Q197 31 197 35 Q197 39 191 39.4 L34 40.5 Z" />
      </svg>
      {hit > 0 && (
        <div key={hit} className="strike-burst">
          <span className="strike-flash" />
          {Array.from({ length: 14 }, (_, i) => <span key={i} className="strike-spark" style={{ ['--a' as string]: `${-160 + i * (140 / 13) + (i % 3) * 4}deg`, ['--d' as string]: `${90 + (i * 37) % 90}px` }} />)}
        </div>
      )}
    </div>
  );

  if (!card) return <div className="stack empty">{overlay}{strikeFx}</div>;

  const dir: SwipeDir | null =
    drag.x > THRESH / 2 ? 'right' : drag.x < -THRESH / 2 ? 'left' : allowUp && drag.y < -THRESH / 2 && Math.abs(drag.y) > Math.abs(drag.x) ? 'up' : null;

  const flyTransform = fly === 'right' ? 'translate(140vw, 0) rotate(25deg)' : fly === 'left' ? 'translate(-140vw, 0) rotate(-25deg)' : fly === 'up' ? 'translate(0, -130vh)' : null;
  const transform = flyTransform || `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`;
  const L = { right: 'Add', left: 'Skip', up: upStrong ? '★' : 'Maybe', ...labels };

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
          struck.current = false;
          setHx(THRESH);
          if (!reduced()) setMode('drag');
          setDrag({ x: 0, y: 0, active: true });
        }}
        onPointerMove={(e) => {
          if (!drag.active) return;
          const dx = e.clientX - start.current.x;
          if (mode === 'drag') {
            if (dx >= THRESH && !struck.current) impact();
            else if (dx < THRESH * 0.6) struck.current = false; // pulled back: the hammer lifts and can strike again
          }
          setDrag({ x: dx, y: Math.min(0, e.clientY - start.current.y) * (allowUp ? 1 : 0.2), active: true });
        }}
        onPointerUp={(e) => {
          const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
          const moved = Math.abs(dx) + Math.abs(dy);
          setDrag({ x: 0, y: 0, active: false });
          if (moved < 8 && Date.now() - start.current.t < 400) { setMode('idle'); return onTap(); }
          if (dx > THRESH) commit('right', true);
          else {
            setMode('idle');
            struck.current = false;
            if (dx < -THRESH) commit('left');
            else if (allowUp && dy < -THRESH && Math.abs(dy) > Math.abs(dx)) commit('up');
          }
        }}
        onPointerCancel={() => { setMode('idle'); struck.current = false; setDrag({ x: 0, y: 0, active: false }); }}
      >
        <div className="card-frame">
          <CardImage card={card} />
          {card.gameChanger && <GcStamp />}
          {price && <span className={'price-tag' + (price.pricey ? ' pricey' : '')} title={price.pricey ? 'A big share of what\'s left in your budget' : 'Price'}>{price.text}</span>}
        </div>
        {(flags.length > 0 || combo) && (
          <div className="pills">
            {flags.length > 0 && <div className="flag-pill" title={flags.join(', ')}>⚠ {flags[0]}{flags.length > 1 ? ` +${flags.length - 1}` : ''}</div>}
            {combo && <div className="flag-pill combo-pill">{combo}</div>}
          </div>
        )}
        {dir && !mark && <div className={'swipe-label ' + dir + (dir === 'up' && upStrong ? ' strong' : '')}>{L[dir]}</div>}
        {mark && <div className={'strong-mark ' + mark} aria-hidden>{mark === 'yes' ? '★' : '✕'}</div>}
      </div>
    </div>
  );
}

export function swipeVia(dir: SwipeDir, strong = false) {
  window.dispatchEvent(new CustomEvent('sc-swipe', { detail: strong ? { dir, strong } : dir }));
}

/**
 * Tap does `onTap`; holding for tuning.feed.longPressMs does `onHold` instead
 * (definitely yes / definitely not on the Add and Skip buttons). Hidden: nothing shows until it fires.
 */
export function useLongPress(onTap: () => void, onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const held = useRef(false);
  const clear = () => { clearTimeout(timer.current); timer.current = undefined; };
  useEffect(() => clear, []);
  return {
    onPointerDown: () => {
      held.current = false;
      clear();
      timer.current = setTimeout(() => { held.current = true; timer.current = undefined; onHold(); }, tuning.feed.longPressMs);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.SyntheticEvent) => e.preventDefault(), // no long-press menu on phones
    onClick: () => { if (held.current) { held.current = false; return; } clear(); onTap(); },
  };
}
