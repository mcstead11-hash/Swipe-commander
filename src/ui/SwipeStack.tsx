import { shown, pauperView, pdhPrintKnown, refreshPdhPrints } from '../data/cards';
import { currency } from '../engine/budget';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './back';
import type { Card, SwipeDir } from '../data/types';
import { tuning } from '../config/tuning';
import { ManaCost, ManaText } from './Mana';
import { releaseImage, warm } from './imageMemory';
import { useEmbersOff } from './ForgeEmbers';
import { usePicture } from './picture';
import { useCardHold } from './HoldMenu';

/**
 * The swipe card. Shows only the card image (plus a tiny bracket flag
 * when relevant). Tap opens details; swipe right/left/up, and down for Maybe where there is one.
 * Hold it to save it to a list (HoldMenu.tsx), except in Free Swipe.
 */
export function CardImage({ card: raw, face = 0, className = '', zoom }: { card: Card; face?: number; className?: string; zoom?: boolean }) {
  const card = shown(raw); // Pauper Commander decks show a common (or, for commanders, uncommon) printing
  const inner = <CardFace card={card} face={face} className={className} />;
  return zoom ? <Zoomable card={card}>{inner}</Zoomable> : inner;
}

function CardFace({ card, face = 0, className = '' }: { card: Card; face?: number; className?: string }) {
  const [shown, setShown] = useState(face);
  const boxRef = useRef<HTMLSpanElement>(null);
  const busy = useRef(false);
  // Big cards (swipe stack, magnified view, commander sheet) get a "Flip" word beside the icon; small ones keep just the icon, smaller.
  const [size, setSize] = useState<'' | 'wide' | 'tight'>('');
  const dfc = card.images.length > 1;
  useEffect(() => {
    const el = boxRef.current;
    if (!dfc || !el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setSize(w >= 200 ? 'wide' : w && w < 150 ? 'tight' : ''); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [dfc]);
  useEffect(() => { setShown(face); }, [card.name, face]);
  // Warm the cache for the other face so the turn never shows a blank card.
  useEffect(() => { card.images.slice(1).forEach(warm); }, [card.images]);
  // When this picture leaves the screen, let go of it right away (see imageMemory.ts: iPhones kill the tab otherwise).
  const imgEl = useRef<HTMLImageElement | null>(null);
  const imgRef = useCallback((el: HTMLImageElement | null) => { if (imgEl.current && imgEl.current !== el) releaseImage(imgEl.current); imgEl.current = el; }, []);
  const src = card.images[shown] || card.images[0];
  // A picture that fails or stalls shows the text version instead of a blank card, and swaps back in once it loads (picture.ts).
  const pic = usePicture(src);
  if (pic.down) return (
    <div className={'card-img card-fallback ' + className} role="img" aria-label={card.name}>
      <div className="cf-in">
        <b>{card.name}</b>
        <ManaCost cost={card.manaCost} />
        <i>{card.typeLine}</i>
        <p><ManaText text={card.oracle} /></p>
      </div>
    </div>
  );
  // width/height give the image its card shape before it loads, so the card never collapses to nothing while it downloads.
  const img = <img ref={imgRef} key={src + ':' + pic.tries} className={card.images.length > 1 ? 'face-img' : 'card-img ' + className} src={pic.url}
    width={488} height={680} alt={card.name} draggable={false} onLoad={pic.onLoad} onError={pic.onError} />;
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
        <button className={'flip-btn' + (size ? ' ' + size : '')} onPointerDown={stop} onPointerUp={stop} onTouchStart={stop} onClick={flip} aria-label="Turn card over" title="Turn card over">
          <span className="flip-ico" aria-hidden="true">⟲</span>{size === 'wide' && <span className="flip-word">Flip</span>}
        </button>
      )}
    </span>
  );
}

/**
 * Tap to magnify: wraps a small card so a tap shows it full screen. Swallows the
 * tap (and press/drag) so the row, sheet or label around it doesn't also react.
 * `className` styles the wrapper itself (e.g. the deck list's art crop).
 */
export function Zoomable({ card, className, children }: { card?: Card; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!card) return <span className={className}>{children}</span>;
  const own = (e: React.SyntheticEvent) => e.currentTarget.contains(e.target as Node); // not from the full-screen view (a portal, but React still bubbles it here)
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <span className={(className ? className + ' ' : '') + 'zoomable'} role="button" aria-label={`Magnify ${card.name}`}
      onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onContextMenu={stop}
      onClick={(e) => { e.stopPropagation(); if (!own(e)) return; e.preventDefault(); setOpen(true); }}>
      {children}
      {open && <CardZoom card={card} onClose={() => setOpen(false)} />}
    </span>
  );
}

/** A card blown up to fill the screen. Tap outside (or press Escape) to close; DFCs keep their flip button. */
export function CardZoom({ card, onClose }: { card: Card; onClose: () => void }) {
  useBack(true, onClose);
  useEffect(() => {
    // Capture first so Escape closes only the zoom, not the sheet underneath it.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const view = (
    <div className="card-zoom" onClick={(e) => { e.stopPropagation(); onClose(); }} role="dialog" aria-modal="true" aria-label={card.name}>
      <div className="card-zoom-card" onClick={(e) => e.stopPropagation()}>
        <CardFace card={card} />
      </div>
      <span className="card-zoom-hint">Tap outside to close</span>
    </div>
  );
  // On body, so a sheet's transform or overflow can't trap the fixed overlay.
  return typeof document === 'undefined' ? view : createPortal(view, document.body);
}

/** Small corner stamp for cards on the Commander Game Changers list. */
export function GcStamp({ small }: { small?: boolean }) {
  return <span className={'gc-stamp' + (small ? ' small' : '')} title="Game Changer (counts toward your bracket)">GC</span>;
}

interface Props {
  card?: Card;
  upcoming?: Card[];
  /** What makes a card on the stack its own (default: its name). Cut mode adds the copies left, so a basic can follow itself. */
  idOf?: (c: Card) => string;
  flags?: string[];
  combo?: string;
  /** Tap the ∞ badge: open the combo readout. */
  onCombo?: () => void;
  /** A quiet price tag on the card's corner (budget decks only). `pricey`: a big bite of what's left. */
  price?: { text: string; pricey?: boolean };
  /** A quiet note on the card's other corner (e.g. "From your Maybe pile"). */
  tag?: ReactNode;
  /** `strong`: definitely yes (right) / definitely not (left). */
  onSwipe: (dir: SwipeDir, strong?: boolean) => void;
  onTap: () => void;
  allowUp?: boolean;
  /** Swiping up means "definitely yes" (a strong right) instead of its own direction. */
  upStrong?: boolean;
  /** Holding the card opens your lists. Off in Free Swipe, where swiping right already saves (Matt 2026-12-25). */
  holdLists?: boolean;
  labels?: Partial<Record<SwipeDir, string>>;
  overlay?: React.ReactNode;
  /** Undo key (Z or Backspace) on desktop. Leave out where the screen has no undo. */
  onUndo?: () => void;
}

const THRESH = 90;
/** Leaving speed: never slower than minSpeed (px per ms), and off screen within maxMs. */
const FLY = { minSpeed: 1.6, minMs: 180, maxMs: 260 };
/** A stamped card waits at most this far (px) from the middle, so its stamp stays on screen. */
const REST_MAX = 160;
/** How long a sent-off card may stay the top card before the stack brings it back (see `sent`). */
const STUCK_MS = 900;
/** The stamp after a decision: a big symbol plus a short line saying what just happened. */
export const MARKS = {
  yes: { icon: '★', title: 'Love It', note: 'Added, and its themes get a boost' },
  no: { icon: '✕', title: 'Not For This Deck', note: "Won't show up here again" },
  maybe: { icon: '?', title: 'Maybe', note: 'Saved to your Maybe pile' },
} as const;
/** Hammer angle when fully raised (deg). It swings down to 0 as the card reaches the Add point. */
const RAISED = 40;

/** Which way a drag points: sideways wins ties, vertical only where that move exists here. */
export type DragWay = SwipeDir | 'down';
export function dragIntent(dx: number, dy: number, o: { up?: boolean; down?: boolean }, thresh = THRESH): DragWay | null {
  if (dx > thresh) return 'right';
  if (dx < -thresh) return 'left';
  if (Math.abs(dy) <= Math.abs(dx)) return null;
  if (o.up && dy < -thresh) return 'up';
  if (o.down && dy > thresh) return 'down';
  return null;
}

interface XY { x: number; y: number }
/**
 * How a released card leaves: it carries on from where the finger let go, at the finger's speed and slant, instead of
 * jumping to a fixed speed. `from` and `v` (px per ms) are the finger's; a button or key press starts from the middle at rest.
 */
export function flight(way: DragWay, from: XY, v: XY, view: { w: number; h: number }, box: { w: number; h: number }) {
  const side = way === 'left' || way === 'right';
  const sign = way === 'right' || way === 'down' ? 1 : -1;
  const [at, across, speed, drift] = side ? [from.x, from.y, v.x, v.y] : [from.y, from.x, v.y, v.x];
  const out = side ? view.w / 2 + box.w * 0.75 : view.h / 2 + box.h * 0.75; // clear of the screen edge, tilt included
  const dist = Math.max(80, out - sign * at);
  const pace = Math.max(FLY.minSpeed, sign * speed);
  const ms = Math.round(Math.max(FLY.minMs, Math.min(FLY.maxMs, dist / pace)));
  const slope = Math.min(3, (pace * ms) / dist); // the curve's opening slope is the finger's speed
  const room = (side ? view.h : view.w) * 0.35;
  const cross = Math.max(-room, Math.min(room, across + (drift / pace) * dist * 0.5));
  const tilt = side ? sign * 25 : Math.max(-25, Math.min(25, from.x / 18));
  const [x, y] = side ? [sign * out, cross] : [cross, sign * out];
  return { ms, transform: `translate(${Math.round(x)}px, ${Math.round(y)}px) rotate(${tilt.toFixed(1)}deg)`, transition: `transform ${ms}ms cubic-bezier(.25, ${(0.25 * slope).toFixed(3)}, .6, 1)` };
}
/** Where a card waits while its stamp shows: right where it was let go (no springing back), pulled in a little if it was far out. */
export function restAt(p: XY): XY {
  const k = Math.min(1, REST_MAX / Math.max(1, Math.hypot(p.x, p.y)));
  return { x: p.x * k, y: p.y * k };
}
const pose = (p: XY) => `translate(${p.x}px, ${p.y}px) rotate(${p.x / 18}deg)`;
/** Run once the browser has drawn the frame that starts the flight, so the work a swipe sets off can't hold the card up. */
function afterPaint(fn: () => void) {
  let done = false;
  const once = () => { if (!done) { done = true; fn(); } };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(once, 0)));
  setTimeout(once, 120); // no frames in a hidden tab
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const byName = (c: Card) => c.name;

export function SwipeStack({ card, upcoming = [], idOf = byName, flags = [], combo = '', onCombo, price, tag, onSwipe, onTap, allowUp = true, upStrong = false, holdLists = true, labels, overlay, onUndo }: Props) {
  const id = card && idOf(card);
  useEmbersOff(); // no background sparks behind any swipe stack (iPhone memory)
  // The drag itself never re-renders: the finger's position lives in a ref and is painted once per frame (see paint).
  // State only changes when something visible switches: dragging on/off, or which label shows.
  const drag = useRef({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [dir, setDir] = useState<DragWay | null>(null);
  /** Swipe down = Maybe wherever the screen has a Maybe (same rule as the Down key). */
  const downMaybe = allowUp && !labels?.up;
  const cardRef = useRef<HTMLDivElement>(null);
  const hammerRef = useRef<SVGSVGElement>(null);
  const glowL = useRef<HTMLDivElement>(null);
  const glowR = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  /** The card being sent off. Tied to its id, so the next card never picks up its pose. */
  const [sending, setSending] = useState<{ id: string; way: DragWay; transform: string; transition: string } | null>(null);
  const fly = sending && sending.id === id ? sending : null;
  /** Cards still on their way out. The feed has already moved on: the next card is up and can be swiped. */
  const [gone, setGone] = useState<{ id: string; style: React.CSSProperties; body: React.ReactNode }[]>([]);
  /** Where a stamped card waits (see restAt), until it flies. */
  const [rest, setRest] = useState<XY | null>(null);
  /** The finger's last few positions, for its speed at release, and where and how fast it let go. */
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const release = useRef({ at: { x: 0, y: 0 }, v: { x: 0, y: 0 } });
  /** Brief ★ / ✕ / ? stamp confirming a definitely yes / definitely not / maybe. */
  const [mark, setMark] = useState<'yes' | 'no' | 'maybe' | null>(null);
  /** Impact counter: each strike remounts the flash + sparks. */
  const [hit, setHit] = useState(0);
  /** 'drag': hammer follows the finger; 'swing': Add button, hammer swings on its own; 'lift': strike done, hammer rises away. */
  const [mode, setMode] = useState<'idle' | 'drag' | 'swing' | 'lift'>('idle');
  /** Where the hammer lands, relative to the stack center (the card's spot at the Add point for drags). */
  const [hx, setHx] = useState(THRESH);
  const start = useRef({ x: 0, y: 0, t: 0 });
  const stackRef = useRef<HTMLDivElement>(null);
  const struck = useRef(false);

  useEffect(() => { setSending(null); setRest(null); setMark(null); drag.current = { x: 0, y: 0 }; setActive(false); setDir(null); struck.current = false; }, [id]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Pauper Commander: look up the common printing of this card and the next few right away (ahead of the
  // background pass over the whole pool), so the feed shows commons from the first card.
  const [, printsFound] = useState(0);
  const pdhKey = pauperView() ? [card, ...upcoming.slice(0, tuning.feed.lookahead)].filter((c): c is Card => !!c && !pdhPrintKnown(c)).map((c) => c.name).join('|') : '';
  useEffect(() => {
    if (!pdhKey) return;
    let live = true;
    refreshPdhPrints(pdhKey.split('|'), [], currency(), Date.now(), undefined, {}).then((n) => { if (live && n) printsFound((x) => x + 1); }).catch(() => undefined);
    return () => { live = false; };
  }, [pdhKey]);

  // Preload the next few images, decoded, so a new card never waits on the network or the decoder.
  useEffect(() => {
    for (const c of upcoming.slice(0, tuning.feed.lookahead)) for (const src of shown(c).images.slice(0, 1)) warm(src);
  }, [upcoming, pdhKey]);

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
  useEffect(() => { pending.current = false; }, [id]);
  // Guard: the stack must never sit empty. If the same card is still here a moment after it was sent off (the feed
  // didn't move on), bring it back to the middle so it can be swiped again instead of staying off screen.
  const nextRef = useRef(false);
  const bodyRef = useRef<React.ReactNode>(null); // what the top card shows, kept on it while it leaves
  const idRef = useRef(id);
  idRef.current = id;
  const watch = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(watch.current), []);
  const sent = (dir: SwipeDir, strong?: boolean) => {
    const was = idRef.current;
    onSwipe(dir, strong);
    clearTimeout(watch.current);
    watch.current = setTimeout(() => {
      if (!was || idRef.current !== was) return;
      setSending(null); setRest(null); setMark(null); setMode('idle'); struck.current = false; pending.current = false;
    }, STUCK_MS);
  };
  /** Send the card off. The feed moves on as soon as the flight has started, so the next card arrives while this one leaves. */
  const launch = (dir: SwipeDir, way: DragWay, strong?: boolean) => {
    const was = idRef.current;
    if (!was) return;
    const { at, v } = release.current;
    const el = cardRef.current;
    const f = flight(way, at, v, { w: window.innerWidth, h: window.innerHeight }, { w: el?.offsetWidth || 300, h: el?.offsetHeight || 420 });
    const style = { transform: f.transform, transition: f.transition };
    setSending({ id: was, way, ...style });
    const leaving = { id: was, style, body: bodyRef.current };
    setGone((g) => [leaving, ...g.filter((x) => x.id !== was)]);
    setTimeout(() => setGone((g) => g.filter((x) => x !== leaving)), f.ms + 60);
    const tell = () => { if (idRef.current === was) sent(dir, strong); };
    // No next card lined up: nothing to show early, and the screen may close or say it's done, so let this one finish leaving.
    if (nextRef.current) afterPaint(tell); else setTimeout(tell, f.ms);
  };
  const go = (dir: SwipeDir, delay = 0, way: DragWay = dir) => { if (delay) setTimeout(() => launch(dir, way), delay); else launch(dir, way); };
  /** Stop where the card was let go while its stamp shows, then leave from there at an easy pace. */
  const waitHere = () => {
    release.current = { at: restAt(release.current.at), v: { x: 0, y: 0 } };
    setRest(release.current.at);
  };
  /** Definitely yes / not: stamp ★ or ✕ on the card, then send it off (yes flies up, no flies left). */
  const commitStrong = (dir: 'right' | 'left', fromDrag = false) => {
    if (pending.current) return;
    if (!fromDrag) release.current = { at: { x: 0, y: 0 }, v: { x: 0, y: 0 } };
    pending.current = true;
    setMode('idle');
    struck.current = false;
    waitHere();
    setMark(dir === 'right' ? 'yes' : 'no');
    if (navigator.vibrate) navigator.vibrate(dir === 'right' ? [12, 40, 22] : 25);
    setTimeout(() => launch(dir, dir === 'right' ? 'up' : 'left', true), reduced() ? 250 : 320); // long enough to catch the stamp's line
  };
  const commit = (dir: SwipeDir, fromDrag = false, down = false) => {
    if (pending.current) return; // one decision per card, even mid-animation
    if (dir === 'up' && upStrong && fromDrag && !down) return commitStrong('right', true); // only the swipe-up gesture means definitely yes
    pending.current = true;
    if (!fromDrag) release.current = { at: { x: 0, y: 0 }, v: { x: 0, y: 0 } };
    if (dir === 'up' && !labels?.up) {
      // Maybe: a quick ? stamp, then the card floats off into the maybe pile (down if it was swiped down).
      setMode('idle');
      waitHere();
      setMark('maybe');
      if (navigator.vibrate) navigator.vibrate(8);
      go(dir, reduced() ? 150 : 170, down ? 'down' : 'up');
      return;
    }
    if (dir !== 'right' || reduced()) {
      if (navigator.vibrate) navigator.vibrate(8);
      setMode('idle');
      go(dir);
      return;
    }
    if (fromDrag) {
      // The hammer already came down with the finger; a fast flick may have skipped the hit, so land it now.
      if (!struck.current) impact();
      setMode('lift');
      go(dir);
      return;
    }
    // Add button: the hammer swings down on its own, onto the card where it sits.
    setHx(0);
    setMode('swing');
    setTimeout(() => { impact(); setMode('lift'); go(dir, 50); }, 100);
  };

  // Expose button-triggered swipes
  useEffect(() => {
    const h = (e: Event) => {
      const a = buttonAction((e as CustomEvent).detail);
      if (a.strong) commitStrong(a.dir);
      else commit(a.dir);
    };
    window.addEventListener('sc-swipe', h);
    return () => window.removeEventListener('sc-swipe', h);
  });

  // Desktop keys: same moves as the buttons, with the same fly-off. Only while this stack is on top and nobody is typing.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const a = keyAction(e.key, { upStrong, allowUp, upMaybe: !labels?.up, undo: !!onUndo });
      if (!a || !onTop(stackRef.current)) return;
      e.preventDefault();
      if (a === 'undo') { if (!pending.current) onUndo?.(); return; }
      if (!card) return;
      if (a === 'strong') commitStrong('right');
      else commit(a);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  /** One frame of the drag: card, hammer and edge glows follow the finger, written straight to the DOM. */
  const paint = () => {
    frame.current = 0;
    const { x } = drag.current;
    if (cardRef.current) cardRef.current.style.transform = pose(drag.current);
    const p = Math.max(0, Math.min(1, x / THRESH));
    if (hammerRef.current && modeRef.current === 'drag') {
      hammerRef.current.style.transform = `rotate(${struck.current ? 0 : RAISED * (1 - p * p)}deg)`;
      hammerRef.current.style.opacity = String(Math.min(1, p * 2.2));
    }
    if (glowL.current) glowL.current.style.opacity = String(0.3 + 0.5 * Math.max(0, Math.min(1, -x / THRESH)));
    if (glowR.current) glowR.current.style.opacity = String(0.3 + 0.5 * p);
  };
  const schedule = () => { if (!frame.current) frame.current = requestAnimationFrame(paint); };
  /** The finger let go: note where and how fast, and draw that exact spot, so the next move starts from it. */
  const letGo = (t: number) => {
    const { x, y } = drag.current;
    const from = trail.current.find((p) => t - p.t <= 90);
    const dt = from ? t - from.t : 0;
    release.current = { at: { x, y }, v: from && dt > 8 ? { x: (x - from.x) / dt, y: (y - from.y) / dt } : { x: 0, y: 0 } };
    cancelAnimationFrame(frame.current); // or a frame already on its way would draw the card back in the middle
    paint();
    if (cardRef.current) void getComputedStyle(cardRef.current).transform;
  };
  // React stops styling the moving parts while a drag is on; paint the starting pose before the browser does.
  useLayoutEffect(() => { if (active || mode === 'drag') paint(); }, [active, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const dragging = useRef(false);
  const touched = useRef(false);
  const dirRef = useRef<DragWay | null>(null);
  const endDrag = () => {
    dragging.current = false;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    drag.current = { x: 0, y: 0 };
    dirRef.current = null;
    setDir(null);
    setActive(false);
  };

  // The hold's menu opened: the card lets go of the finger and settles back.
  const hold = useCardHold(holdLists ? card : undefined, () => { setMode('idle'); struck.current = false; endDrag(); });

  // Hammer pose. While dragging right it lowers with the card, slowly at first, and touches down at the Add point (painted per frame).
  const hammerStyle: React.CSSProperties =
    mode === 'drag' ? { transition: 'none' }
    : mode === 'lift' ? { transform: 'rotate(18deg)', opacity: 0, transition: 'transform .3s ease-out .06s, opacity .25s ease-out .1s' }
    : mode === 'swing' ? { transform: 'rotate(0deg)', opacity: 1, transition: 'transform .1s cubic-bezier(.55,0,.9,.5), opacity .05s' }
    : { transform: `rotate(${RAISED}deg)`, opacity: 0, visibility: 'hidden' }; // hidden, not just see-through: no layer held while idle
  const strikeFx = (
    <div className="strike" aria-hidden style={{ ['--hx' as string]: `${hx}px` }}>
      <svg ref={hammerRef} className="hammer" style={hammerStyle} viewBox="0 0 200 70">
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

  // While dragging, paint() owns the transform; React sets it again on release (spring back) or fly-off.
  const moving: React.CSSProperties = fly ? { transform: fly.transform, transition: fly.transition }
    : { transform: active ? undefined : rest ? pose(rest) : 'translate(0px, 0px) rotate(0deg)' };
  const L: Record<DragWay, string> = { right: 'Add', left: 'Skip', up: upStrong ? '★ Love It' : 'Maybe', ...labels, down: 'Maybe' };

  const glow = (way: DragWay) => (active && !fly ? undefined : fly?.way === way ? 0.8 : 0.3);
  const under = card && upcoming[0] && idOf(upcoming[0]) !== id ? upcoming[0] : undefined;
  const underId = under && idOf(under);
  nextRef.current = !!under;
  const stamp = mark && (
    <div className={'strong-mark ' + mark} role="status">
      <span className="strong-icon" aria-hidden>{MARKS[mark].icon}</span>
      <span className="strong-text"><b>{MARKS[mark].title}</b><small>{MARKS[mark].note}</small></span>
    </div>
  );
  const body = card && (
    <>
      <div className="card-frame">
        <CardImage card={card} />
        {card.gameChanger && <GcStamp />}
        {price && <span className={'price-tag' + (price.pricey ? ' pricey' : '')} title={price.pricey ? 'A big share of what\'s left in your budget' : 'Price'}>{price.text}</span>}
        {tag && <span className="card-tag">{tag}</span>}
      </div>
      {(flags.length > 0 || combo) && (
        <div className="pills">
          {flags.length > 0 && <div className="flag-pill" title={flags.join(', ')}>⚠ {flags[0]}{flags.length > 1 ? ` +${flags.length - 1}` : ''}</div>}
          {combo && (onCombo
            ? <button className="flag-pill combo-pill" aria-label={`${combo}. Show combo`}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); onCombo(); }}>{combo} ›</button>
            : <div className="flag-pill combo-pill">{combo}</div>)}
        </div>
      )}
    </>
  );
  const face = <>{body}{stamp}</>;
  bodyRef.current = face;
  return (
    <div className={'stack' + (card ? '' : ' empty')} ref={stackRef}>
      {strikeFx}
      {hold.ui}
      {card && <div ref={glowL} className="edge-glow left" style={{ opacity: glow('left') }} aria-hidden />}
      {card && <div ref={glowR} className="edge-glow right" style={{ opacity: glow('right') }} aria-hidden />}
      {/* The buffered next card: already laid out and decoded under this one, but never visible (no preview). Same key, so it becomes the top card without reloading.
          Cards on their way out come last, so taking the top card's place never moves them in the page (that would cut their flight short). */}
      {[
        under && (
          <div key={underId} className="stack-card under" aria-hidden>
            <div className="card-frame"><CardImage card={under} /></div>
          </div>
        ),
      card && <div
        key={id}
        ref={cardRef}
        className={'stack-card top' + (active ? ' dragging' : '') + (fly ? ' leaving' : '')}
        style={moving}
        onContextMenu={(e) => { if (touched.current) e.preventDefault(); }} // Android's long-press menu; a mouse keeps its right click
        onPointerDown={(e) => {
          touched.current = e.pointerType !== 'mouse';
          if (e.button === 0 && e.isPrimary && !pending.current) hold.down(e.clientX, e.clientY); else hold.cancel();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          trail.current = [{ x: 0, y: 0, t: e.timeStamp }];
          start.current = { x: e.clientX, y: e.clientY, t: Date.now() };
          struck.current = false;
          setHx(THRESH);
          if (!reduced()) setMode('drag');
          drag.current = { x: 0, y: 0 };
          dragging.current = true;
          setActive(true);
        }}
        onPointerMove={(e) => {
          if (hold.move(e.clientX, e.clientY)) return;
          if (!dragging.current) return;
          const dx = e.clientX - start.current.x;
          if (modeRef.current === 'drag') {
            if (dx >= THRESH && !struck.current) impact();
            else if (dx < THRESH * 0.6) struck.current = false; // pulled back: the hammer lifts and can strike again
          }
          const rawY = e.clientY - start.current.y;
          // Moves that don't exist here only give a little (rubber band), so the card never seems to promise them.
          const dy = rawY * ((rawY < 0 ? allowUp : downMaybe) ? 1 : 0.2);
          drag.current = { x: dx, y: dy };
          trail.current.push({ x: dx, y: dy, t: e.timeStamp });
          if (trail.current.length > 24) trail.current.shift();
          const d = dragIntent(dx, rawY, { up: allowUp, down: downMaybe }, THRESH / 2);
          if (d !== dirRef.current) { dirRef.current = d; setDir(d); }
          schedule();
        }}
        onPointerUp={(e) => {
          if (hold.up(e.clientX, e.clientY) || !dragging.current) return;
          const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
          const moved = Math.abs(dx) + Math.abs(dy);
          letGo(e.timeStamp);
          endDrag();
          if (moved < 8 && Date.now() - start.current.t < 400) { setMode('idle'); return onTap(); }
          const d = dragIntent(dx, dy, { up: allowUp, down: downMaybe });
          if (d === 'right') commit('right', true);
          else {
            setMode('idle');
            struck.current = false;
            if (d === 'left') commit('left');
            else if (d === 'up') commit('up', true);
            else if (d === 'down') commit('up', true, true); // swipe down = Maybe, never the swipe-up "definitely yes"
          }
        }}
        onPointerCancel={() => { hold.cancel(); setMode('idle'); struck.current = false; endDrag(); }}
      >
        {face}
        {dir && !mark && <div className={'swipe-label ' + dir + (dir === 'up' && upStrong ? ' strong' : '')}>{L[dir]}</div>}
      </div>,
        ...gone.filter((g) => g.id !== id && g.id !== underId).map((g) => (
          <div key={g.id} className="stack-card leaving" style={g.style} aria-hidden>{g.body}{null}</div>
        )),
      ]}
      {!card && overlay}
    </div>
  );
}

/**
 * What a button press does. Buttons never take the swipe-up gesture's "definitely yes" meaning:
 * the Maybe button sends 'up' and must land in the maybe pile, not star the card.
 */
export function buttonAction(d: SwipeDir | { dir: SwipeDir; strong?: boolean }): { dir: SwipeDir; strong: false } | { dir: 'right' | 'left'; strong: true } {
  if (typeof d === 'string') return { dir: d, strong: false };
  if (d.strong && d.dir !== 'up') return { dir: d.dir, strong: true };
  return { dir: d.dir, strong: false };
}

/**
 * What a key does on a swipe stack: Right adds, Left skips, Up is the swipe-up move (definitely yes on the main feed),
 * Down or M is Maybe, Z or Backspace undoes. null: not a swipe key here.
 */
export function keyAction(key: string, o: { upStrong?: boolean; allowUp?: boolean; upMaybe?: boolean; undo?: boolean }): SwipeDir | 'strong' | 'undo' | null {
  const allowUp = o.allowUp ?? true;
  switch (key) {
    case 'ArrowRight': return 'right';
    case 'ArrowLeft': return 'left';
    case 'ArrowUp': return !allowUp ? null : o.upStrong ? 'strong' : 'up';
    case 'ArrowDown': case 'm': case 'M': return allowUp && (o.upMaybe ?? true) ? 'up' : null;
    case 'z': case 'Z': case 'Backspace': return o.undo ? 'undo' : null;
    default: return null;
  }
}

/** Keys belong to whoever is typing. */
export function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** Anything sitting over the screen (sheet, drawer, popover, zoom, intro) takes the keys, unless this stack lives inside it. */
export const OVERLAYS = '.sheet-backdrop, .drawer-backdrop, [role="dialog"], .spice-pop';
export function onTop(stack: HTMLElement | null) {
  if (!stack || !stack.isConnected) return false;
  for (const o of Array.from(document.querySelectorAll(OVERLAYS))) if (!o.contains(stack)) return false;
  return true;
}

/** A tiny line of key hints, shown only with a mouse on a wide screen. Same left-to-right order as the action bar (Skip, Undo, Maybe, Add). */
export function KeyHint({ up, maybe = true, undo = true, left = 'Skip', right = 'Add' }: { up?: string; maybe?: boolean; undo?: boolean; left?: string; right?: string }) {
  return (
    <div className="key-hint" aria-hidden>
      <span><kbd>←</kbd> {left}</span>
      {undo && <span><kbd>Z</kbd> Undo</span>}
      {maybe && <span><kbd>↓</kbd> Maybe</span>}
      {up && <span><kbd>↑</kbd> {up}</span>}
      <span><kbd>→</kbd> {right}</span>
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
