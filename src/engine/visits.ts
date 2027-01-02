import { sources } from '../config/sources';
import { logEvent, setEventSource } from './events';

/**
 * Which kind of place a visitor's link came from (config/sources.ts), to see which posts bring people
 * who build decks. The first one is remembered on the device and goes with the activity log; a visit
 * is logged at most once a day. Never stores the referring address or any other tag from the link.
 */
const FIRST = 'sf-source';
const LAST_VISIT = 'sf-visit-day';

export function sourceOf(loc: { search: string; host: string }, referrer: string): string {
  const q = new URLSearchParams(loc.search);
  const tag = q.get('from')?.toLowerCase();
  if (tag) return sources.tags.includes(tag) ? tag : 'other';
  if (q.has('d')) return 'shared-deck';
  let host = '';
  try { host = new URL(referrer).host.toLowerCase(); } catch { /* none, or unreadable */ }
  if (!host || host === loc.host) return 'direct';
  return sources.sites.find(([re]) => re.test(host))?.[1] ?? 'other';
}

/** Call once at startup, before the app reads or changes the address. */
export function noteVisit(loc: Location = location, referrer = document.referrer, now = new Date(), /** A reload of your own open deck, whose address is its share link. */ own = false) {
  const q = new URLSearchParams(loc.search);
  // Coming back from a Google or Discord sign-in isn't a visit from them.
  const signIn = /[?&#](code|error_description)=/.test(loc.search + loc.hash);
  const src = own ? 'direct' : sourceOf(loc, referrer);
  if (q.has('from')) { // so a copied or bookmarked address doesn't carry the tag on
    const u = new URL(loc.href);
    u.searchParams.delete('from');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  }
  try {
    let first = localStorage.getItem(FIRST);
    if (!first) {
      // Here before this was added (they already have a server account): we can't know where from.
      const known = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k));
      first = known ? 'before' : signIn ? 'direct' : src;
      localStorage.setItem(FIRST, first);
    }
    setEventSource(first);
    const day = now.toISOString().slice(0, 10);
    if (signIn || localStorage.getItem(LAST_VISIT) === day) return;
    localStorage.setItem(LAST_VISIT, day);
    logEvent('visit', undefined, { data: { now: src } });
  } catch { /* storage blocked: skip it rather than count every load as someone new */ }
}
