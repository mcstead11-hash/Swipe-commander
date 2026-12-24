import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { search, seedCards } from '../src/data/cards';
import { fetchWithTimeout, scryfallFetch } from '../src/data/http';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

const orig = globalThis.fetch;
const origNet = { ...tuning.network };
afterEach(() => { globalThis.fetch = orig; Object.assign(tuning.network, origNet); });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;
origNet.retryBaseMs = 1;
origNet.scryfallDelayMs = 0;
origNet.scryfallLimitedGapMs = 0;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A fetch that never answers unless aborted (a stalled phone connection). */
const hang = (_u: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
});

describe('a deck never hangs on its loader', () => {
  it('gives up on a request that never answers', async () => {
    globalThis.fetch = hang as typeof fetch;
    await expect(fetchWithTimeout('https://example.test/x', undefined, 20)).rejects.toThrow();
  });

  it('a stalled Scryfall request is retried, and the queue keeps moving', async () => {
    tuning.network.timeoutMs = 20;
    let calls = 0;
    globalThis.fetch = (async (u: unknown, init?: RequestInit) => (++calls === 1 ? hang(u, init) : json({ data: [], has_more: false }))) as typeof fetch;
    const res = await scryfallFetch('https://api.scryfall.com/stall-once');
    expect(res.ok).toBe(true);
    expect(calls).toBe(2);
  });

  it('foreground requests jump ahead of queued background ones', async () => {
    const order: string[] = [];
    // Replies are held until fg is queued, so a slow machine can't finish the background ones first.
    let open = () => {};
    const gate = new Promise<void>((done) => { open = done; });
    globalThis.fetch = (async (u: unknown) => { order.push(String(u)); await gate; return json({}); }) as typeof fetch;
    const bg = Array.from({ length: 6 }, (_, i) => scryfallFetch(`bg${i}`, undefined, { background: true }));
    await sleep(1); // the first background requests are already running
    const fg = scryfallFetch('fg');
    open();
    await Promise.all([...bg, fg]);
    // Up to scryfallConcurrency background requests were already on their way; fg is next.
    expect(order.indexOf('fg')).toBeLessThanOrEqual(tuning.network.scryfallConcurrency);
  });

  it('reopening a deck while the last open is still loading ends with the loader off', async () => {
    seedCards([card('Reopen Cmdr', { identity: ['G'], typeLine: 'Legendary Creature — Hydra' })]);
    let slow = true;
    globalThis.fetch = (async () => { if (slow) await sleep(40); return json({ data: [], has_more: false }); }) as typeof fetch;
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Reopen Cmdr'] });
    const first = s.openDeck(d.id);
    await sleep(5);
    slow = false;
    const second = s.openDeck(d.id);
    await Promise.all([first, second]);
    expect(useStore.getState().loading).toBe('');
  });

  it('a load that runs too long stops showing the loader and offers Retry', async () => {
    tuning.network.loadTimeoutMs = 30;
    tuning.network.timeoutMs = 0; // no per-request timeout: the watchdog alone must catch it
    seedCards([card('Stall Cmdr', { identity: ['U'], typeLine: 'Legendary Creature — Wizard' })]);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    globalThis.fetch = (async () => { await gate; return json({ data: [], has_more: false }); }) as typeof fetch;
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Stall Cmdr'] });
    const open = s.openDeck(d.id);
    await sleep(60);
    expect(useStore.getState().loading).toBe('');
    expect(useStore.getState().loadWarning).toBe(true);
    release();
    await open;
    expect(useStore.getState().loading).toBe('');
  });

  it('pool tagging searches can run in the background lane', async () => {
    const order: string[] = [];
    globalThis.fetch = (async (u: unknown) => { order.push(decodeURIComponent(String(u))); await sleep(1); return json({ data: [], has_more: false }); }) as typeof fetch;
    const bg = [search('bgq-a', 1, 'edhrec', { background: true }), search('bgq-b', 1, 'edhrec', { background: true }), search('bgq-c', 1, 'edhrec', { background: true })];
    await sleep(0);
    const fg = search('fgq', 1);
    await Promise.all([...bg, fg]);
    expect(order.findIndex((u) => u.includes('fgq'))).toBeLessThan(order.findIndex((u) => u.includes('bgq-c')));
  });
});
