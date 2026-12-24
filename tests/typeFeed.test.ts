import { describe, it, expect, afterEach } from 'vitest';
import { seedCards } from '../src/data/cards';
import { finish } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { computeRank } from '../src/ui/hooks';
import { useStore } from '../src/state/store';
import { scryfallSource } from '../src/sources/scryfall';
import { tuning } from '../src/config/tuning';
import type { SourceContext } from '../src/sources/types';
import { card, deck, baseline, settings } from './fixtures';

const cmdr = card('Cmdr', { typeLine: 'Legendary Creature — Elf', identity: ['G'] });
const cards = [
  card('Bear', { typeLine: 'Creature — Bear', identity: ['G'], mv: 2, oracle: 'When this creature enters, draw a card.' }),
  card('Golem', { typeLine: 'Artifact Creature — Golem', identity: [], mv: 4, oracle: 'Trample' }),
  card('Rock', { typeLine: 'Artifact', identity: [], mv: 2, oracle: '{T}: Add {G}.' }),
  card('Growth', { typeLine: 'Sorcery', identity: ['G'], mv: 2, oracle: 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.' }),
  card('Off Color', { typeLine: 'Artifact', identity: ['R'], mv: 2, oracle: 'Haste' }),
  card('Omen // Relic', { typeLine: 'Enchantment // Artifact', identity: ['G'], mv: 3, oracle: 'Draw a card.' }),
];
seedCards([cmdr, ...cards]);

const rank = (filter: Parameters<typeof computeRank>[0]['filter'], patch = {}) => {
  const d = deck({ commanders: ['Cmdr'], ...patch });
  return finish(computeRank({
    filter, deck: d, stats: deckStats(d), pool: new Map(cards.map((c) => [c.name, { name: c.name, signals: {}, reasons: [] }])), poolCards: cards, landCards: [],
    baseline, settings, identity: ['G'], combos: { almost: [] },
  })).ranked;
};

describe('card-type feeds (Stats > Card Types)', () => {
  it('show only cards whose front face has the type, in the deck\'s colors', () => {
    expect(rank({ kind: 'type', type: 'Artifact' }).map((r) => r.card.name).sort()).toEqual(['Golem', 'Rock']);
    expect(rank({ kind: 'type', type: 'Creature' }).map((r) => r.card.name).sort()).toEqual(['Bear', 'Golem']);
    expect(rank({ kind: 'type', type: 'Battle' })).toEqual([]);
  });

  it('rank cards exactly like the main feed, minus the other types', () => {
    const vision = { picks: [], features: ['theme:draw'], goalFeatures: ['theme:draw'] };
    const main = rank({ kind: 'main' }, { vision }).filter((r) => r.card.typeLine.includes('Artifact') && !r.card.name.includes('//'));
    const type = rank({ kind: 'type', type: 'Artifact' }, { vision });
    expect(type.map((r) => [r.card.name, r.score])).toEqual(main.map((r) => [r.card.name, r.score]));
  });
});

describe('finding more of one type', () => {
  const orig = globalThis.fetch;
  afterEach(() => { globalThis.fetch = orig; });
  it('searches Scryfall for that type in the deck\'s colors, starting with the most played', async () => {
    tuning.network.scryfallDelayMs = tuning.network.scryfallLimitedGapMs = 0;
    const asked: string[] = [];
    globalThis.fetch = (async (u: string) => {
      asked.push(new URL(String(u)).searchParams.get('q') ?? '');
      return new Response(JSON.stringify({ data: [{ name: 'Invasion of Test', id: 'i', oracle_id: 'i', type_line: 'Battle — Siege', color_identity: ['G'], legalities: { commander: 'legal' }, rarity: 'rare', prices: {} }] }), { status: 200 });
    }) as typeof fetch;
    const ctx = { deck: deck({ commanders: ['Cmdr'] }), commanders: [cmdr], identity: ['G'], baseline, settings, favorites: [] } as SourceContext;
    const found = await scryfallSource.moreOfType!(ctx, 'Battle', 0);
    expect(asked[0]).toMatch(/^t:battle id<=g .*-t:land/i);
    expect(found.map((c) => c.name)).toEqual(['Invasion of Test']);
  });

  it('keeps turning pages past cards already in the pool until there are new ones to swipe', async () => {
    tuning.network.scryfallDelayMs = tuning.network.scryfallLimitedGapMs = 0;
    const raw = (name: string) => ({ name, id: name, oracle_id: name, type_line: 'Creature — Elf', color_identity: ['G'], legalities: { commander: 'legal' }, rarity: 'rare', prices: {} });
    const old = Array.from({ length: 175 }, (_, i) => raw('Old Elf ' + i));
    const more = Array.from({ length: 30 }, (_, i) => raw('New Elf ' + i));
    globalThis.fetch = (async (u: string) => {
      const second = String(u).includes('page=2');
      return new Response(JSON.stringify(second ? { data: more, has_more: false } : { data: old, has_more: true, next_page: 'https://api.scryfall.com/cards/search?page=2' }), { status: 200 });
    }) as typeof fetch;
    const oldCards = old.map((c) => card(c.name, { typeLine: 'Creature — Elf', identity: ['G'] }));
    seedCards(oldCards);
    // A full deck that has already swiped every creature in its pool.
    const d = deck({ id: 'full', commanders: ['Cmdr'], swipeCount: 175, skipped: oldCards.map((c) => c.name), skips: Object.fromEntries(oldCards.map((c) => [c.name, { n: 2, at: 0 }])) });
    useStore.setState({ decks: [d], currentDeckId: 'full', identity: ['G'], pool: new Map(), poolCards: oldCards, landCards: [], loading: '' });
    expect(await useStore.getState().loadMore('Creature')).toBe(30);
    expect(useStore.getState().loading).toBe('');
    expect(await useStore.getState().loadMore('Creature')).toBe(0); // the end: the feed stops asking by itself
  });
});
