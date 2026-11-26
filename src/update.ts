// Auto-update: GitHub Pages caches index.html for ~10 minutes and an installed
// home-screen app can hold on to it longer, so a phone can keep running an old
// build after a deploy. We check version.json (never cached) on start and
// whenever the app comes back to the foreground, and reload once if it changed.
import { flushSave } from './state/store';

declare const __APP_VERSION__: string;

const KEY = 'sc-reloaded-for';

async function check() {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = (await res.json()) as { version?: string };
    if (!version || version === __APP_VERSION__) return;
    // Guard against a reload loop if the CDN still serves the old index.html.
    if (sessionStorage.getItem(KEY) === version) return;
    sessionStorage.setItem(KEY, version);
    await flushSave(); // don't lose the last swipe to the reload
    location.reload();
  } catch { /* offline: keep running */ }
}

export function startUpdateChecks() {
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); else void flushSave(); });
  window.addEventListener('pagehide', () => { void flushSave(); });
  setInterval(check, 5 * 60_000);
}
