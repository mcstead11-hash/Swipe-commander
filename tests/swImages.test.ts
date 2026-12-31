import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/** Runs public/sw.js with a pretend cache and network. Returns a way to load a card picture through it. */
function worker() {
  type Req = { url: string; mode: string; method: string };
  type Res = { type: string; ok: boolean; clone(): Res };
  const calls: string[] = [];
  const store = new Map<string, Res>();
  const cache = {
    match: async (r: Req) => store.get(r.url),
    put: async (r: Req, res: Res) => { store.set(r.url, res); },
    keys: async () => [...store.keys()].map((url) => ({ url })),
    delete: async (r: Req) => store.delete(r.url),
  };
  // Like a browser: a no-cors answer is opaque, and never "ok".
  const fetch = async (r: Req): Promise<Res> => {
    calls.push(r.mode);
    const res: Res = { type: r.mode === 'cors' ? 'cors' : 'opaque', ok: r.mode === 'cors', clone: () => res };
    return res;
  };
  const on: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, skipWaiting() {} };
  new Function('self', 'caches', 'fetch', 'location', readFileSync('public/sw.js', 'utf8'))(self, { open: async () => cache }, fetch, { origin: 'https://getswipeforge.com' });
  const load = async (mode: 'cors' | 'no-cors') => {
    let res: Promise<Res> | undefined;
    on.fetch({ request: { url: 'https://cards.scryfall.io/art_crop/front/a/b/ab.jpg', mode, method: 'GET' }, respondWith: (p: Promise<Res>) => { res = p; } });
    const type = (await res!).type;
    await new Promise((r) => setTimeout(r)); // saving happens after the answer
    return type;
  };
  return { load, calls };
}

describe('saved card pictures', () => {
  it('the Share picture gets a copy it can draw, even when the art was already on screen', async () => {
    const { load, calls } = worker();
    expect(await load('no-cors')).toBe('opaque');
    expect(await load('cors')).toBe('cors');
    expect(await load('cors')).toBe('cors'); // the new copy replaced the first...
    expect(await load('no-cors')).toBe('cors'); // ...and serves plain pictures too
    expect(calls).toEqual(['no-cors', 'cors']);
  });

  it('a plain picture is still downloaded only once', async () => {
    const { load, calls } = worker();
    await load('no-cors');
    await load('no-cors');
    expect(calls).toEqual(['no-cors']);
  });
});
