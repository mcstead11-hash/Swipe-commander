import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { autocomplete, cached, getCards, isJunk, isPlayable, randomCard, search, trimCard } from '../src/data/cards';
import { excluded } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { card, deck } from './fixtures';

// Sticker sheets, Attractions, tokens, art series etc. must never be shown or suggested anywhere.
const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const sc = (name: string, p: Record<string, unknown> = {}) => ({ object: 'card', name, oracle_id: name, id: name, layout: 'normal', type_line: 'Creature — Bird', mana_cost: '{1}', cmc: 1, oracle_text: '', color_identity: [], colors: [], legalities: { commander: 'legal' }, prices: {}, keywords: [], image_uris: {}, ...p });

const sticker = sc('Elemental Time Flamingo', { layout: 'token', type_line: 'Stickers', set_type: 'token' });
const stickerLegal = sc('Ancestral Hot Dog Minotaur', { type_line: 'Stickers' }); // even if Scryfall called it legal
const junk = [
  stickerLegal,
  sc('Balloon Stand', { type_line: 'Artifact — Attraction' }),
  sc('Saproling', { layout: 'token', type_line: 'Token Creature — Saproling' }),
  sc('Elspeth Emblem', { layout: 'emblem', type_line: 'Emblem — Elspeth' }),
  sc('Sol Ring Art', { layout: 'art_series', type_line: 'Card // Card' }),
  sc('Acorn Guy', { security_stamp: 'acorn' }),
  sc('Silver Guy', { border_color: 'silver' }),
  sc('Undercity', { layout: 'token', type_line: 'Dungeon' }),
];

describe('playable cards only', () => {
  it('flags sticker sheets and other non-cards as junk, real cards (incl. DFCs, planeswalkers, sagas) as fine', () => {
    for (const j of junk) expect(isJunk(j), j.name).toBe(true);
    expect(isJunk(sticker)).toBe(true);
    for (const ok of [sc('Grizzly Bears'), sc('Jace', { type_line: 'Legendary Planeswalker — Jace' }), sc('Delver', { layout: 'transform', type_line: 'Creature — Human // Creature — Insect' }), sc('Cult', { type_line: 'Enchantment — Saga' }), sc('Lightning', { type_line: 'Instant' })])
      expect(isJunk(ok), ok.name).toBe(false);
  });

  it('isPlayable also needs Commander legality (banned, not legal)', () => {
    expect(isPlayable(trimCard(sc('Grizzly Bears')))).toBe(true);
    expect(isPlayable(trimCard(sc('Banned Thing', { legalities: { commander: 'banned' } })))).toBe(false);
    expect(isPlayable(trimCard(stickerLegal))).toBe(false);
    // Old cached cards have no layout field: the type line still catches them.
    expect(isPlayable(card('Old Sticker', { typeLine: 'Stickers' }))).toBe(false);
  });

  it('feeds exclude unplayable cards even when legality says legal', () => {
    const d = deck();
    expect(excluded(card('Stick', { typeLine: 'Stickers' }), d, deckStats(d), [])).toBe('not legal');
    expect(excluded(card('Balloon', { typeLine: 'Artifact — Attraction' }), d, deckStats(d), [])).toBe('not legal');
    expect(excluded(card('Fine Bird', { typeLine: 'Creature — Bird' }), d, deckStats(d), [])).toBeNull();
  });

  it('Scryfall searches, name lookups and random rolls drop junk at the source', async () => {
    globalThis.fetch = (async () => json({ data: [sc('Real Bird'), sticker, ...junk], has_more: false })) as typeof fetch;
    const r = await search('test-junk-q', 1);
    expect(r.map((c) => c.name)).toEqual(['Real Bird']);
    expect(cached('Elemental Time Flamingo')).toBeUndefined();

    globalThis.fetch = (async () => json({ data: [sc('Real Bird 2'), sc('Balloon Stand 2', { type_line: 'Artifact — Attraction' })] })) as typeof fetch;
    const m = await getCards(['Real Bird 2', 'Balloon Stand 2']);
    expect([...m.values()].map((c) => c.name)).toEqual(['Real Bird 2']);

    globalThis.fetch = (async () => json(sticker)) as typeof fetch;
    expect(await randomCard('is:commander')).toBeUndefined();

    globalThis.fetch = (async () => json({ data: ['Elemental Time Flamingo', 'Real Bird'] })) as typeof fetch;
    expect(await autocomplete('el')).toEqual(['Real Bird']);
  });
});
