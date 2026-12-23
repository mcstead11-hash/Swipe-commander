import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { tuning } from '../src/config/tuning';
import { FIT_VERSION, dropKey, freshFits, freshKey, isFresh, newCardsQuery, otagThemes, pending, priceDrop, themeWeights, wantedCards, type ReturnsResult } from '../src/engine/returns';
import type { PriceRow } from '../src/data/priceHistory';
import type { DeckCard } from '../src/data/types';
import { HELP } from '../src/content/help';
import { CHANGES } from '../src/content/changes';
import { card, deck } from './fixtures';
import { addCardOtags } from '../src/engine/roles';

const tokens = (name: string, p = {}) => card(name, { typeLine: 'Sorcery', oracle: 'Create a 1/1 green Saproling creature token.', identity: ['G'], ...p });
const elf = (name: string, p = {}) => card(name, { typeLine: 'Creature — Elf', oracle: 'Vigilance', identity: ['G'], ...p });
const plain = (name: string) => card(name, { typeLine: 'Artifact', oracle: 'Draw a card.', identity: [] });
const entry = (name: string, board: DeckCard['board'] = 'main'): DeckCard => ({ name, qty: 1, board, addedBy: 'swipe' });

const deckTokens = Array.from({ length: 12 }, (_, i) => tokens('Deck Tokens ' + i));
const deckPlain = Array.from({ length: 20 }, (_, i) => plain('Deck Plain ' + i));
seedCards([...deckTokens, ...deckPlain]);

const tokenDeck = (p = {}) => deck({ commanders: ['Cmdr'], cards: [...deckTokens, ...deckPlain].map((c) => entry(c.name)), ...p });

describe('What a deck is about (theme points)', () => {
  it('chosen themes are 2, starred 3, themes its own cards lean on 1, off themes nothing', () => {
    const d = tokenDeck({ vision: { picks: [], features: ['sub:elf', 'otag:sacrifice-outlet', 'theme:artifacts'], starred: ['otag:sacrifice-outlet'], offThemes: ['theme:artifacts'] } });
    const w = themeWeights(d, cached);
    expect(w.get('sub:elf')).toBe(2);
    expect(w.get('otag:sacrifice-outlet')).toBe(3);
    expect(w.get('theme:artifacts')).toBeUndefined();
    expect(w.get('theme:tokens')).toBe(1); // 12 of 32 cards make tokens
    expect(otagThemes(w)).toEqual(['sacrifice-outlet']);
  });

  it('role tags every deck has (removal, mana rocks, cantrips) are not themes it leans on; real mechanics are', () => {
    // Matt 2026-12-15: two decks showed "12 new" because any new removal or ramp spell "fit".
    const removal = Array.from({ length: 6 }, (_, i) => card('Zap ' + i, { typeLine: 'Instant', oracle: 'Destroy target creature.', identity: ['G'] }));
    const outlets = Array.from({ length: 6 }, (_, i) => card('Altar ' + i, { typeLine: 'Artifact', oracle: 'Sacrifice a creature: Scry 1.', identity: [] }));
    seedCards([...removal, ...outlets]);
    for (const c of removal) addCardOtags(c.name, ['spot-removal']);
    for (const c of outlets) addCardOtags(c.name, ['sacrifice-outlet']);
    const d = deck({ cards: [...removal, ...outlets, ...deckPlain].map((c) => entry(c.name)) });
    const w = themeWeights(d, cached);
    expect(w.get('otag:spot-removal')).toBeUndefined();
    expect(w.get('otag:sacrifice-outlet')).toBe(1);
    // A lean (1 point) isn't asked about in the otag search, where a hit is worth 2.
    expect(otagThemes(w)).toEqual([]);
    const newZap = card('New Zap', { typeLine: 'Instant', oracle: 'Destroy target creature.', identity: ['G'] });
    addCardOtags('New Zap', ['spot-removal']);
    expect(freshFits(d, [newZap], w, new Set()).length).toBe(0);
  });

  it('a theme only a couple of cards have is not what the deck is about', () => {
    const d = deck({ cards: [...deckTokens.slice(0, 2), ...deckPlain].map((c) => entry(c.name)) });
    expect(themeWeights(d, cached).get('theme:tokens')).toBeUndefined();
  });
});

describe('New cards that fit', () => {
  const d = tokenDeck({ vision: { picks: [], features: ['sub:elf'] } });
  const w = themeWeights(d, cached);

  it('keeps cards with enough theme points, best fit first, and leaves the rest out', () => {
    const both = elf('Elf Token Maker', { oracle: 'Create a 1/1 green Saproling creature token.', edhrecRank: 900 });
    const justElf = elf('Plain Elf', { edhrecRank: 10 });
    const justTokens = tokens('New Tokens'); // 1 point: the deck leans on tokens but didn't choose it
    const off = plain('New Artifact');
    const fits = freshFits(d, [justElf, off, justTokens, both], w, new Set());
    expect(fits.map((f) => f.name)).toEqual(['Elf Token Maker', 'Plain Elf']);
    expect(fits[0].points).toBe(3);
    // Why it fits (shown on Home's "✨ N new" sheet and Overview): the deck's themes it matches, strongest first.
    expect(fits[0].why).toEqual(['sub:elf', 'theme:tokens']);
  });

  it('an otag hit from the Scryfall search counts as a chosen theme', () => {
    const d2 = tokenDeck({ vision: { picks: [], features: ['otag:sacrifice-outlet'] } });
    const sac = plain('Sac Outlet New');
    expect(freshFits(d2, [sac], themeWeights(d2, cached), new Set()).length).toBe(0);
    expect(freshFits(d2, [sac], themeWeights(d2, cached), new Set(['sac outlet new']))[0]).toMatchObject({ name: 'Sac Outlet New', points: 2 });
  });

  it('never offers a card already decided on, a commander, or one over the per-card cap', () => {
    const inDeck = elf('Maybe Elf'), skipped = elf('Skipped Elf'), pricey = elf('Pricey Elf', { priceUsd: 30 });
    const d2 = tokenDeck({ vision: { picks: [], features: ['sub:elf'] }, cards: [entry('Maybe Elf', 'maybe')], skipped: ['Skipped Elf'], budgetCard: 5, commanders: ['Elf Cmdr'] });
    const out = freshFits(d2, [inDeck, skipped, pricey, elf('Elf Cmdr'), elf('Fine Elf')], themeWeights(d2, cached), new Set(), (c) => c.priceUsd);
    expect(out.map((f) => f.name)).toEqual(['Fine Elf']);
  });

  it('keeps up to tuning.returns.freshKeep, so the queue goes on past the 12 listed', () => {
    const many = Array.from({ length: tuning.returns.freshKeep + 10 }, (_, i) => elf('Elf ' + i));
    expect(freshFits(d, many, w, new Set()).length).toBe(tuning.returns.freshKeep);
  });

  it('asks Scryfall for first printings in the deck colors, format and window', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const q = newCardsQuery(['G', 'U'], { format: undefined }, now);
    expect(q).toContain('id<=gu');
    expect(q).toContain('f:commander');
    expect(q).toContain('-is:reprint');
    expect(q).toContain('date>=2026-09-30'); // 75 days back
    expect(newCardsQuery(['G'], { format: 'pauper' }, now)).toContain('f:paupercommander');
  });
});

describe('Price drops', () => {
  const rows = (...p: [string, number][]): PriceRow[] => p.map(([d, v]) => [d, v, null]);

  it('a real drop: a fair share and a fair amount below the recent high', () => {
    expect(priceDrop(rows(['2026-12-01', 10], ['2026-12-08', 12], ['2026-12-14', 8]), 'usd')).toEqual({ was: 12, now: 8, day: '2026-12-08' });
  });

  it('small moves are not news: under the share, or under the money floor', () => {
    expect(priceDrop(rows(['2026-12-01', 10], ['2026-12-14', 9]), 'usd')).toBeNull(); // 10%
    expect(priceDrop(rows(['2026-12-01', 1], ['2026-12-14', 0.6]), 'usd')).toBeNull(); // 40% but only $0.40
    expect(priceDrop(rows(['2026-12-14', 8]), 'usd')).toBeNull();
    expect(priceDrop(rows(['2026-12-01', 5], ['2026-12-14', 8]), 'usd')).toBeNull(); // went up
  });

  it('only looks back tuning.returns.dropWindowDays', () => {
    expect(priceDrop(rows(['2026-08-01', 20], ['2026-12-01', 9], ['2026-12-14', 8]), 'usd')).toBeNull();
  });

  it('reads the euro column for euro users', () => {
    expect(priceDrop([['2026-12-01', 1, 10], ['2026-12-14', 1, 7]], 'eur')).toEqual({ was: 10, now: 7, day: '2026-12-01' });
  });

  it('wants Maybe and Sideboard cards, plus deck cards you do not own when you have a collection', () => {
    const d = deck({ cards: [entry('Owned'), entry('Not Owned'), entry('Maybe X', 'maybe'), entry('Side X', 'side'), entry('Forest')] });
    expect(wantedCards(d, null).map((w) => w.name)).toEqual(['Maybe X', 'Side X']);
    expect(wantedCards(d, ['owned']).map((w) => w.name)).toEqual(['Not Owned', 'Maybe X', 'Side X']);
  });
});

describe('What still shows', () => {
  const r: ReturnsResult = {
    at: 0, cur: 'usd', v: FIT_VERSION,
    fresh: [{ name: 'New A', points: 2 }, { name: 'New B', points: 2 }, { name: 'New C', points: 2 }],
    drops: [{ name: 'Maybe X', board: 'maybe', was: 10, now: 6, day: '2026-12-01' }, { name: 'Gone', board: 'maybe', was: 10, now: 6, day: '2026-12-01' }],
  };
  const filler = Array.from({ length: tuning.returns.minCards }, (_, i) => entry('Filler ' + i));
  const d = deck({ cards: [entry('New A'), entry('Maybe X', 'maybe'), ...filler], skipped: ['New B'] });

  it('a deck still near empty shows nothing (its swipe feed brings new cards)', () => {
    const small = deck({ cards: [entry('New A'), entry('Maybe X', 'maybe')] });
    expect(pending(small, r, new Set(), null, 'usd')).toEqual({ fresh: [], drops: [] });
  });

  it('drops cards decided on since, dismissed ones, and drops on cards no longer wanted', () => {
    expect(pending(d, r, new Set(), null, 'usd')).toEqual({ fresh: [{ name: 'New C', points: 2 }], drops: [r.drops[0]] });
    const p = pending(d, r, new Set([freshKey('New C'), dropKey(r.drops[0])]), null, 'usd');
    expect(p.fresh.length + p.drops.length).toBe(0);
  });

  it('never counts a card its own rules hide, and a spent deck budget hides none', () => {
    seedCards([elf('Cmdr'), elf('New C', { priceUsd: 9 })]);
    const names = (p: object) => pending({ ...d, commanders: ['Cmdr'], ...p }, r, new Set(), null, 'usd').fresh.map((f) => f.name);
    expect(names({})).toEqual(['New C']);
    expect(names({ budgetDeck: 1 })).toEqual(['New C']);
    expect(names({ budgetCard: 5 })).toEqual([]); // cap set after the last check
    expect(names({ vision: { picks: [], features: [], passed: ['New C'], passedAt: 0 } })).toEqual([]);
  });

  it('a dismissed drop comes back if the price falls again', () => {
    const lower = { ...r, drops: [{ ...r.drops[0], now: 4 }] };
    expect(pending(d, lower, new Set([dropKey(r.drops[0])]), null, 'usd').drops.length).toBe(1);
  });

  it('price drops in another currency are not shown', () => {
    expect(pending(d, r, new Set(), null, 'eur').drops).toEqual([]);
  });

  it('a deck is checked again after tuning.returns.checkHours, or when the currency changes', () => {
    const now = 100 * 3600e3;
    expect(isFresh({ ...r, at: now - 1000 }, 'usd', now)).toBe(true);
    expect(isFresh({ ...r, at: now - 1000 }, 'eur', now)).toBe(false);
    expect(isFresh({ ...r, at: now - (tuning.returns.checkHours + 1) * 3600e3 }, 'usd', now)).toBe(false);
    expect(isFresh(undefined, 'usd', now)).toBe(false);
  });

  it('results judged by an older fit rule show no new cards and are checked again', () => {
    const old = { ...r, v: undefined };
    expect(pending(d, old, new Set(), null, 'usd').fresh).toEqual([]);
    expect(pending(d, old, new Set(), null, 'usd').drops.length).toBe(1);
    expect(isFresh({ ...old, at: 1 }, 'usd', 2)).toBe(false);
  });
});

describe('Help and What\'s New explain it', () => {
  it('has answers and a release note', () => {
    const qs = HELP.flatMap((s) => s.items.map((i) => i.q + ' ' + i.a)).join('\n');
    expect(qs).toMatch(/new cards for my decks/i);
    expect(qs).toMatch(/Cheaper Now/);
    expect(CHANGES.flatMap((r) => r.items).join(' ')).toMatch(/swaps the card in for a suggested cut/);
  });
});
