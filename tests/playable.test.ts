import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { notReal } from '../src/engine/commander';
import { applyBulk } from '../src/engine/bulk';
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

  // As Scryfall lists them (checked live 2026-12-31): the combined back is "legal", with a mana value but no mana cost.
  const mishra = sc('Mishra, Lost to Phyrexia', { layout: 'meld', type_line: 'Legendary Artifact Creature — Phyrexian Artificer', mana_cost: '', cmc: 7 });
  const urza = sc('Urza, Planeswalker', { layout: 'meld', type_line: 'Legendary Planeswalker — Urza', mana_cost: '', cmc: 8 });
  const halves = [
    sc('Mishra, Claimed by Gix', { layout: 'meld', type_line: 'Legendary Creature — Phyrexian Human Artificer', mana_cost: '{2}{B}{R}', cmc: 4 }),
    sc('Phyrexian Dragon Engine', { layout: 'meld', type_line: 'Artifact Creature — Phyrexian Dragon', mana_cost: '{3}', cmc: 3 }),
    sc('Hanweir Battlements', { layout: 'meld', type_line: 'Land', mana_cost: '', cmc: 0 }),
  ];
  it('drops what a meld pair turns into, keeps its two halves and real cards without a mana cost', async () => {
    for (const m of [mishra, urza]) {
      expect(isJunk(m), m.name).toBe(true);
      expect(isPlayable(trimCard(m)), m.name).toBe(false);
      expect(isPlayable({ ...trimCard(m), layout: undefined }), m.name + ' cached long ago').toBe(false);
    }
    const free = [sc('Ancestral Vision', { type_line: 'Sorcery', mana_cost: '', cmc: 0 }), sc('Dryad Arbor', { type_line: 'Land Creature — Forest Dryad', mana_cost: '', cmc: 0 }),
      sc('Delver // Aberration', { layout: 'transform', mana_cost: undefined, card_faces: [{ mana_cost: '{U}', type_line: 'Creature' }, { mana_cost: '', type_line: 'Creature' }] })];
    for (const ok of [...halves, ...free]) {
      expect(isJunk(ok), ok.name).toBe(false);
      expect(isPlayable(trimCard(ok)), ok.name).toBe(true);
      expect(isPlayable({ ...trimCard(ok), layout: undefined }), ok.name).toBe(true);
    }
    globalThis.fetch = (async () => json({ data: [mishra, ...halves], has_more: false })) as typeof fetch;
    expect((await search('test-meld-q', 1)).map((c) => c.name)).toEqual(halves.map((c) => c.name));
  });

  it('name suggestions leave out one never seen before', async () => {
    globalThis.fetch = (async (url: string) => json(String(url).includes('autocomplete')
      ? { data: ['Ragnarok, Divine Deliverance', 'Ragnarok Bird', 'Ragnarok Cat'] }
      : { data: [sc('Ragnarok, Divine Deliverance', { layout: 'meld', mana_cost: '', cmc: 7 }), sc('Ragnarok Bird'), sc('Ragnarok Cat')] })) as typeof fetch;
    expect(await autocomplete('ragnarok')).toEqual(['Ragnarok Bird', 'Ragnarok Cat']);
  });

  it('one already in a deck is flagged once looked up, doesn\'t count, and can be removed', async () => {
    const entry = (name: string) => ({ name, qty: 1, board: 'main' as const, addedBy: 'import' as const });
    const d = deck({ cards: [entry('Brisela, Voice of Nightmares'), entry('Meld Bird'), entry('Not Loaded')] });
    expect(notReal(d)).toEqual([]);
    globalThis.fetch = (async () => json({ data: [sc('Brisela, Voice of Nightmares', { layout: 'meld', mana_cost: '', cmc: 11 }), sc('Meld Bird')] })) as typeof fetch;
    const before = deckStats(d).size;
    await getCards(d.cards.map((c) => c.name));
    expect(notReal(d).map((c) => c.name)).toEqual(['Brisela, Voice of Nightmares']);
    expect(deckStats(d).size).toBe(before + 1); // only the bird
    expect(applyBulk(d, notReal(d), { what: 'remove' }).cards.map((c) => c.name)).toEqual(['Meld Bird', 'Not Loaded']);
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
