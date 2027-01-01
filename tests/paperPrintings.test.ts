import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, getCards, isStale, paperQuery, search, seedCards, shown, trimCard } from '../src/data/cards';

// Scryfall's default Pyrogoyf is an Arena-only one, drawn differently from the real card (Matt 2027-01-01).
const raw = (name: string, set: string, over: object = {}) => ({
  id: `${name}-${set}`, name, set, type_line: 'Creature', rarity: 'rare', legalities: { commander: 'legal' },
  image_uris: { normal: `${set}.jpg` }, games: ['paper'], digital: false, prices: {}, ...over,
});
const arena = (name: string) => raw(name, 'aa2', { games: ['arena'], digital: true });
let urls: string[] = [];
let paperDown = false;
beforeEach(() => {
  urls = []; paperDown = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    urls.push(decodeURIComponent(url));
    if (url.endsWith('/collection')) {
      const names = (JSON.parse(String(init!.body)).identifiers as { name: string }[]).map((x) => x.name);
      return new Response(JSON.stringify({ data: names.map((n) => (n.startsWith('goyf') ? arena(n) : raw(n, 'dmu'))) }));
    }
    if (paperDown) return new Response('{}', { status: 400 });
    const names = [...decodeURIComponent(url).matchAll(/!"([^"]+)"/g)].map((m) => m[1]);
    return new Response(JSON.stringify({ data: names.map((n) => raw(n, 'm3c')) }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('paper printings', () => {
  it('every search asks for the plain paper printing', async () => {
    expect(paperQuery('t:elf')).toBe('t:elf game:paper prefer:default');
    expect(paperQuery('t:elf or t:ape')).toBe('(t:elf or t:ape) game:paper prefer:default');
    expect(paperQuery('t:elf game:paper prefer:usd-low')).toBe('t:elf game:paper prefer:usd-low');
    await search('!"Some Elf"');
    expect(urls[0]).toContain('!"Some Elf" game:paper prefer:default');
  });

  it('a card looked up by name is swapped for its paper printing, and only then is a second request made', async () => {
    const got = await getCards(['goyf one', 'plain one']);
    expect(got.get('goyf one')!.images).toEqual(['m3c.jpg']);
    expect(got.get('plain one')!.images).toEqual(['dmu.jpg']);
    expect(urls.length).toBe(2);
    await getCards(['plain two']);
    expect(urls.length).toBe(3);
  });

  it('keeps the card when the paper lookup fails, and asks again later', async () => {
    paperDown = true;
    const c = (await getCards(['goyf two'])).get('goyf two')!;
    expect(c.images).toEqual(['aa2.jpg']);
    expect(isStale(c)).toBe(true);
  });

  it('cards saved before this was known are refreshed, and older copies show the new picture', () => {
    const { digital: _d, ...old } = trimCard(arena('Goyf Three'));
    expect(isStale(old)).toBe(true);
    seedCards([trimCard(raw('Goyf Three', 'm3c'))]);
    expect(isStale(cached('Goyf Three')!)).toBe(false);
    expect(shown(old).images).toEqual(['m3c.jpg']);
  });
});
