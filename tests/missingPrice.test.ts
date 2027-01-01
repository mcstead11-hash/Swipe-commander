import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cached, getCards, refreshLowPrices, search, seedCards, trimCard } from '../src/data/cards';
import { kvSetMany } from '../src/data/cache';
import { recordPrices } from '../src/data/priceHistory';
import { overBudget, priceOf } from '../src/engine/budget';
import { deckStats } from '../src/engine/stats';
import { useStore } from '../src/state/store';
import { tuning } from '../src/config/tuning';
import { card, deck } from './fixtures';

// Parallax Wave (about $25) came up as "no price" on a $50 deck (Matt 2027-01-01).
const raw = (name: string, usd: string | null, over: object = {}) => ({
  id: name, oracle_id: name, name, set: 'nem', type_line: 'Enchantment', rarity: 'rare', legalities: { commander: 'legal' },
  color_identity: ['W'], image_uris: { normal: 'nem.jpg' }, games: ['paper'], digital: false, prices: { usd }, ...over,
});
/** Answers a default-printing search with `first`, and a cheapest-printing one with `low`. */
const answer = (first: object[], low: object[]) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
  new Response(JSON.stringify({ data: decodeURIComponent(url).includes('usd-low') || url.endsWith('/collection') ? low : first, has_more: false }))));
beforeEach(() => { tuning.network.scryfallDelayMs = tuning.network.scryfallLimitedGapMs = 0; });
afterEach(() => vi.unstubAllGlobals());

it('a search keeps the cheapest price saved on this device, even before that card was loaded', async () => {
  const saved = { ...trimCard(raw('Wave A', '25.54')), lowPriceAt: Date.now(), lowPriceCur: 'usd' as const };
  await kvSetMany('cards', [['wave a', saved]]);
  answer([raw('Wave A', null)], []);
  const [c] = await search('wave a search');
  expect(priceOf(c)).toBe(25.54);
  expect(cached('Wave A')!.lowPriceAt).toBeTruthy();
});

it('a saved copy with no price, from before paper printings were asked for, is fetched again before use', async () => {
  const { digital: _d, ...old } = trimCard(raw('Wave B', null));
  await kvSetMany('cards', [['wave b', old]]);
  answer([], [raw('Wave B', '26.00')]);
  expect((await getCards(['Wave B'])).get('wave b')!.priceUsd).toBe(26);
  expect(priceOf(old)).toBe(26); // the older copy reads it too
});

it('a price Scryfall stops giving falls back to the last one saved here', async () => {
  seedCards([trimCard(raw('Wave C', null)), trimCard(raw('Wave D', null))]);
  await recordPrices([trimCard(raw('Wave C', '25.54'))]);
  answer([], [raw('Wave C', null), raw('Wave D', null)]);
  await refreshLowPrices(['Wave C', 'Wave D']);
  expect(priceOf(cached('Wave C')!)).toBe(25.54);
  expect(priceOf(cached('Wave D')!)).toBeNull(); // truly unknown: still no price, and never hidden for it
});

it('a budget deck finds the price of a new card before offering it', async () => {
  seedCards([card('Cmdr', { identity: ['W'], priceUsd: 1 })]);
  answer([raw('Wave E', null)], [raw('Wave E', '25.00')]);
  const d = deck({ id: 'b50', commanders: ['Cmdr'], budgetDeck: 50 });
  useStore.setState({ decks: [d], currentDeckId: 'b50', identity: ['W'], pool: new Map(), poolCards: [], landCards: [], loading: '' });
  await search('wave e search');
  await useStore.getState().keepCards(['Wave E']);
  const c = useStore.getState().poolCards.find((x) => x.name === 'Wave E')!;
  expect(priceOf(c)).toBe(25);
  expect(overBudget(c, d, deckStats(d))).toBe('over deck budget');
});
