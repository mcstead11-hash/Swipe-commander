import { lazy, Suspense, type ComponentType } from 'react';
import { Loader } from './Loader';
import { reportError } from '../engine/errorLog';

/**
 * A screen that loads its code only when first shown, so the app's first download stays small.
 * Wrap the result in <Lazy> (or any Suspense) where it renders.
 */
export function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(async () => ({ default: (await loadChunk(load))[name] as ComponentType<any> })) as unknown as M[K];
}

const RELOADED = 'sf-chunk-reload';
/**
 * A screen's code, tried twice. After a deploy the old files are gone, so a phone still running the old
 * build can't fetch them: reload once onto the new build (once per session, so it can't loop).
 */
export async function loadChunk<M>(load: () => Promise<M>): Promise<M> {
  try { return await load(); } catch { /* a hiccup: once more */ }
  try { return await load(); } catch (e) {
    reportError('error', e, { place: 'screen code' });
    let tried = false;
    try { tried = sessionStorage.getItem(RELOADED) === '1'; sessionStorage.setItem(RELOADED, '1'); } catch { tried = true; }
    if (!tried) { location.reload(); return new Promise<M>(() => undefined); }
    throw e;
  }
}

export function Lazy({ children, quiet }: { children: React.ReactNode; quiet?: boolean }) {
  return <Suspense fallback={quiet ? null : <Loader what="screen code" />}>{children}</Suspense>;
}

/** Start loading screens in the background once the first screen is up, so opening them later is instant. */
export function warmScreens(loads: (() => Promise<unknown>)[]) {
  const go = () => loads.forEach((l) => l().catch(() => {}));
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void };
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}
