import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from './back';
import type { Card } from '../data/types';
import { useStore } from '../state/store';
import { holdRows, holdSpots, spotAt, withCards, type HoldRow, type Spot } from '../engine/lists';
import { tuning } from '../config/tuning';
import { lazyNamed, Lazy } from './lazy';

const ListPicker = lazyNamed(() => import('./ListPicker'), 'ListPicker');

interface Menu { name: string; x: number; y: number; spots: Spot[]; rows: HoldRow[]; over: number; /** The finger lifted without sliding: the bubbles stay, tap one. */ pinned: boolean }

/**
 * Hold the swipe card to save it to a list (Matt 2026-12-25): a ring fills around the finger, then your lists
 * bubble out around it. Slide onto one and let go; let go anywhere else to cancel. It's not a yes or no: the card stays put.
 * `onOpen` ends the drag underneath. The card's own pointer handlers feed `down`, `move`, `up` and `cancel`.
 */
export function useCardHold(card: Card | undefined, onOpen: () => void) {
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const [menu, setMenuState] = useState<Menu | null>(null);
  const [picking, setPicking] = useState<string>();
  const [note, setNote] = useState<{ text: string; n: number }>();
  const live = useRef<Menu | null>(null); // the same menu, readable between renders
  const setMenu = (m: Menu | null) => { live.current = m; setMenuState(m); };
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const at = useRef({ x: 0, y: 0 });
  const waiting = useRef(false);
  const pinnedAt = useRef(0);
  const open = useRef(onOpen);
  open.current = onOpen;

  const stop = useCallback(() => { waiting.current = false; timers.current.forEach(clearTimeout); timers.current = []; setRing(null); }, []);
  const close = useCallback(() => { stop(); setMenu(null); }, [stop]);
  useEffect(() => close, [card?.name, close]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(undefined), 1800);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [!!menu, close]); // eslint-disable-line react-hooks/exhaustive-deps

  useBack(!!menu, close);

  const pick = (m: Menu, i: number) => {
    const row = m.rows[i];
    close();
    if (!row) return;
    if (row.kind === 'more') return setPicking(m.name);
    const { packages, savePackage } = useStore.getState();
    const list = row.id ? packages.find((p) => p.id === row.id) : undefined;
    if (list?.cards.includes(m.name)) return setNote({ text: `Already on ${row.name}`, n: Date.now() });
    savePackage(list ? { ...list, cards: withCards(list.cards, [m.name]) } : { name: row.name, cards: [m.name], list: true });
    if (navigator.vibrate) navigator.vibrate(12);
    setNote({ text: `Saved to ${row.name}`, n: Date.now() });
  };

  /** Lifting the finger also sends a click, and a bubble still popping out can be right under it: that click isn't a choice. */
  const settled = () => Date.now() - pinnedAt.current > 350;

  return {
    down(x: number, y: number) {
      stop();
      if (!card) return;
      const { ringMs, openMs } = tuning.feed.cardHold;
      at.current = { x, y };
      waiting.current = true;
      timers.current = [
        setTimeout(() => setRing({ x, y }), ringMs),
        setTimeout(() => {
          stop();
          const all = holdRows(useStore.getState().packages, card);
          const spots = holdSpots(at.current.x, at.current.y, all.length, window.innerWidth, window.innerHeight);
          // On a tiny screen some bubbles may not fit: the last one (New List) always makes it, as More Lists.
          const rows: HoldRow[] = spots.length < all.length ? [...all.slice(0, spots.length - 1), { kind: 'more', name: 'More Lists' }] : all;
          if (navigator.vibrate) navigator.vibrate(15);
          open.current();
          setMenu({ name: card.name, ...at.current, spots, rows, over: -1, pinned: false });
        }, openMs),
      ];
    },
    /** True while the menu has the finger, so the card must not follow it. */
    move(x: number, y: number): boolean {
      const m = live.current;
      if (m) {
        const over = spotAt(m.spots, x, y);
        if (!m.pinned && over !== m.over) { if (over >= 0 && navigator.vibrate) navigator.vibrate(5); setMenu({ ...m, over }); }
        return true;
      }
      // Any real movement is a swipe, not a hold.
      if (waiting.current && Math.hypot(x - at.current.x, y - at.current.y) > tuning.feed.cardHold.slack) stop();
      return false;
    },
    /** True when the hold used this release up (no tap, no swipe). */
    up(x: number, y: number): boolean {
      stop();
      const m = live.current;
      if (!m) return false;
      const over = spotAt(m.spots, x, y);
      if (over >= 0) pick(m, over);
      else if (Math.hypot(x - m.x, y - m.y) <= tuning.feed.cardHold.stay) { pinnedAt.current = Date.now(); setMenu({ ...m, pinned: true, over: -1 }); }
      else close();
      return true;
    },
    cancel: close,
    ui: (
      <>
        {ring && typeof document !== 'undefined' && createPortal(
          <svg className="hold-ring" style={{ left: ring.x, top: ring.y, ['--hold' as string]: `${tuning.feed.cardHold.openMs - tuning.feed.cardHold.ringMs}ms` }} viewBox="0 0 100 100" aria-hidden>
            <circle cx="50" cy="50" r="44" /><circle className="fill" cx="50" cy="50" r="44" pathLength={1} />
          </svg>, document.body)}
        {menu && createPortal(
          <div className={'hold-back' + (menu.pinned ? ' pinned' : '')} role="dialog" aria-label={`Save ${menu.name} to a list`}
            onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); if (settled()) close(); }}>
            <span className="hold-dot" style={{ left: menu.x, top: menu.y }} aria-hidden />
            <div className={'hold-say ' + (menu.y > window.innerHeight / 2 ? 'top' : 'bottom') + (menu.over >= 0 ? ' on' : '')} aria-hidden>
              {menu.over < 0 ? (menu.pinned ? 'Tap a list' : 'Slide to a list') : menu.rows[menu.over].kind === 'more' ? menu.rows[menu.over].name : `Save to ${menu.rows[menu.over].name}`}
            </div>
            {menu.rows.map((r, i) => (
              <button key={r.id || r.name} className={'hold-bub' + (i === menu.over ? ' over' : '') + (r.kind === 'more' ? ' more' : '')}
                style={{ left: menu.spots[i].x, top: menu.spots[i].y, ['--dx' as string]: `${menu.x - menu.spots[i].x}px`, ['--dy' as string]: `${menu.y - menu.spots[i].y}px`, ['--wait' as string]: `${i * 28}ms` }}
                aria-label={r.name + (r.on ? ', already on it' : '')} onClick={(e) => { e.stopPropagation(); if (menu.pinned && settled()) pick(menu, i); }}>
                {r.kind === 'more' && <b aria-hidden>+</b>}<span>{r.name}</span>{r.on && <i aria-hidden>✓</i>}
              </button>
            ))}
          </div>, document.body)}
        {note && <div key={note.n} className="hold-note" role="status">{note.text}</div>}
        {picking && <Lazy quiet><ListPicker names={[picking]} onClose={() => setPicking(undefined)} /></Lazy>}
      </>
    ),
  };
}
