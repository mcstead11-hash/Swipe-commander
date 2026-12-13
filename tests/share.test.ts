import { describe, expect, it } from 'vitest';
import { deck } from './fixtures';
import {
  packShare, readShared, shareRefOf, shareSnapshot, sharedCount, sharedToParsed, siteRoot, shortLink, packedLink, unpackShare, withoutShare, shareColors,
} from '../src/engine/share';
import { wrapText } from '../src/ui/shareImage';
import { card } from './fixtures';

const d = deck({
  id: 'abc', name: 'Rats Forever', commanders: ['Marrow-Gnawer'], bracket: 2,
  cards: [
    { name: 'Marrow-Gnawer', qty: 1, board: 'main', addedBy: 'import' },
    { name: 'Relentless Rats', qty: 30, board: 'main', addedBy: 'swipe' },
    { name: 'Swamp', qty: 20, board: 'main', addedBy: 'auto' },
    { name: 'Some Maybe', qty: 1, board: 'maybe', addedBy: 'swipe' },
  ] as never,
  skipped: ['Secret Skip'], budgetDeck: 50,
});

describe('share snapshot', () => {
  it('carries only the list, commanders, bracket and themes', () => {
    const s = shareSnapshot(d, ['Rats', 'Tokens', 'Sacrifice', 'Drain', 'Fifth']);
    expect(s.cards).toEqual([['Relentless Rats', 30], ['Swamp', 20]]);
    expect(s.themes).toHaveLength(4);
    expect(sharedCount(s)).toBe(51);
    const json = JSON.stringify(s);
    expect(json).not.toContain('Secret Skip');
    expect(json).not.toContain('Some Maybe');
    expect(json).not.toContain('budget');
  });

  it('reads back a share and rejects junk', () => {
    expect(readShared(null)).toBeUndefined();
    expect(readShared({ commanders: [] })).toBeUndefined();
    const r = readShared({ commanders: ['A', 5, 'B', 'C'], name: '', bracket: 9, cards: [['X', 2], ['Y', -1], 'bad', ['Z', 1.7]], themes: ['T', {}], extra: 'x' })!;
    expect(r.commanders).toEqual(['A', 'B']);
    expect(r.name).toBe('A + B');
    expect(r.bracket).toBe(3);
    expect(r.cards).toEqual([['X', 2], ['Z', 1]]);
    expect(r.themes).toEqual(['T']);
    expect((r as never as Record<string, unknown>).extra).toBeUndefined();
  });

  it('turns into an import for Copy to My Decks', () => {
    const p = sharedToParsed(shareSnapshot(d, []));
    expect(p.commanders).toEqual(['Marrow-Gnawer']);
    expect(p.cards[0]).toEqual({ name: 'Relentless Rats', qty: 30 });
  });
});

describe('share links', () => {
  it('finds short and packed links', () => {
    expect(shareRefOf({ search: '?d=Ab3x9KqZ', hash: '' })).toEqual({ id: 'Ab3x9KqZ' });
    expect(shareRefOf({ search: '?d=bad', hash: '' })).toBeUndefined();
    expect(shareRefOf({ search: '', hash: '#deck=abc_-1' })).toEqual({ packed: 'abc_-1' });
    expect(shareRefOf({ search: '', hash: '' })).toBeUndefined();
  });

  it('builds links from the page address and strips them after', () => {
    const root = siteRoot({ origin: 'https://getswipeforge.com', pathname: '/index.html' });
    expect(shortLink(root, 'Ab3x9KqZ')).toBe('https://getswipeforge.com/?d=Ab3x9KqZ');
    expect(packedLink(root, 'xyz')).toBe('https://getswipeforge.com/#deck=xyz');
    expect(withoutShare({ pathname: '/', search: '?d=Ab3x9KqZ&x=1', hash: '' })).toBe('/?x=1');
    expect(withoutShare({ pathname: '/', search: '', hash: '#deck=abc' })).toBe('/');
  });

  it('packs a whole deck into a link and back', async () => {
    const s = shareSnapshot(d, ['Rats']);
    const packed = await packShare(s);
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await unpackShare(packed)).toEqual({ ...s, companion: undefined, format: undefined, updated: undefined });
    expect(await unpackShare('not-a-deck')).toBeUndefined();
  });
});

describe('share image', () => {
  it('wraps long deck names to two lines with an ellipsis', () => {
    const m = (s: string) => s.length * 10;
    expect(wrapText(m, 'Short', 100, 2)).toEqual(['Short']);
    const lines = wrapText(m, 'one two three four five six seven eight', 100, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
  });

  it('shows commander colors in WUBRG order, C when colorless', () => {
    expect(shareColors([card('A', { identity: ['G', 'W'] as never }), card('B', { identity: ['U'] as never })])).toEqual(['W', 'U', 'G']);
    expect(shareColors([card('A')])).toEqual(['C']);
  });
});
