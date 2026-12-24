import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, Deck, Printing } from '../src/data/types';
import { seedCards, shown } from '../src/data/cards';
import { imagesOf, setPrintDeck } from '../src/data/printings';
import { fetchPrints, refreshPicks } from '../src/data/printSearch';
import { noteLowPrice, priceIn, priceOf } from '../src/engine/budget';
import { deckStats } from '../src/engine/stats';
import { exportText, parseText } from '../src/engine/importExport';
import { exportPrinting } from '../src/engine/pauper';
import { readShared, shareSnapshot, sharedToParsed } from '../src/engine/share';
import { useStore } from '../src/state/store';
import { tuning } from '../src/config/tuning';

const card = (name: string, usd: number): Card => ({
  name, id: 'default-' + name, oracleId: name, manaCost: '{1}', mv: 1, typeLine: 'Artifact', oracle: '', colors: [], identity: [],
  images: ['https://x/normal/default.jpg'], priceUsd: usd, edhrecRank: 1, gameChanger: false, keywords: [], isLand: false, isMdfcLand: false,
  producedMana: [], legalCommander: true, scryfallUri: '', rarity: 'uncommon', set: 'def', fetchedAt: Date.now(),
});
const ID = 'abcdef01-2345-6789-abcd-ef0123456789';
const pick = (over: Partial<Printing> = {}): Printing => ({
  id: ID, images: ['https://x/normal/fancy.jpg'], set: 'c21', setName: 'Commander 2021', number: '263', rarity: 'mythic', scryfallUri: 'u', priceUsd: 50, priceEur: 40, at: Date.now(), ...over,
});
const deck = (over: Partial<Deck> = {}): Deck => ({
  id: 'd', name: 'D', commanders: ['Boss'], bracket: 3, theme: '', skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0,
  cards: [{ name: 'Ring', qty: 1, board: 'main', addedBy: 'swipe' }, { name: 'Rock', qty: 1, board: 'main', addedBy: 'swipe' }],
  printings: { Ring: pick() }, ...over,
});

beforeEach(() => { const cs = [card('Boss', 3), card('Ring', 1), card('Rock', 2)]; seedCards(cs); cs.forEach(noteLowPrice); });
afterEach(() => { setPrintDeck(undefined); vi.unstubAllGlobals(); });

describe('chosen printings', () => {
  it('only the chosen card changes price; the rest stay at the cheapest printing', () => {
    const d = deck();
    expect(priceIn(d, card('Ring', 1))).toBe(50);
    expect(priceIn(d, card('Rock', 2))).toBe(2);
    expect(deckStats(d).price).toBe(55);
    expect(deckStats(deck({ printings: undefined })).price).toBe(6);
  });

  it('a deck is priced by its own choices, not those of the deck on screen', () => {
    setPrintDeck(deck());
    expect(priceOf(card('Ring', 1))).toBe(50);
    expect(priceOf(card('Ring', 1), 'usd', null)).toBe(1);
    expect(deckStats(deck({ printings: undefined })).price).toBe(6);
  });

  it('shows the chosen picture only for a card in the deck on screen', () => {
    expect(shown(card('Ring', 1)).images[0]).toContain('default');
    setPrintDeck(deck());
    expect(shown(card('Ring', 1)).images[0]).toContain('fancy');
    setPrintDeck(deck({ cards: [] })); // cut: the feed sees it as normal again
    expect(shown(card('Ring', 1)).images[0]).toContain('default');
    expect(priceOf(card('Ring', 1))).toBe(1);
  });

  it('works for a double-faced card listed by its front face', () => {
    const d = deck({ cards: [{ name: 'Front', qty: 1, board: 'main', addedBy: 'import' }], printings: { 'Front // Back': pick() } });
    expect(priceIn(d, card('Front // Back', 1))).toBe(50);
    expect(shareSnapshot(d, []).prints).toEqual({ Front: ID });
  });

  it('exports the set and number for chosen cards only, and reads them back', () => {
    const d = deck({ commanders: ['Boss'], printings: { Ring: pick({ number: '263★' }), Boss: pick({ set: 'cmm', number: '1' }) } });
    const text = exportText(d.commanders, d.cards, 'moxfield', undefined, exportPrinting(d));
    expect(text).toContain('1 Ring (C21) 263★\n1 Rock\n');
    expect(text).toContain('1 Boss (CMM) 1');
    expect(parseText(text).cards.map((c) => c.name)).toEqual(['Ring', 'Rock']);
    expect(exportPrinting(deck({ printings: undefined }))).toBeUndefined();
  });

  it('shares carry printing ids, and a fork starts at cheapest prices', () => {
    const s = readShared(JSON.parse(JSON.stringify(shareSnapshot(deck(), []))))!;
    expect(s.prints).toEqual({ Ring: ID });
    expect(JSON.stringify(sharedToParsed(s))).not.toContain(ID);
    expect(imagesOf(ID, 2)).toEqual([`https://cards.scryfall.io/normal/front/a/b/${ID}.jpg`, `https://cards.scryfall.io/normal/back/a/b/${ID}.jpg`]);
  });

  it('drops anything in a share that is not an id for a listed card', () => {
    const bad = { commanders: ['Boss'], cards: [['Ring', 1]], prints: { Ring: '../../evil', Other: ID, Boss: 5 } };
    expect(readShared(bad)!.prints).toBeUndefined();
  });

  it('setPrinting saves and clears on the open deck, and undo of a card edit keeps it', () => {
    useStore.setState({ decks: [deck({ printings: undefined })], currentDeckId: 'd' });
    const now = () => useStore.getState().decks[0];
    useStore.getState().setPrinting('Ring', pick());
    expect(now().printings!.Ring.id).toBe(ID);
    useStore.getState().removeCard('Ring');
    useStore.getState().undo();
    expect(priceIn(now(), card('Ring', 1))).toBe(50);
    useStore.getState().setPrinting('Ring', null);
    expect(now().printings).toBeUndefined();
  });
});

describe('finding printings', () => {
  const raw = (over: object) => ({ id: ID, name: 'Ring', image_uris: { normal: 'https://x/normal/a.jpg' }, set: 'c21', set_name: 'Commander 2021', collector_number: '263',
    released_at: '2021-04-23', type_line: 'Artifact', prices: { usd: '1.50' }, finishes: ['nonfoil', 'foil'], legalities: { commander: 'legal' }, layout: 'normal', rarity: 'uncommon', ...over });
  const answer = (body: object, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  beforeEach(() => { tuning.network.scryfallLimitedGapMs = 0; });

  it('lists paper printings, leaving out art cards, gold borders and pictureless ones', async () => {
    answer({ total_cards: 5, has_more: false, data: [
      raw({}), raw({ id: '2', finishes: ['foil'], prices: { usd: null, usd_foil: '30' } }), raw({ id: '3', border_color: 'gold' }),
      raw({ id: '4', layout: 'art_series' }), raw({ id: '5', image_uris: undefined }),
    ] });
    const p = await fetchPrints('Ring');
    expect(p.prints.map((x) => [x.id, x.priceUsd, x.year, !!x.foilOnly])).toEqual([[ID, 1.5, '2021', false], ['2', 30, '2021', true]]);
  });

  it('says so when Scryfall fails, instead of showing none', async () => {
    answer({}, 400);
    await expect(fetchPrints('Ring')).rejects.toThrow();
  });

  it('re-prices chosen printings only once they are a week old', async () => {
    answer({ data: [raw({ prices: { usd: '9' } })] });
    expect(await refreshPicks({ Ring: pick() })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect((await refreshPicks({ Ring: pick({ at: 1 }) }))!.Ring.priceUsd).toBe(9);
  });
});
