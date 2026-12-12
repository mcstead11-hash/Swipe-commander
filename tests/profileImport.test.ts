import { describe, expect, it } from 'vitest';
import { archidektDeck, isProfileLink, listProfileDecks, moxfieldDeck, parseProfileInput, runSequential } from '../src/engine/profileImport';
import { isDeckLink } from '../src/engine/importExport';

const noSleep = async () => undefined;

describe('profile input', () => {
  it('reads profile links from either site, whatever the chosen site', () => {
    expect(parseProfileInput('https://moxfield.com/users/MarkGrayson', 'archidekt')).toEqual({ site: 'moxfield', user: 'MarkGrayson' });
    expect(parseProfileInput('archidekt.com/u/Pandaking757?tab=decks', 'moxfield')).toEqual({ site: 'archidekt', user: 'Pandaking757' });
  });
  it('takes a bare username for the chosen site', () => {
    expect(parseProfileInput(' @some_user ', 'moxfield')).toEqual({ site: 'moxfield', user: 'some_user' });
    expect(parseProfileInput('some_user', 'archidekt')).toEqual({ site: 'archidekt', user: 'some_user' });
  });
  it("doesn't mistake a deck link or a sentence for a profile", () => {
    expect(parseProfileInput('https://moxfield.com/decks/abc123', 'moxfield')).toBeNull();
    expect(parseProfileInput('two words', 'moxfield')).toBeNull();
    expect(isProfileLink('https://moxfield.com/decks/abc123')).toBe(false);
    expect(isProfileLink('https://moxfield.com/users/abc')).toBe(true);
    expect(isDeckLink('https://archidekt.com/u/abc')).toBe(false);
  });
});

describe('deck rows', () => {
  it('keeps Commander and Pauper Commander decks only, with art and size', () => {
    const d = moxfieldDeck({ format: 'commander', publicId: 'P1', name: 'Atraxa', mainCardId: 'abc', mainboardCount: 100, bracket: 3, visibility: 'public' });
    expect(d).toMatchObject({ key: 'moxfield:P1', url: 'https://moxfield.com/decks/P1', size: 100, bracket: 3 });
    expect(d!.art).toContain('card-abc-art_crop');
    expect(moxfieldDeck({ format: 'pauperEdh', publicId: 'P2' })!.pauper).toBe(true);
    expect(moxfieldDeck({ format: 'modern', publicId: 'P3' })).toBeNull();
    expect(archidektDeck({ id: 5, deckFormat: 3, name: 'X', size: 80, featured: 'art.webp' })).toMatchObject({ key: 'archidekt:5', size: 80, art: 'art.webp' });
    expect(archidektDeck({ id: 6, deckFormat: 1 })).toBeNull();
    expect(archidektDeck({ id: 7, deckFormat: 3, private: true })).toBeNull();
  });
});

describe('listing a profile', () => {
  it('reads every Moxfield page through the proxy', async () => {
    const urls: string[] = [];
    const res = await listProfileDecks({ site: 'moxfield', user: 'me' }, 'https://proxy/?url=', {
      sleep: noSleep,
      fetchJson: async (u) => {
        urls.push(u);
        const page = Number(decodeURIComponent(u).match(/pageNumber=(\d+)/)![1]);
        return { status: 200, json: { totalPages: 2, data: [{ format: 'commander', publicId: `d${page}`, name: `Deck ${page}` }, { format: 'standard', publicId: `s${page}` }] } };
      },
    });
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    expect(res.decks.map((d) => d.key)).toEqual(['moxfield:d1', 'moxfield:d2']);
    expect(urls.every((u) => u.startsWith('https://proxy/?url='))).toBe(true);
    expect(urls).toHaveLength(2);
  });
  it('follows Archidekt next links and finds the owner id', async () => {
    const res = await listProfileDecks({ site: 'archidekt', user: 'Me' }, '', {
      sleep: noSleep,
      fetchJson: async (u) => u.includes('page=2')
        ? { status: 200, json: { count: 2, next: null, results: [{ id: 2, deckFormat: 3, owner: { id: 9, username: 'me' } }] } }
        : { status: 200, json: { count: 2, next: 'http://archidekt.com/api/decks/v3/?page=2', results: [{ id: 1, deckFormat: 3, owner: { id: 9, username: 'me' } }] } },
    });
    if ('error' in res) throw new Error(res.error);
    expect(res.decks.map((d) => d.key)).toEqual(['archidekt:1', 'archidekt:2']);
    expect(res.ownerId).toBe(9);
  });
  it('says plainly when the user is missing or the site is down', async () => {
    const none = await listProfileDecks({ site: 'archidekt', user: 'ghost' }, '', { fetchJson: async () => ({ status: 200, json: { count: -1, results: [] } }) });
    expect('error' in none && none.error).toMatch(/no ghost on Archidekt/);
    const empty = await listProfileDecks({ site: 'moxfield', user: 'ghost' }, '', { fetchJson: async () => ({ status: 200, json: { totalPages: 0, data: [] } }) });
    expect('error' in empty && empty.error).toMatch(/No public decks/);
    const down = await listProfileDecks({ site: 'moxfield', user: 'x' }, '', { fetchJson: async () => ({ status: 0, json: null }) });
    expect('error' in down && down.error).toMatch(/Couldn't reach Moxfield/);
  });
});

describe('importing one at a time', () => {
  it('runs in order, pauses between decks, and stops when asked', async () => {
    const seen: number[] = [];
    let pauses = 0;
    let stop = false;
    const done = await runSequential([1, 2, 3, 4], async (n) => { seen.push(n); if (n === 2) stop = true; }, { sleep: async () => { pauses++; }, stopped: () => stop });
    expect(seen).toEqual([1, 2]);
    expect(done).toBe(2);
    expect(pauses).toBe(1);
  });
});
