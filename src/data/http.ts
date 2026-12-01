import { tuning } from '../config/tuning';

/** Scryfall requests that failed for good (after retries) since the page loaded. Lets callers tell "nothing found" from "couldn't ask". */
export let scryfallFailures = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch() that gives up after `ms` (a stalled phone connection otherwise hangs for minutes). */
export async function fetchWithTimeout(url: string, init?: RequestInit, ms = tuning.network.timeoutMs): Promise<Response> {
  if (typeof AbortController === 'undefined' || !(ms > 0)) return fetch(url, init);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  // A caller's own signal still cancels it.
  const outer = init?.signal;
  if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', () => ctl.abort(), { once: true }); }
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export type FetchOpts = { /** Background work (tagging the pool, budget prices) waits behind anything the screen is waiting on. */ background?: boolean };

/**
 * Two lanes into one polite Scryfall queue. Requests run one at a time with
 * the delay Scryfall asks for, and a waiting foreground request always goes
 * before any background one, so opening a deck never sits behind a hundred
 * queued pool-tagging searches from the last deck.
 */
const lanes: { fg: (() => Promise<void>)[]; bg: (() => Promise<void>)[] } = { fg: [], bg: [] };
let pumping = false;
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const job = lanes.fg.shift() || lanes.bg.shift();
      if (!job) break;
      await job();
    }
  } finally {
    pumping = false;
  }
}
/** Requests waiting in each lane (tests and debugging). */
export const scryfallQueued = () => ({ fg: lanes.fg.length, bg: lanes.bg.length });

/**
 * Serialises Scryfall requests with the polite delay Scryfall asks for.
 * Busy (429) and server errors (5xx) back off and retry a few times, so a
 * hiccup doesn't quietly leave a deck with a tiny pool. Each try times out
 * (tuning.network.timeoutMs), so one stalled request can't block the queue.
 */
export function scryfallFetch(url: string, init?: RequestInit, opts: FetchOpts = {}): Promise<Response> {
  const N = tuning.network;
  return new Promise<Response>((resolve, reject) => {
    const job = async () => {
      let res: Response | undefined;
      let err: unknown;
      for (let attempt = 0; attempt <= N.retries; attempt++) {
        try {
          res = await fetchWithTimeout(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) } });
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
      if (err) reject(err);
      else resolve(res!);
    };
    (opts.background ? lanes.bg : lanes.fg).push(job);
    void pump();
  });
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetchWithTimeout(url, init);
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
