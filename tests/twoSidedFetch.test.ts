import { afterEach, expect, it, vi } from 'vitest';
import { cached, getCards } from '../src/data/cards';

// Scryfall's collection lookup finds a two-sided card by its front name only; "Front // Back" comes back
// as not found (checked live 2026-12-31). On a fresh phone those cards never loaded.
const CARDS = ['Malakir Rebirth // Malakir Mire', 'Fire // Ice', 'Plain Card'];
afterEach(() => vi.unstubAllGlobals());

it('loads two-sided cards saved under their full name', async () => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
    const names = (JSON.parse(String(init.body)).identifiers as { name: string }[]).map((x) => x.name);
    asked.push(...names);
    const data = CARDS.filter((c) => names.includes(c.split(' // ')[0].toLowerCase()))
      .map((name) => ({ id: name, name, type_line: 'Instant', legalities: { commander: 'legal' }, games: ['paper'] }));
    return Promise.resolve(new Response(JSON.stringify({ data }), { status: 200 }));
  }));
  const got = await getCards([...CARDS, 'Fire']);
  for (const c of CARDS) { expect(got.get(c.toLowerCase())?.name).toBe(c); expect(cached(c)?.name).toBe(c); }
  expect(asked.sort()).toEqual(['fire', 'malakir rebirth', 'plain card']); // each card once
});
