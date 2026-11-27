import { describe, it, expect } from 'vitest';
import { importCollectionUrl, parseCollectionLink, isCollectionLink, parseCollectionText, csvCells, type FetchResult } from '../src/engine/collectionImport';

const PROXY = 'https://proxy.example/?url=';
const noSleep = async () => undefined;

/** Fake network: maps a target URL (after any proxy prefix) to a response; records calls. */
function net(routes: (url: string, viaProxy: boolean) => FetchResult) {
  const calls: string[] = [];
  const fetchJson = async (u: string): Promise<FetchResult> => {
    calls.push(u);
    const viaProxy = u.startsWith(PROXY);
    return routes(viaProxy ? decodeURIComponent(u.slice(PROXY.length)) : u, viaProxy);
  };
  return { calls, fetchJson };
}

function moxPage(page: number, totalPages: number, rows: unknown[]) {
  return { status: 200, json: { pageNumber: page, pageSize: 100, totalPages, totalResults: totalPages * 100, data: rows } };
}

describe('collection links', () => {
  it('recognises Moxfield collections, binders and Archidekt collections', () => {
    expect(parseCollectionLink('https://moxfield.com/collection/AbC-12_x')).toEqual({ site: 'moxfield', kind: 'collection', id: 'AbC-12_x' });
    expect(parseCollectionLink('https://www.moxfield.com/binders/xyz9')).toEqual({ site: 'moxfield', kind: 'binder', id: 'xyz9' });
    expect(parseCollectionLink('https://archidekt.com/collection/v2/1042487')).toEqual({ site: 'archidekt', id: '1042487' });
    expect(parseCollectionLink('archidekt.com/collection/1042487/?page=2')).toEqual({ site: 'archidekt', id: '1042487' });
    expect(parseCollectionLink('https://archidekt.com/collection/v2/someuser/1042487')).toEqual({ site: 'archidekt', id: '1042487' });
    expect(isCollectionLink('https://moxfield.com/decks/abc')).toBe(false);
    expect(isCollectionLink('1 Sol Ring')).toBe(false);
  });

  it('reads every page of a Moxfield collection through the proxy, adding quantities', async () => {
    const { calls, fetchJson } = net((url, viaProxy) => {
      if (!viaProxy) return { status: 0, json: null }; // browser CORS block
      const page = Number(new URL(url).searchParams.get('pageNumber'));
      if (page === 1) return moxPage(1, 3, [
        { quantity: 2, game: 'paper', card: { name: 'Sol Ring' } },
        { quantity: 1, game: 'mtgo', card: { name: 'Mana Crypt' } },
      ]);
      if (page === 2) return moxPage(2, 3, [{ quantity: 1, card: { name: 'Sol Ring' } }, { quantity: 4, card: { name: 'Swamp' } }]);
      return moxPage(3, 3, [{ quantity: 1, card: { scryfall_id: 'id-arcane' } }]);
    });
    const progress: string[] = [];
    const res = await importCollectionUrl('https://moxfield.com/collection/abc', PROXY, {
      fetchJson, sleep: noSleep, onProgress: (m) => progress.push(m),
      namesForIds: async (ids) => new Map(ids.map((i) => [i, i === 'id-arcane' ? 'Arcane Signet' : '?'])),
    });
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    expect(res.site).toBe('moxfield');
    expect(res.truncated).toBeUndefined();
    expect(res.cards).toEqual([{ name: 'Sol Ring', qty: 3 }, { name: 'Swamp', qty: 4 }, { name: 'Arcane Signet', qty: 1 }]);
    // Direct tried once, then the proxy for the rest.
    expect(calls.filter((c) => !c.startsWith(PROXY))).toHaveLength(1);
    expect(calls[1]).toContain(encodeURIComponent('https://api2.moxfield.com/v1/collections/search/abc?pageNumber=1'));
    expect(progress.some((m) => m.includes('page 3 of 3'))).toBe(true);
  });

  it('says a private Moxfield collection is private, with the CSV fallback', async () => {
    const { fetchJson } = net((_u, viaProxy) => (viaProxy ? { status: 404, json: null } : { status: 0, json: null }));
    const res = await importCollectionUrl('https://moxfield.com/collection/secret', PROXY, { fetchJson, sleep: noSleep });
    expect('error' in res && res.error).toMatch(/private/);
    expect('error' in res && res.error).toMatch(/CSV/);
  });

  it('asks for the proxy when Moxfield is blocked and none is set', async () => {
    const { fetchJson } = net(() => ({ status: 0, json: null }));
    const res = await importCollectionUrl('https://moxfield.com/collection/abc', '', { fetchJson, sleep: noSleep });
    expect('error' in res && res.error).toMatch(/link proxy/);
  });

  it('keeps what it read when a later page fails, and says so', async () => {
    const { fetchJson } = net((url) => {
      const page = Number(new URL(url).searchParams.get('pageNumber'));
      return page === 1 ? moxPage(1, 2, [{ quantity: 1, card: { name: 'Sol Ring' } }]) : { status: 500, json: null };
    });
    const res = await importCollectionUrl('https://moxfield.com/collection/abc', PROXY, { fetchJson, sleep: noSleep });
    expect(res).toEqual({ site: 'moxfield', cards: [{ name: 'Sol Ring', qty: 1 }], truncated: true });
  });

  it('follows Archidekt next links directly, using oracle names', async () => {
    const p1 = 'https://archidekt.com/api/collection/v2/42/?page=1&pageSize=100';
    const p2 = 'https://archidekt.com/api/collection/v2/42/?page=2&pageSize=100';
    const { calls, fetchJson } = net((url) => {
      if (url === p1) return { status: 200, json: { count: 3, next: p2.replace('https', 'http'), results: [
        { quantity: 2, card: { oracleCard: { name: 'Cultivate' }, uid: 'u1' } },
        { quantity: 1, card: { oracleCard: { name: 'Kodama\'s Reach' }, uid: 'u2' } },
      ] } };
      if (url === p2) return { status: 200, json: { count: 3, next: null, results: [{ quantity: 1, card: { uid: 'u3' } }] } };
      return { status: 404, json: null };
    });
    const res = await importCollectionUrl('https://archidekt.com/collection/v2/42', PROXY, {
      fetchJson, sleep: noSleep, namesForIds: async () => new Map([['u3', 'Cultivate']]),
    });
    expect(res).toEqual({ site: 'archidekt', cards: [{ name: 'Cultivate', qty: 3 }, { name: 'Kodama\'s Reach', qty: 1 }] });
    expect(calls.every((c) => !c.startsWith(PROXY))).toBe(true);
  });

  it('falls back to the older Archidekt endpoint', async () => {
    const { fetchJson } = net((url) => (url === 'https://archidekt.com/api/collection/7/?page=1'
      ? { status: 200, json: { count: 1, next: null, results: [{ quantity: 1, card: { oracleCard: { name: 'Sol Ring' } } }] } }
      : { status: 404, json: null }));
    const res = await importCollectionUrl('https://archidekt.com/collection/7', PROXY, { fetchJson, sleep: noSleep });
    expect(res).toEqual({ site: 'archidekt', cards: [{ name: 'Sol Ring', qty: 1 }] });
  });

  it('explains a private Archidekt collection', async () => {
    const { fetchJson } = net(() => ({ status: 403, json: { detail: 'private' } }));
    const res = await importCollectionUrl('https://archidekt.com/collection/v2/7', PROXY, { fetchJson, sleep: noSleep });
    expect('error' in res && res.error).toMatch(/Archidekt wouldn't share that collection/);
  });

  it('rejects links that are not collections', async () => {
    const res = await importCollectionUrl('https://moxfield.com/decks/abc', PROXY);
    expect('error' in res).toBe(true);
  });
});

describe('pasted collections', () => {
  it('splits quoted CSV cells', () => {
    expect(csvCells('"1","Borrowing 100,000 Arrows","Say ""hi"""')).toEqual(['1', 'Borrowing 100,000 Arrows', 'Say "hi"']);
  });

  it('reads a Moxfield CSV export', () => {
    const csv = '﻿"Count","Tradelist Count","Name","Edition","Condition"\n"2","0","Sol Ring","cmm","Near Mint"\n"1","0","Borrowing 100,000 Arrows","ptk","NM"\n"1","0","Sol Ring","c21","NM"';
    expect(parseCollectionText(csv)).toEqual([{ name: 'Sol Ring', qty: 3 }, { name: 'Borrowing 100,000 Arrows', qty: 1 }]);
  });

  it('reads an Archidekt CSV export and skips ManaBox wishlists', () => {
    expect(parseCollectionText('Quantity,Name,Finish\n3,Swamp,Normal\n1,Cultivate,Foil')).toEqual([{ name: 'Swamp', qty: 3 }, { name: 'Cultivate', qty: 1 }]);
    expect(parseCollectionText('Binder Type,Name,Quantity\nbinder,Sol Ring,1\nlist,Mana Crypt,1')).toEqual([{ name: 'Sol Ring', qty: 1 }]);
  });

  it('still reads plain lists, commanders included', () => {
    expect(parseCollectionText('Commander\n1 Atraxa, Praetors\' Voice\n\nDeck\n4 Forest\nSol Ring (CMM) 400')).toEqual([
      { name: 'Atraxa, Praetors\' Voice', qty: 1 }, { name: 'Forest', qty: 4 }, { name: 'Sol Ring', qty: 1 },
    ]);
  });
});
