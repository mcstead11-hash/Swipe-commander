import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { pickerSearch, canBeCommander } from '../src/data/cards';

const raw = (name: string, type = 'Legendary Creature — Elemental', edhrec = 100) => ({
  id: name, oracle_id: name, name, layout: 'normal', cmc: 4, type_line: type, oracle_text: '', color_identity: ['G'],
  legalities: { commander: 'legal' }, keywords: [], edhrec_rank: edhrec, image_uris: { normal: `https://img/${encodeURIComponent(name)}.jpg` },
});
const list = (data: unknown[]) => new Response(JSON.stringify({ object: 'list', has_more: false, data }), { status: 200 });
const keep = (c: Parameters<typeof canBeCommander>[0]) => c.legalCommander && canBeCommander(c);

describe('commander picker search', () => {
  const orig = globalThis.fetch;
  afterEach(() => { globalThis.fetch = orig; });

  it('"Omnath locus" finds every Omnath, Locus of ... word by word', async () => {
    const asked: string[] = [];
    globalThis.fetch = (async (u: string) => {
      asked.push(decodeURIComponent(u));
      return list([raw('Omnath, Locus of Creation'), raw('Omnath, Locus of Mana'), raw('Omnath, Locus of Rage'), raw('Omnath, Locus of All')]);
    }) as typeof fetch;
    const res = await pickerSearch('Omnath locus', 'is:commander', keep);
    expect(res.ok).toBe(true);
    expect(res.cards.map((c) => c.name)).toEqual(['Omnath, Locus of Creation', 'Omnath, Locus of Mana', 'Omnath, Locus of Rage', 'Omnath, Locus of All']);
    expect(asked[0]).toContain('is:commander name:omnath name:locus');
  });

  it('falls back to name autocomplete (commanders only) when the filtered search fails', async () => {
    globalThis.fetch = (async (u: string) => {
      if (u.includes('/cards/search')) return new Response('bad', { status: 400 });
      if (u.includes('/cards/autocomplete')) return new Response(JSON.stringify({ data: ['Omnath, Locus of Rage', 'Omnath Rage Token Thing'] }), { status: 200 });
      if (u.includes('/cards/collection')) return list([raw('Omnath, Locus of Rage'), raw('Omnath Rage Token Thing', 'Sorcery')]);
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const res = await pickerSearch('omnath rag', 'is:commander', keep);
    expect(res.cards.map((c) => c.name)).toEqual(['Omnath, Locus of Rage']);
    expect(res.ok).toBe(true);
  });

  it('nothing found is a real answer (No Commanders Found), not a connection problem', async () => {
    globalThis.fetch = (async (u: string) => {
      if (u.includes('/cards/autocomplete')) return new Response(JSON.stringify({ data: [] }), { status: 200 });
      return new Response(JSON.stringify({ object: 'error', status: 404 }), { status: 404 });
    }) as typeof fetch;
    const res = await pickerSearch('zzqxv', 'is:commander', keep);
    expect(res).toEqual({ cards: [], ok: true });
  });

  it('the picker shows Searching… and No Commanders Found states', () => {
    const src = readFileSync('src/ui/Setup.tsx', 'utf8');
    expect(src).toContain('Searching…');
    expect(src).toContain('No ${noun} Found');
  });
});
