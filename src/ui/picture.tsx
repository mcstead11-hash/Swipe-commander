import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { releaseImage } from './imageMemory';

/**
 * One card picture's health. Card pictures all come from Scryfall's image host, which sometimes stalls for
 * everyone (Matt 2026-12-12: every picture blank or stuck for ~17s before failing). Rather than an empty box,
 * a picture counts as down when it fails twice or still hasn't arrived after tuning.images.slowMs, and the
 * caller shows the card's text instead. While down it is re-tried quietly in the background, and the picture
 * comes back on its own once the host answers again.
 */
/** `waitForSlow: false` for lazy-loaded pictures, which may not even start loading until scrolled to. */
export function usePicture(src: string | undefined, waitForSlow = true) {
  const [s, set] = useState<{ src?: string; tries: number; down: boolean; loaded: boolean; url?: string }>({ src, tries: 0, down: false, loaded: false });
  const cur = s.src === src ? s : { src, tries: 0, down: false, loaded: false };
  if (cur !== s) set(cur); // new picture: start fresh (render-time reset, no blank frame in between)
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  // Slow host: give up waiting after slowMs and show the text version.
  useEffect(() => {
    if (!src || !waitForSlow || cur.loaded || cur.down) return;
    const t = setTimeout(() => set((x) => (x.src === src && !x.loaded ? { ...x, down: true } : x)), tuning.images.slowMs);
    return () => clearTimeout(t);
  }, [src, waitForSlow, cur.loaded, cur.down]);

  // Down: keep checking in the background; once it loads, swap the picture back in.
  useEffect(() => {
    if (!src || !cur.down) return;
    let n = 0;
    let probe: HTMLImageElement | null = null;
    const check = () => {
      if (n++ >= tuning.images.probeTries) return;
      // A fresh address each time, so a probe never just waits on the stalled request it would otherwise join.
      const url = withParam(src, 'p=' + n);
      probe = new Image();
      probe.onload = () => {
        releaseImage(probe);
        if (alive.current) set((x) => (x.src === src ? { ...x, down: false, loaded: true, tries: 0, url } : x));
      };
      probe.src = url;
    };
    const t = setInterval(check, tuning.images.probeEveryMs);
    return () => { clearInterval(t); if (probe) { probe.onload = null; releaseImage(probe); } };
  }, [src, cur.down]);

  const onLoad = () => set((x) => (x.src === src ? { ...x, loaded: true } : x));
  // A failed picture (flaky phone signal) gets one quick retry before it counts as down.
  const onError = () => {
    if (!src) return;
    if (cur.tries === 0) setTimeout(() => alive.current && set((x) => (x.src === src && !x.down ? { ...x, tries: 1 } : x)), 1200);
    else set((x) => (x.src === src ? { ...x, down: true } : x));
  };
  const url = cur.url || (src && cur.tries ? withParam(src, 'retry=1') : src);
  return { down: !src || cur.down, url, tries: cur.tries, onLoad, onError };
}

const withParam = (src: string, p: string) => src + (src.includes('?') ? '&' : '?') + p;

/** A picture that isn't ready yet fades in once it is; one the browser already has just shows. Styles: Motion, in styles.css. */
const waitForPicture = (el: HTMLImageElement | null) => { if (el && !el.complete) el.classList.add('pic-wait'); };

/** A plain card <img> that turns into `fallback` (usually the card's name) when the picture is down. */
export function Pic({ src, fallback, ...rest }: { src?: string; fallback: React.ReactNode } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onLoad' | 'onError'>) {
  const pic = usePicture(src, rest.loading !== 'lazy');
  if (pic.down) return <>{fallback}</>;
  return <img key={pic.tries} {...rest} ref={waitForPicture} src={pic.url} onLoad={(e) => { e.currentTarget.classList.replace('pic-wait', 'pic-in'); pic.onLoad(); }} onError={pic.onError} />;
}
