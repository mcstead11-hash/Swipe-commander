import { useEffect, useRef } from 'react';

/**
 * The browser's Back (Android button, iPhone edge swipe) steps back inside the app instead of leaving it
 * (Matt 2026-12-25). Everything Back can close or leave is a layer; the browser history holds one entry per
 * layer, so Back always lands on the layer underneath. Anything new that covers the screen should call `useBack`
 * (every <Sheet> already does).
 */

/** Which layer Back takes first: whatever sits higher; within a level, the newest. */
export const LEVEL = { screen: 0, tab: 1, step: 2, over: 3 } as const;

interface Layer { level: number; seq: number; /** Steps it stands for right now. */ n: number; /** Steps it asked for. */ want: number; back: () => void }

/** The parts of the browser it needs, so tests can stand in for them. */
export interface BackHost {
  depth(): number;
  push(depth: number): void;
  go(delta: number): void;
  later(fn: () => void, ms: number): void;
  /** After a move: the entry landed on may carry an old address. */
  landed(): void;
}

/** Give up waiting for a history move the browser never reported. */
const MOVE_MS = 600;
/** Time for a step back to show up in what the screens ask for. */
const SETTLE_MS = 120;

export function createBack(host: BackHost) {
  const layers = new Set<Layer>();
  let seq = 0, queued = false, moving = 0;
  const total = () => [...layers].reduce((n, l) => n + l.n, 0);
  const top = () => [...layers].filter((l) => l.n > 0).sort((a, b) => b.level - a.level || b.seq - a.seq)[0];

  /** Make the browser history as deep as the layers are. */
  const sync = () => {
    queued = false;
    if (moving) return; // runs again once that move lands
    const want = total(), at = host.depth();
    for (let d = at + 1; d <= want; d++) host.push(d);
    if (want < at) {
      const id = moving = ++seq;
      host.go(want - at);
      host.later(() => { if (moving === id) { moving = 0; sync(); } }, MOVE_MS);
    }
  };
  // A beat later, so closing one sheet and opening the next in the same tap doesn't touch the history at all.
  const queue = () => { if (!queued) { queued = true; host.later(sync, 0); } };

  return {
    add(level: number, n: number, back: () => void) {
      const l: Layer = { level, seq: ++seq, n, want: n, back };
      layers.add(l);
      queue();
      return {
        set(next: number) { l.n = l.want = next; queue(); },
        remove() { layers.delete(l); queue(); },
      };
    },
    /** The browser moved to another entry. */
    popped() {
      if (moving) { moving = 0; host.landed(); sync(); return; } // our own tidy-up
      const at = host.depth();
      while (total() > at) { const l = top()!; l.n--; l.back(); }
      host.later(() => {
        for (const l of layers) l.n = l.want; // a layer that chose to stay open counts again
        host.landed();
        sync();
      }, SETTLE_MS);
    },
    queue,
    total,
  };
}

/** `own` marks the address of your own open deck, so a reload reopens the deck instead of the page others see. */
export interface Address { to: string; own?: string }
let address: (() => Address | undefined) | undefined;
/** What the address bar should say for the screen that's open (undefined = leave it). */
export function setAddress(fn: () => Address | undefined) { address = fn; }

const OWN = 'sfDeck';
/** The share id this history entry holds for your own open deck, if any. */
export const ownAddress = (): string | undefined => {
  const id = (history.state as Record<string, unknown> | null)?.[OWN];
  return typeof id === 'string' ? id : undefined;
};

/** Change the address bar in place. The only way the app should. */
export function putAddress({ to, own }: Address) {
  const { [OWN]: _was, ...state } = (history.state ?? {}) as Record<string, unknown>;
  history.replaceState(own ? { ...state, [OWN]: own } : state, '', to);
  matchCanonical();
}

/**
 * Phone browsers share a page's canonical link, not its address, and ours names the home page. So while the
 * address points at a deck, a builder or Browse, that tag is taken out. (Search engines read it off the plain HTML.)
 */
let canonical: Element | null | undefined;
export function matchCanonical() {
  canonical ??= document.querySelector('link[rel="canonical"]');
  if (!canonical) return;
  if (/[?&](d|u|browse)\b/.test(location.search) || /[#&]deck=/.test(location.hash)) canonical.remove();
  else if (!canonical.isConnected) document.head.append(canonical);
}

const KEY = 'sfDepth';
const back = createBack({
  depth: () => Number((history.state as Record<string, unknown> | null)?.[KEY]) || 0,
  push: (d) => history.pushState({ ...(history.state as object | null), [KEY]: d }, ''),
  go: (n) => history.go(n),
  later: (fn, ms) => { setTimeout(fn, ms); },
  landed: () => { const a = address?.(); if (a) putAddress(a); },
});
let listening = false;
/** Also run once at start-up: a reload opens on Home but keeps the old entries, which would be dead presses. */
export function listen() {
  if (listening) return;
  listening = true;
  matchCanonical();
  history.scrollRestoration = 'manual'; // screens set their own scroll; the browser's would fight it
  window.addEventListener('popstate', back.popped);
  back.queue();
}

/** Back runs `onBack` while `on`. A number asks for that many steps (a screen three rounds in = 3). */
export function useBack(on: boolean | number, onBack: () => void, level: number = LEVEL.over) {
  const n = Number(on);
  const fn = useRef(onBack);
  fn.current = onBack;
  const layer = useRef<ReturnType<typeof back.add>>();
  const open = n > 0;
  useEffect(() => {
    if (!open) return;
    listen();
    const l = layer.current = back.add(level, n, () => fn.current());
    return () => { layer.current = undefined; l.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, level]);
  useEffect(() => { layer.current?.set(n); }, [n]);
}
