import { createStore, get, set, getMany, setMany, del } from 'idb-keyval';

/** Simple IndexedDB key-value stores. Falls back to memory if IDB is unavailable. */
const mem = new Map<string, unknown>();
let idbOk = typeof indexedDB !== 'undefined';

const stores = idbOk
  ? { cards: createStore('sc-cards', 'kv'), meta: createStore('sc-meta', 'kv'), app: createStore('sc-app', 'kv') }
  : null;
type StoreName = 'cards' | 'meta' | 'app';

export async function kvGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  if (stores && idbOk) {
    try { return await get<T>(key, stores[store]); } catch { idbOk = false; }
  }
  return mem.get(store + ':' + key) as T | undefined;
}
export async function kvSet(store: StoreName, key: string, val: unknown): Promise<void> {
  if (stores && idbOk) {
    try { return await set(key, val, stores[store]); } catch { idbOk = false; }
  }
  mem.set(store + ':' + key, val);
}
export async function kvDel(store: StoreName, key: string): Promise<void> {
  if (stores && idbOk) {
    try { return await del(key, stores[store]); } catch { idbOk = false; }
  }
  mem.delete(store + ':' + key);
}
export async function kvGetMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]> {
  if (stores && idbOk) {
    try { return await getMany<T>(keys, stores[store]); } catch { idbOk = false; }
  }
  return keys.map((k) => mem.get(store + ':' + k) as T | undefined);
}
export async function kvSetMany(store: StoreName, entries: [string, unknown][]): Promise<void> {
  if (stores && idbOk) {
    try { return await setMany(entries, stores[store]); } catch { idbOk = false; }
  }
  for (const [k, v] of entries) mem.set(store + ':' + k, v);
}
