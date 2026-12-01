import { tuning } from '../config/tuning';
import { createStore, get, set, getMany, setMany, del, clear } from 'idb-keyval';

/**
 * Simple IndexedDB key-value stores. Each store falls back to memory on its own
 * when IndexedDB fails, so a full card cache can never stop your decks saving.
 * If the app store itself can't save, listeners hear about it (a banner says so).
 */
const mem = new Map<string, unknown>();
const hasIdb = typeof indexedDB !== 'undefined';

type StoreName = 'cards' | 'meta' | 'app';
const stores = hasIdb
  ? { cards: createStore('sc-cards', 'kv'), meta: createStore('sc-meta', 'kv'), app: createStore('sc-app', 'kv') }
  : null;
const ok: Record<StoreName, boolean> = { cards: hasIdb, meta: hasIdb, app: hasIdb };

const saveListeners = new Set<(ok: boolean) => void>();
/** Hear whether the app state (your decks) saved to the device. */
export function onSave(fn: (ok: boolean) => void) { saveListeners.add(fn); return () => { saveListeners.delete(fn); }; }
const report = (store: StoreName, good: boolean) => { if (store === 'app') saveListeners.forEach((f) => f(good)); };

/** Ask the browser not to evict this site's storage (Safari clears unused sites after a week otherwise). */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

const TIMED_OUT = Symbol('timeout');
/**
 * iPhone Safari's IndexedDB sometimes stops answering (often after the app comes back from the
 * background) until the page reloads. The caches give up waiting after tuning.network.cacheTimeoutMs
 * and carry on as a miss, so a deck never hangs on its loader. Saved decks ('app') always wait.
 */
function bounded<T>(store: StoreName, p: Promise<T>): Promise<T | typeof TIMED_OUT> {
  const ms = tuning.network.cacheTimeoutMs;
  if (store === 'app' || !(ms > 0)) return p;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<typeof TIMED_OUT>((r) => { timer = setTimeout(() => r(TIMED_OUT), ms); })]).finally(() => clearTimeout(timer));
}

async function attempt<T>(store: StoreName, fn: (s: NonNullable<typeof stores>[StoreName]) => Promise<T>, fallback: () => T, write = false): Promise<T> {
  if (stores && ok[store]) {
    try {
      const v = await bounded(store, fn(stores[store]));
      if (v === TIMED_OUT) return fallback(); // slow this time: don't give up on the cache for good
      if (write) report(store, true);
      return v;
    } catch (e) {
      // Out of space in a cache: clear that cache and try once more before giving up on it.
      if (store !== 'app' && (e as DOMException)?.name === 'QuotaExceededError') {
        try { await clear(stores[store]); return await fn(stores[store]); } catch { /* fall through */ }
      }
      if (store === 'app') { if (write) report(store, false); return fallback(); } // keep trying IndexedDB for decks next time
      ok[store] = false;
    }
  }
  if (write && stores) report(store, false);
  return fallback();
}

export function kvGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  return attempt(store, (s) => get<T>(key, s), () => mem.get(store + ':' + key) as T | undefined);
}
export function kvSet(store: StoreName, key: string, val: unknown): Promise<void> {
  return attempt(store, (s) => set(key, val, s), () => { mem.set(store + ':' + key, val); }, true);
}
export function kvDel(store: StoreName, key: string): Promise<void> {
  mem.delete(store + ':' + key);
  return attempt(store, (s) => del(key, s), () => undefined);
}
export function kvGetMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]> {
  return attempt(store, (s) => getMany<T>(keys, s), () => keys.map((k) => mem.get(store + ':' + k) as T | undefined));
}
export function kvSetMany(store: StoreName, entries: [string, unknown][]): Promise<void> {
  return attempt(store, (s) => setMany(entries, s), () => { for (const [k, v] of entries) mem.set(store + ':' + k, v); }, true);
}
