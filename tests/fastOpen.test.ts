import { describe, it, expect, afterEach, vi } from 'vitest';
import { tuning } from '../src/config/tuning';
import { search, getCards, seedCards } from '../src/data/cards';
import { scryfallFetch, scryfallQueued } from '../src/data/http';
import { kvSet } from '../src/data/cache';
import { card } from './fixtures';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; vi.restoreAllMocks(); });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idle = async () => { for (let i = 0; i < 50 && (scryfallQueued().now + scryfallQueued().fg + scryfallQueued().bg); i++) await sleep(5); await sleep(120); for (let i = 0; i < 50 && (scryfallQueued().now + scryfallQueued().fg + scryfallQueued().bg); i++) await sleep(5); await sleep(80); };
const raw = (name: string) => ({ name, id: name, oracle_id: name, type_line: 'Creature — Elf', color_identity: ['G'], legalities: { commander: 'legal' }, rarity: 'common', prices: { usd: '1' } });

describe('Scryfall rate limits', () => {
  it('spaces card searches and collection lookups to Scryfall’s 2 a second (by start time)', async () => {
    const was = tuning.network.scryfallLimitedGapMs;
    tuning.network.scryfallLimitedGapMs = 120;
    const starts: { url: string; at: number }[] = [];
    globalThis.fetch = (async (u: string) => { starts.push({ url: String(u), at: Date.now() }); return new Response('{}', { status: 200 }); }) as typeof fetch;
    await Promise.all([
      scryfallFetch('https://api.scryfall.com/cards/search?q=a'),
      scryfallFetch('https://api.scryfall.com/cards/autocomplete?q=ab'),
      scryfallFetch('https://api.scryfall.com/cards/collection', { method: 'POST' }),
      scryfallFetch('https://api.scryfall.com/cards/search?q=b'),
    ]);
    tuning.network.scryfallLimitedGapMs = was;
    const limited = starts.filter((s) => !s.url.includes('autocomplete'));
    for (let i = 1; i < limited.length; i++) expect(limited[i].at - limited[i - 1].at).toBeGreaterThanOrEqual(110);
    // Autocomplete has the looser 10-a-second limit, so it doesn't wait out the search gap.
    expect(starts[1].at - starts[0].at).toBeLessThan(110);
  });

  it('after a 429, holds every request until the wait is over', async () => {
    let n = 0;
    const at: number[] = [];
    globalThis.fetch = (async () => { at.push(Date.now()); return ++n === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '0.08' } }) : new Response('{}', { status: 200 }); }) as typeof fetch;
    const was = { gap: tuning.network.scryfallLimitedGapMs, d: tuning.network.scryfallDelayMs };
    // Starts 15ms apart: the 429 is back before the next request may start, so that one waits it out.
    Object.assign(tuning.network, { scryfallLimitedGapMs: 15, scryfallDelayMs: 15 });
    await Promise.all([scryfallFetch('https://api.scryfall.com/cards/search?q=x'), scryfallFetch('https://api.scryfall.com/cards/autocomplete?q=yy')]);
    Object.assign(tuning.network, { scryfallLimitedGapMs: was.gap, scryfallDelayMs: was.d });
    expect(at.length).toBe(3);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(70);
  });
});

describe('Scryfall replies overlap', () => {
  it('slow replies overlap (up to scryfallConcurrency open), while starts stay paced', async () => {
    const was = { gap: tuning.network.scryfallLimitedGapMs, d: tuning.network.scryfallDelayMs };
    Object.assign(tuning.network, { scryfallLimitedGapMs: 20, scryfallDelayMs: 0 });
    let open = 0, most = 0;
    const starts: number[] = [];
    globalThis.fetch = (async () => { starts.push(Date.now()); most = Math.max(most, ++open); await sleep(100); open--; return new Response('{}', { status: 200 }); }) as typeof fetch;
    const t0 = Date.now();
    await Promise.all([1, 2, 3, 4, 5, 6].map((i) => scryfallFetch(`https://api.scryfall.com/cards/search?q=o${i}`)));
    const took = Date.now() - t0;
    Object.assign(tuning.network, { scryfallLimitedGapMs: was.gap, scryfallDelayMs: was.d });
    expect(most).toBe(tuning.network.scryfallConcurrency);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(18);
    expect(took).toBeLessThan(6 * 100); // one after another would take 600ms+
  });
});

describe('reopening a deck uses what the device already has', () => {
  it('a day-old saved search answers at once and is asked again in the background', async () => {
    tuning.network.scryfallLimitedGapMs = 0;
    const q = 'otag:swr-test id<=g';
    seedCards([card('Swr One', { rarity: 'common', fetchedAt: Date.now() })]);
    await kvSet('meta', `search:edhrec:1:${q}`, { at: Date.now() - 2 * 86400e3, names: ['Swr One'] });
    const calls: { url: string; at: number }[] = [];
    globalThis.fetch = (async (u: string) => {
      calls.push({ url: String(u), at: Date.now() });
      await sleep(60); // a slow answer: the saved one must not wait for it
      return new Response(JSON.stringify({ data: [raw('Swr One'), raw('Swr Two')], has_more: false }), { status: 200 });
    }) as typeof fetch;
    const t0 = Date.now();
    const got = await search(q, 1);
    expect(got.map((c) => c.name)).toEqual(['Swr One']); // the saved answer, without waiting
    expect(Date.now() - t0).toBeLessThan(50);
    await idle();
    expect(calls.some((c) => c.url.includes('swr-test'))).toBe(true); // refreshed behind the scenes
    expect((await search(q, 1)).map((c) => c.name)).toEqual(['Swr One', 'Swr Two']); // next time: the fresh answer
  });

  it('a saved search older than searchStaleDays is asked again before answering', async () => {
    tuning.network.scryfallLimitedGapMs = 0;
    const q = 'otag:old-test id<=g';
    await kvSet('meta', `search:edhrec:1:${q}`, { at: Date.now() - (tuning.network.searchStaleDays + 1) * 86400e3, names: ['Gone Card'] });
    globalThis.fetch = (async () => new Response(JSON.stringify({ data: [raw('Old Fresh')], has_more: false }), { status: 200 })) as typeof fetch;
    expect((await search(q, 1)).map((c) => c.name)).toEqual(['Old Fresh']);
  });

  it('week-old cards are used as they are and refreshed in the background; incomplete ones are fetched first', async () => {
    tuning.network.scryfallLimitedGapMs = 0;
    const old = Date.now() - (tuning.budget.priceMaxAgeDays + 1) * 86400e3;
    await kvSet('cards', 'wk old', card('Wk Old', { rarity: 'rare', fetchedAt: old, priceUsd: 5 }));
    await kvSet('cards', 'wk bare', card('Wk Bare', { rarity: undefined, fetchedAt: old }));
    const asked: string[][] = [];
    globalThis.fetch = (async (_u: string, init?: RequestInit) => {
      const names = JSON.parse(String(init?.body)).identifiers.map((i: { name: string }) => i.name);
      asked.push(names);
      return new Response(JSON.stringify({ data: names.map((n: string) => raw(n === 'wk old' ? 'Wk Old' : 'Wk Bare')) }), { status: 200 });
    }) as typeof fetch;
    const m = await getCards(['Wk Old', 'Wk Bare']);
    expect(m.get('wk old')?.priceUsd).toBe(5); // the cached copy, right away
    expect(asked).toEqual([['wk bare']]); // only the incomplete one held the answer up
    expect(m.get('wk bare')?.rarity).toBe('common');
    await idle();
    expect(asked).toContainEqual(['wk old']); // the old one, refreshed in the background
  });
});
