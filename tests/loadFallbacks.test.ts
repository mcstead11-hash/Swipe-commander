import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { tuning } from '../src/config/tuning';
import { reportError, pendingErrors, resetErrorLog, setErrorSender, flushErrors, cleanMessage, setErrorPlace } from '../src/engine/errorLog';
import { edhrecSource } from '../src/sources/edhrec';
import { kvSet } from '../src/data/cache';
import { search } from '../src/data/cards';
import type { SourceContext } from '../src/sources/types';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
tuning.network.retryBaseMs = 1;
tuning.network.retries = 0;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;

const CACHE = tuning.network.serverCache;
const viaCache = (u: string) => u.startsWith(CACHE);
const target = (u: string) => decodeURIComponent(u.split('?url=')[1] || '');

describe('error reports', () => {
  beforeEach(() => resetErrorLog());

  it('sends each problem once per page load, with app details only', async () => {
    setErrorPlace('deck/swipe');
    reportError('crash', new TypeError('x is undefined'));
    reportError('crash', new TypeError('x is undefined'));
    reportError('stuck', 'Still loading after 20s: deck feed');
    expect(pendingErrors()).toHaveLength(2);
    const [first] = pendingErrors();
    expect(first).toMatchObject({ kind: 'crash', message: 'TypeError: x is undefined', place: 'deck/swipe' });
    for (const k of Object.keys(first)) expect(['at', 'browser', 'data', 'device', 'kind', 'message', 'online', 'place', 'version']).toContain(k);
  });

  it('drops search text from links and ignores browser noise', () => {
    expect(cleanMessage(new Error('Failed https://api.scryfall.com/cards/search?q=secret+stuff\nstack'))).toBe('Failed https://api.scryfall.com/cards/search');
    reportError('error', 'Script error.');
    reportError('error', 'ResizeObserver loop completed with undelivered notifications.');
    expect(pendingErrors()).toHaveLength(0);
  });

  it('caps how many one page load sends', () => {
    for (let i = 0; i < 100; i++) reportError('error', `problem ${i}`);
    expect(pendingErrors()).toHaveLength(tuning.errorLog.perSession);
  });

  it('keeps reports when sending fails and sends them later', async () => {
    reportError('error', 'boom');
    const sent: unknown[] = [];
    setErrorSender(async () => { throw new Error('offline'); });
    await flushErrors();
    expect(pendingErrors()).toHaveLength(1);
    setErrorSender(async (b) => { sent.push(...b); });
    await flushErrors();
    expect(sent).toHaveLength(1);
    expect(pendingErrors()).toHaveLength(0);
    setErrorSender(undefined);
  });
});

const page = (names: string[]) => ({ container: { json_dict: { cardlists: [{ cardviews: names.map((name) => ({ name, synergy: 0.2, num_decks: 50, potential_decks: 100 })) }] } }, panels: { taglinks: [] } });
const ctx = (commander: string) => ({ deck: { commanders: [commander], theme: '', cards: [] }, settings: {}, identity: [] } as unknown as SourceContext);

describe('EDHREC never leaves the feed empty when a copy exists', () => {
  it("uses SwipeForge's server copy when EDHREC is down", async () => {
    globalThis.fetch = (async (u: string) => viaCache(u) && target(u).includes('cache-cmdr')
      ? new Response(JSON.stringify(page(['Sol Ring', 'Arcane Signet'])), { status: 200 })
      : new Response('down', { status: 503 })) as typeof fetch;
    const out = await edhrecSource.gather(ctx('Cache Cmdr'));
    expect(out.map((c) => c.name)).toEqual(['Sol Ring', 'Arcane Signet']);
  });

  it('falls back to the last saved page, however old, when both are down', async () => {
    await kvSet('meta', 'edhrec:old-cmdr', { at: Date.now() - 90 * 86400e3, page: { cards: [{ name: 'Old Card', synergy: 0, inclusion: 0.5 }], themes: [] } });
    globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch;
    const out = await edhrecSource.gather(ctx('Old Cmdr'));
    expect(out.map((c) => c.name)).toEqual(['Old Card']);
  });

  it('counts as a failed source (so the app says so and offers Retry) when nothing is available', async () => {
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
    await expect(edhrecSource.gather(ctx('Nowhere Cmdr'))).rejects.toThrow();
  });

  it('a commander EDHREC has no page for is just empty, not a failure', async () => {
    globalThis.fetch = (async () => new Response('nope', { status: 404 })) as typeof fetch;
    await expect(edhrecSource.gather(ctx('Brand New Cmdr'))).resolves.toEqual([]);
  });
});

describe('Scryfall searches fall back too', () => {
  it("uses the server copy when Scryfall doesn't answer", async () => {
    const raw = { object: 'card', name: 'Cached Elf', layout: 'normal', type_line: 'Creature — Elf', oracle_text: '', color_identity: ['G'], colors: ['G'], legalities: { commander: 'legal' }, games: ['paper'], set_type: 'core', rarity: 'common', cmc: 1, mana_cost: '{G}', image_uris: { normal: 'x' }, prices: {} };
    const asked = vi.fn();
    globalThis.fetch = (async (u: string) => {
      if (viaCache(u)) { asked(target(u)); return new Response(JSON.stringify({ data: [raw], has_more: false }), { status: 200 }); }
      return new Response('busy', { status: 503 });
    }) as typeof fetch;
    const found = await search('t:elf id<=g reliability-test');
    expect(found.map((c) => c.name)).toEqual(['Cached Elf']);
    expect(asked.mock.calls[0][0]).toContain('https://api.scryfall.com/cards/search?');
  });
});
