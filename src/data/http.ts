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

export type FetchOpts = {
  /** Background work (tagging the pool, budget prices) waits behind anything the screen is waiting on. */
  background?: boolean;
  /** The first cards a new deck can show: goes ahead of everything else queued, so swiping starts while the rest loads. */
  urgent?: boolean;
};

/**
 * Lanes into one polite Scryfall queue (urgent, foreground, background). Requests run one at a time with
 * the delay Scryfall asks for, and a waiting foreground request always goes
 * before any background one, so opening a deck never sits behind a hundred
 * queued pool-tagging searches from the last deck.
 */
const lanes: { now: (() => Promise<void>)[]; fg: (() => Promise<void>)[]; bg: (() => Promise<void>)[] } = { now: [], fg: [], bg: [] };
let pumping = false;
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const job = lanes.now.shift() || lanes.fg.shift() || lanes.bg.shift();
      if (!job) break;
      await job();
    }
  } finally {
    pumping = false;
  }
}
/** Requests waiting in each lane (tests and debugging). */
export const scryfallQueued = () => ({ now: lanes.now.length, fg: lanes.fg.length, bg: lanes.bg.length });

/**
 * Scryfall's hard limits (scryfall.com/docs/api/rate-limits): card searches, collection, named and
 * random lookups allow 2 requests a second; everything else 10. Going over answers 429 and blocks
 * every request for 30 seconds, which is what made some deck opens hang. Requests are spaced by
 * when they start, per kind, so the queue runs as fast as Scryfall allows and never faster.
 */
const LIMITED = /\/cards\/(search|collection|named|random)\b/;
const lastStart = { limited: -Infinity, other: -Infinity };
/** After a 429, nothing is sent until then (hammering a blocked API only keeps it blocked). */
let coolUntil = 0;
async function paced(url: string) {
  const N = tuning.network;
  const kind = LIMITED.test(url) ? 'limited' : 'other';
  const gap = kind === 'limited' ? N.scryfallLimitedGapMs : N.scryfallDelayMs;
  for (;;) {
    const now = Date.now();
    const wait = Math.max(lastStart[kind] + gap, lastStart.limited + N.scryfallDelayMs, lastStart.other + N.scryfallDelayMs, coolUntil) - now;
    if (wait <= 0) break;
    await sleep(wait);
  }
  lastStart[kind] = Date.now();
}

/**
 * Serialises Scryfall requests, paced to Scryfall's rate limits (above).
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
          await paced(url);
          res = await fetchWithTimeout(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) } });
          err = undefined;
          if (res.status !== 429 && res.status < 500) break;
          const after = Number(res.headers.get('Retry-After'));
          const wait = after > 0 ? Math.min(after * 1000, N.retryAfterCapMs) : N.retryBaseMs * 2 ** attempt;
          if (res.status === 429) coolUntil = Math.max(coolUntil, Date.now() + wait);
          await sleep(wait);
        } catch (e) {
          err = e;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
          await sleep(N.retryBaseMs * 2 ** attempt);
        }
      }
      if (err || !res || res.status === 429 || res.status >= 500) scryfallFailures++;
      if (err) reject(err);
      else resolve(res!);
    };
    (opts.urgent ? lanes.now : opts.background ? lanes.bg : lanes.fg).push(job);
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
