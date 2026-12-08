import { tuning } from '../config/tuning';

/**
 * Card pictures are the one thing that grows while you swipe: each new card is a fresh ~1.3 MB decoded
 * bitmap. Desktop browsers drop old ones under pressure, but iPhone WebKit (Safari and Chrome on iOS) keeps a
 * picture decoded for as long as any <img> or Image() that used it is still alive, and detached elements only
 * die at the next JS garbage collection, which a small JS heap rarely triggers. Swipe fast and dozens pile up
 * until iOS kills the tab ("Can't open this page"). So every picture the swipe screen makes is let go of
 * explicitly as soon as it's off screen, and only a few are kept decoded ahead.
 */

type Img = { src: string; decoding?: string; decode?: () => Promise<void> };

/** A 1x1 transparent GIF. Pointing a picture at it drops its hold on the big one. (Removing the src attribute
 *  instead left the elements stuck in memory in Chromium, so it's this old trick.) */
export const BLANK_IMG = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** Let the browser free a picture now instead of at some later garbage collection. */
export function releaseImage(img: Img | null | undefined) {
  if (!img || !img.src || img.src === BLANK_IMG) return;
  try { img.src = BLANK_IMG; } catch { /* already gone */ }
}

/** How many decoded pictures are kept warm ahead of the swipe card (the next few cards plus a DFC back). */
export const warmCap = () => Math.max(2, tuning.feed.lookahead + 2);

let make: () => Img = () => new Image();
/** Tests swap in a fake Image. */
export function setImageFactory(f: () => Img) { make = f; warmed.clear(); }

/** Decoded pictures kept alive so the next card never waits on the decoder (oldest released first). */
const warmed = new Map<string, Img>();
export function warm(src: string) {
  if (!src) return;
  const hit = warmed.get(src);
  if (hit) { warmed.delete(src); warmed.set(src, hit); return; } // still wanted: move to the young end
  const img = make();
  img.decoding = 'async';
  img.src = src;
  img.decode?.().catch(() => undefined);
  warmed.set(src, img);
  while (warmed.size > warmCap()) {
    const [old, el] = warmed.entries().next().value!;
    warmed.delete(old);
    releaseImage(el);
  }
}
export const warmedCount = () => warmed.size;
