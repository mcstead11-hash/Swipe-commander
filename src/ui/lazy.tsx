import { lazy, Suspense, type ComponentType } from 'react';
import { Loader } from './Loader';

/**
 * A screen that loads its code only when first shown, so the app's first download stays small.
 * Wrap the result in <Lazy> (or any Suspense) where it renders.
 */
export function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType<any> })) as unknown as M[K];
}

export function Lazy({ children, quiet }: { children: React.ReactNode; quiet?: boolean }) {
  return <Suspense fallback={quiet ? null : <Loader />}>{children}</Suspense>;
}

/** Start loading screens in the background once the first screen is up, so opening them later is instant. */
export function warmScreens(loads: (() => Promise<unknown>)[]) {
  const go = () => loads.forEach((l) => l().catch(() => {}));
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void };
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}
