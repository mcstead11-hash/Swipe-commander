/**
 * Deck-open timing bench (not part of the normal test run: LOADBENCH=1 npx vitest run tests/loadbench.test.ts).
 *
 * The cloud can't reach Scryfall or EDHREC, so this fakes both with realistic timing, scaled down
 * (SCALE real ms per simulated ms) so a run takes seconds:
 * - Scryfall answers in ~250 ms; /cards/search and /cards/collection allow 2 requests a second
 *   on average (scryfall.com/docs/api/rate-limits; modelled as a bucket allowing a short burst of
 *   LOADBENCH_BURST) and going over blocks every request for 30 s (HTTP 429).
 * - EDHREC answers in ~600 ms. The on-device cache (IndexedDB) takes ~15 ms a read.
 * It opens one deck the way a person would over a week: first open, reopen later that day,
 * the next day, and eight days later, restarting the app (fresh memory, same device cache) each time.
 * Reports how long the loader shows, Scryfall requests on the critical path, and any 429s.
 */
import { describe, it, vi, expect } from 'vitest';

const SCALE = Number(process.env.LOADBENCH_SCALE || 0.05); // real ms per simulated ms
const sim = (ms: number) => ms * SCALE;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const g = globalThis as any;

// Device cache that survives an app restart (vi.resetModules), with IndexedDB-like latency.
g.__idb ??= new Map<string, Map<string, unknown>>();
vi.mock('idb-keyval', () => {
  const s = (st: string) => { const m = g.__idb as Map<string, Map<string, unknown>>; if (!m.has(st)) m.set(st, new Map()); return m.get(st)!; };
  const lag = () => new Promise((r) => setTimeout(r, 15 * SCALE));
  const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
  return {
    createStore: (db: string) => db,
    get: async (k: string, st: string) => { await lag(); return clone(s(st).get(k)); },
    set: async (k: string, v: unknown, st: string) => { await lag(); s(st).set(k, clone(v)); },
    getMany: async (ks: string[], st: string) => { await lag(); return ks.map((k) => clone(s(st).get(k))); },
    setMany: async (es: [string, unknown][], st: string) => { await lag(); for (const [k, v] of es) s(st).set(k, clone(v)); },
    del: async (k: string, st: string) => { s(st).delete(k); },
    clear: async (st: string) => { s(st).clear(); },
  };
});
g.indexedDB ??= {};

// ---- fake Scryfall + EDHREC -------------------------------------------------
let offsetDays = 0;
const realNow = Date.now.bind(Date);
vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offsetDays * 86400e3);

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const raw = (name: string, land = false) => ({
  object: 'card', name, id: name, oracle_id: name, mana_cost: '{1}{G}', cmc: 2, type_line: land ? 'Land' : 'Creature — Elf',
  oracle_text: 'Whenever a land you control enters, create a 1/1 token.', colors: ['G'], color_identity: ['G'], image_uris: { normal: 'x' },
  prices: { usd: '0.5' }, edhrec_rank: (hash(name) % 20000) + 1, keywords: [], legalities: { commander: 'legal', paupercommander: 'not_legal' },
  rarity: 'rare', set: 'abc', layout: 'normal', scryfall_uri: '',
});
type Stats = { fg: number; total: number; r429: number; times: number[] };
const stats: Stats = { fg: 0, total: 0, r429: 0, times: [] };
let blockedUntil = 0;
const BURST = Number(process.env.LOADBENCH_BURST || 10);
let bucket = BURST;
let bucketAt = 0;
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
let inflight = 0;
let lastReqAt = 0;
async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  inflight++;
  lastReqAt = realNow();
  try { return await fakeFetchInner(input, init); } finally { inflight--; }
}
async function fakeFetchInner(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (url.includes('json.edhrec.com')) {
    await sleep(sim(600));
    return json({ container: { json_dict: { cardlists: [{ cardviews: Array.from({ length: 450 }, (_, i) => ({ name: `Pop ${i}`, synergy: (i % 7) / 10, num_decks: 1000 - i, potential_decks: 2000 })) }] } }, panels: { taglinks: [] } });
  }
  if (!url.includes('api.scryfall.com')) return new Response('', { status: 404 });
  stats.total++;
  const t = realNow();
  const limited = /\/cards\/(search|collection|named|random)/.test(url);
  if (t < blockedUntil) { stats.r429++; await sleep(sim(40)); return new Response('', { status: 429 }); }
  if (limited) {
    // Token bucket: a short burst is tolerated, the average must stay at 2 a second.
    bucket = Math.min(BURST, bucket + ((t - bucketAt) / sim(1000)) * 2);
    bucketAt = t;
    if (bucket < 1) { if (process.env.LOADBENCH_DEBUG) process.stderr.write(`429 at ${url.slice(0, 120)}\n`); blockedUntil = t + sim(30_000); stats.r429++; await sleep(sim(40)); return new Response('', { status: 429 }); }
    bucket -= 1;
  }
  if (url.includes('/cards/collection')) {
    await sleep(sim(300));
    const ids: { name: string }[] = JSON.parse(String(init?.body)).identifiers;
    return json({ data: ids.map((i) => raw(i.name.replace(/\b\w/g, (c) => c.toUpperCase()), /^(plains|island|swamp|mountain|forest|wastes)$/i.test(i.name))) });
  }
  if (url.includes('/cards/search')) {
    await sleep(sim(250));
    const u = new URL(url);
    const q = u.searchParams.get('q') || '';
    const page = Number(u.searchParams.get('page') || 1);
    if (q.includes('game:paper')) return json({ data: [], has_more: false }); // price lookups: nothing cheaper
    const land = /(^|\s)t:land/.test(q) && !q.includes('-t:land');
    const h = hash(q);
    // Half the results are popular cards many searches share, half are this search's own.
    const data = Array.from({ length: 175 }, (_, i) => raw(i % 2 ? `Pop ${(h + i * 7 + page * 31) % 900}` : `${land ? 'Land' : 'Card'} ${h % 100000}-${page}-${i}`, land && i % 2 === 0));
    return json({ data, has_more: page < 3, next_page: `https://api.scryfall.com/cards/search?page=${page + 1}&q=${encodeURIComponent(q)}` });
  }
  await sleep(sim(150));
  return new Response('', { status: 404 });
}
globalThis.fetch = fakeFetch as typeof fetch;

let deckN = 0;
async function session(label: string, days: number, deckId?: string): Promise<string> {
  offsetDays = days;
  vi.resetModules();
  const { tuning } = await import('../src/config/tuning');
  tuning.network.scryfallDelayMs = sim(100);
  tuning.network.retryBaseMs = sim(800);
  tuning.network.timeoutMs = sim(15_000);
  tuning.network.loadTimeoutMs = 10 * 60_000;
  if ('scryfallLimitedGapMs' in tuning.network) (tuning.network as any).scryfallLimitedGapMs = sim((tuning.network as any).scryfallLimitedGapMs);
  if ('retryAfterCapMs' in tuning.network) (tuning.network as any).retryAfterCapMs = sim((tuning.network as any).retryAfterCapMs);
  const { useStore } = await import('../src/state/store');
  const http = await import('../src/data/http');
  const s = useStore.getState();
  await s.hydrate();
  let id = deckId;
  if (!id) {
    const d = s.createDeck({ commanders: [deckN++ ? 'Other Cmdr' : 'Bench Cmdr'], spice: 3, bracket: 3, vision: { picks: [], features: [], goalFeatures: ['otag:landfall', 'otag:token-doubler', 'otag:sacrifice-outlet'] } } as any);
    useStore.getState().updateDeck({ cards: Array.from({ length: 20 }, (_, i) => ({ name: `Pop ${i * 3}`, addedAt: 0 })) } as any);
    id = d.id;
  }
  const before = { ...stats };
  const t0 = realNow();
  // First card on screen = the pool has cards (the feed shows one as soon as it does).
  let firstAt = 0;
  const unsub = useStore.subscribe((st) => { if (!firstAt && st.poolCards.length) firstAt = realNow(); });
  await useStore.getState().openDeck(id);
  const loaderDone = realNow();
  unsub();
  const fgReqs = stats.total - before.total;
  // Background work (otag tagging, prices, refreshes) until the Scryfall queue is quiet.
  for (let quiet = 0; quiet < 6 && realNow() - t0 < sim(240_000);) {
    await sleep(sim(500));
    const q = http.scryfallQueued();
    quiet = q.now + q.fg + q.bg === 0 && inflight === 0 && realNow() - lastReqAt > sim(2000) ? quiet + 1 : 0;
  }
  const bgDone = realNow();
  const secs = (ms: number) => (ms / SCALE / 1000).toFixed(1) + 's';
  process.stderr.write(`${label.padEnd(22)} loader ${secs(loaderDone - t0).padStart(6)} | first cards ${secs((firstAt || loaderDone) - t0).padStart(6)} | requests before ready ${String(fgReqs).padStart(3)} | background done ${secs(bgDone - t0).padStart(6)} | total requests ${String(stats.total - before.total).padStart(4)} | 429s ${stats.r429 - before.r429} | pool ${useStore.getState().poolCards.length}\n`);
  return id;
}

describe.runIf(process.env.LOADBENCH)('deck open timing', () => {
  it('opens a deck over a week', async () => {
    const id = await session('first open', 0);
    await session('reopen same day', 0.2, id);
    await session('next day', 1.2, id);
    await session('eight days later', 8.3, id);
    await session('new deck, same colors', 8.4);
    await session('a month later', 40, id);
    expect(true).toBe(true);
  }, 600_000);
});
