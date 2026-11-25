import { tuning } from '../config/tuning';

let scryfallQueue: Promise<unknown> = Promise.resolve();

/** Serialises Scryfall requests with the polite delay Scryfall asks for. */
export function scryfallFetch(url: string, init?: RequestInit): Promise<Response> {
  const run = scryfallQueue.then(async () => {
    const res = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) } });
    await new Promise((r) => setTimeout(r, tuning.network.scryfallDelayMs));
    return res;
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
