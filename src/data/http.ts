import { tuning } from '../config/tuning';

let scryfallQueue: Promise<unknown> = Promise.resolve();

/** Scryfall requests that failed for good (after retries) since the page loaded. Lets callers tell "nothing found" from "couldn't ask". */
export let scryfallFailures = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Serialises Scryfall requests with the polite delay Scryfall asks for.
 * Busy (429) and server errors (5xx) back off and retry a few times, so a
 * hiccup doesn't quietly leave a deck with a tiny pool.
 */
export function scryfallFetch(url: string, init?: RequestInit): Promise<Response> {
  const N = tuning.network;
  const run = scryfallQueue.then(async () => {
    let res: Response | undefined;
    let err: unknown;
    for (let attempt = 0; attempt <= N.retries; attempt++) {
      try {
        res = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) } });
        err = undefined;
        if (res.status !== 429 && res.status < 500) break;
        const after = Number(res.headers.get('Retry-After'));
        await sleep(after > 0 ? Math.min(after * 1000, 10_000) : N.retryBaseMs * 2 ** attempt);
      } catch (e) {
        err = e;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        await sleep(N.retryBaseMs * 2 ** attempt);
      }
    }
    await sleep(N.scryfallDelayMs);
    if (err || !res || res.status === 429 || res.status >= 500) scryfallFailures++;
    if (err) throw err;
    return res!;
  });
  scryfallQueue = run.catch(() => undefined);
  return run;
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Prefix a URL with a CORS proxy (one set in the app wins over the tuning default). */
export function withProxy(url: string, proxy = tuning.network.corsProxy): string {
  const p = proxy.trim();
  if (!p) return url;
  return p.includes('{url}') ? p.replace('{url}', encodeURIComponent(url)) : p + encodeURIComponent(url);
}
