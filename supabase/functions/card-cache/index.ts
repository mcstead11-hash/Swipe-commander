// SwipeForge card cache (Matt 2026-12-14): our own copy of EDHREC commander pages and Scryfall
// searches. The app asks here only when the site itself fails (src/data/serverCache.ts), so a slow
// or down source never leaves the feed empty. Deployed with verify_jwt off: read-only, allowlisted,
// and it only ever returns what those two public sites said.
//
//   GET ?url=<EDHREC page or Scryfall search URL>  fresh copy, else ask the site, else the last copy (any age)
//   GET ?warm=1                                     refresh the most-built commanders' EDHREC pages (at most once a day)
//
// Table public.source_cache (supabase/migrations/20261214_reliability.sql) has no API grants: only
// this function (service role) reads and writes it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const EDHREC = /^https:\/\/json\.edhrec\.com\/pages\/[a-z0-9/_-]+\.json$/;
const SCRYFALL = /^https:\/\/api\.scryfall\.com\/cards\/search\?/;
const FRESH_MS = { edhrec: 2 * 86400e3, scryfall: 86400e3 };
const MAX_BYTES = 3_000_000;
const WARM_EVERY_MS = 20 * 3600e3;
const WARM_COUNT = 60;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });

/** EDHREC pages are big; keep only what the app reads. */
function slimEdhrec(j: any) {
  if (typeof j?.redirect === 'string') return { redirect: j.redirect };
  const cardlists = (j?.container?.json_dict?.cardlists || []).map((l: any) => ({
    cardviews: (l.cardviews || []).map((c: any) => ({ name: c.name, synergy: c.synergy, inclusion: c.inclusion, num_decks: c.num_decks, potential_decks: c.potential_decks })),
  }));
  return { container: { json_dict: { cardlists } }, panels: { taglinks: (j?.panels?.taglinks || []).map((t: any) => ({ value: t.value, slug: t.slug })) } };
}

async function upstream(url: string): Promise<any | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json', 'User-Agent': 'SwipeForge/1.0 (getswipeforge.com)' } });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(t); }
}

async function cached(url: string) {
  const { data } = await db.from('source_cache').select('body, fetched_at').eq('key', url).maybeSingle();
  return data as { body: any; fetched_at: string } | null;
}

/** Most new Scryfall searches stored per hour: anyone can ask for any search, so the table can't be flooded. */
const SEARCHES_PER_HOUR = 400;
async function store(url: string, body: any) {
  const text = JSON.stringify(body);
  if (text.length > MAX_BYTES || url.length > 1200) return;
  if (SCRYFALL.test(url)) {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const { count } = await db.from('source_cache').select('key', { count: 'exact', head: true }).like('key', 'https://api.scryfall.com/%').gte('fetched_at', since);
    if ((count ?? 0) >= SEARCHES_PER_HOUR) return;
  }
  await db.from('source_cache').upsert({ key: url, body, fetched_at: new Date().toISOString() });
}

async function serve(url: string) {
  const kind = EDHREC.test(url) ? 'edhrec' : SCRYFALL.test(url) ? 'scryfall' : '';
  if (!kind) return json({ error: 'Not a cached site' }, 400);
  const hit = await cached(url);
  const age = hit ? Date.now() - Date.parse(hit.fetched_at) : Infinity;
  if (hit && age < FRESH_MS[kind as 'edhrec']) return json(hit.body, 200, { 'X-Cache': 'fresh' });
  const live = await upstream(url);
  if (live) {
    const body = kind === 'edhrec' ? slimEdhrec(live) : live;
    await store(url, body);
    return json(body, 200, { 'X-Cache': 'miss' });
  }
  if (hit) return json(hit.body, 200, { 'X-Cache': 'stale' });
  return json({ error: 'Not available' }, 502);
}

const slug = (names: string[]) => names.map((n) => n.split(' // ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-')).sort().join('-');

/** Refresh the most-built commanders' EDHREC pages, so the copy is there before anyone needs it. */
async function warm() {
  const last = await cached('warm:last');
  if (last && Date.now() - Date.parse(last.fetched_at) < WARM_EVERY_MS) return json({ skipped: 'warmed recently' });
  await store('warm:last', {});
  const { data } = await db.rpc('card_cache_warm_list', { n: WARM_COUNT });
  const names: string[] = (data || []).map((r: any) => r.commander).filter(Boolean);
  let ok = 0;
  for (const c of names) {
    const url = `https://json.edhrec.com/pages/commanders/${slug(c.split(' + '))}.json`;
    const live = await upstream(url);
    if (live) { await store(url, slimEdhrec(live)); ok++; }
    // Partner pages live under one name order; the other order is a redirect to it.
    const to = typeof live?.redirect === 'string' ? live.redirect.replace(/^\/?commanders\//, '').replace(/^\//, '') : '';
    if (to && /^[a-z0-9/_-]+$/.test(to)) {
      const target = `https://json.edhrec.com/pages/commanders/${to}.json`;
      const page = await upstream(target);
      if (page) await store(target, slimEdhrec(page));
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return json({ warmed: ok, of: names.length });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
  const q = new URL(req.url).searchParams;
  if (q.get('warm') === '1') return warm();
  const url = q.get('url') || '';
  return serve(url);
});
