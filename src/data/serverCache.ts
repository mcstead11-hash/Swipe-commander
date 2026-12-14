import { tuning } from '../config/tuning';
import { fetchWithTimeout } from './http';

/**
 * SwipeForge's own copy of card-site answers (supabase/functions/card-cache): EDHREC commander pages
 * and Scryfall searches. Only asked when the site itself fails, so a slow or down source doesn't
 * leave the feed empty. Returns the site's JSON as it was last seen, or null.
 */
export async function fromServerCache<T = unknown>(url: string): Promise<T | null> {
  const base = tuning.network.serverCache;
  if (!base) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    // A plain GET with no custom headers: no CORS preflight, so one round trip.
    const res = await fetchWithTimeout(`${base}?url=${encodeURIComponent(url)}`, undefined, tuning.network.serverCacheTimeoutMs);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Which sites the server copy serves (the function checks the same list). */
export function serverCacheable(url: string): boolean {
  return /^https:\/\/json\.edhrec\.com\/pages\/[a-z0-9/_-]+\.json$/.test(url)
    || /^https:\/\/api\.scryfall\.com\/cards\/search\?/.test(url);
}
