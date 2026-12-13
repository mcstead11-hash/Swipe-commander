import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { search, seedCards } from '../src/data/cards';
import { edhrecSource } from '../src/sources/edhrec';
import { findCombos, comboUrl } from '../src/sources/spellbook';
import { parseText } from '../src/engine/importExport';
import { deckNotes, deckStats } from '../src/engine/stats';
import { useStore } from '../src/state/store';
import { mergeSnapshot } from '../src/state/sync';
import { card, deck, baseline, settings } from './fixtures';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sc = (name: string) => ({ object: 'card', name, oracle_id: name, id: name, type_line: 'Artifact', mana_cost: '{1}', cmc: 1, oracle_text: '', color_identity: [], colors: [], legalities: { commander: 'legal' }, prices: {}, keywords: [], image_uris: {} });

describe('Scryfall hiccups', () => {
  it('retries a busy (429) answer instead of returning nothing', async () => {
    let calls = 0;
    globalThis.fetch = (async () => (++calls < 3 ? new Response('busy', { status: 429 }) : json({ data: [sc('Retry Ring')], has_more: false }))) as typeof fetch;
    const r = await search('test-retry-q', 1);
    expect(calls).toBe(3);
    expect(r.map((c) => c.name)).toEqual(['Retry Ring']);
  });

  it("doesn't cache a search whose second page failed", async () => {
    let calls = 0;
    globalThis.fetch = (async (u: string) => {
      calls++;
      if (String(u).includes('page=2')) return new Response('down', { status: 503 });
      return json({ data: [sc('Page One')], has_more: true, next_page: 'https://api.scryfall.com/cards/search?page=2' });
    }) as typeof fetch;
    await search('test-partial-q', 2);
    const before = calls;
    globalThis.fetch = (async () => json({ data: [sc('Page One'), sc('Page Two')], has_more: false })) as typeof fetch;
    const again = await search('test-partial-q', 2);
    expect(before).toBeGreaterThan(1);
    expect(again.map((c) => c.name)).toContain('Page Two');
  });
});

describe('EDHREC partner and background pages', () => {
  it('follows the redirect EDHREC gives for the other name order', async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (u: string) => {
      seen.push(String(u));
      if (String(u).includes('raised-by-giants-wilson')) return json({ redirect: '/commanders/wilson-refined-grizzly-raised-by-giants' });
      return json({ container: { json_dict: { cardlists: [{ cardviews: [{ name: 'Colossus Hammer', synergy: 0.4, num_decks: 50, potential_decks: 100 }] }] } } });
    }) as typeof fetch;
    const out = await edhrecSource.gather({ deck: deck({ commanders: ['Wilson, Refined Grizzly', 'Raised by Giants'] }), commanders: [], identity: ['G'], baseline, settings, favorites: [] });
    expect(seen.some((u) => u.includes('wilson-refined-grizzly-raised-by-giants'))).toBe(true);
    expect(out.map((c) => c.name)).toContain('Colossus Hammer');
  });
});

describe('Commander Spellbook', () => {
  it('goes through the link proxy and says when it is unreachable', async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (u: string, init?: RequestInit) => {
      seen.push(String(u) + ' ' + init?.method);
      return String(u).startsWith('https://proxy.test/') ? json({ results: { included: [{ uses: [{ card: { name: 'A' } }, { card: { name: 'B' } }], produces: [] }], almostIncluded: [] } }) : new Response('', { status: 500 });
    }) as typeof fetch;
    const r = await findCombos(['X'], ['A', 'B'], 'https://proxy.test/?url=');
    expect(seen[0]).toContain('https://proxy.test/?url=https%3A%2F%2Fbackend.commanderspellbook.com');
    expect(seen[0]).toContain('POST');
    expect(r.available).toBe(true);
    expect(r.included[0].cards).toEqual(['A', 'B']);
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
    const down = await findCombos(['X'], ['A', 'C'], 'https://proxy.test/?url=');
    expect(down.available).toBe(false);
  });
  it('keeps what the combo readout shows: images, setup, steps, link', async () => {
    globalThis.fetch = (async () => json({ results: { included: [], almostIncluded: [{
      id: '513-5034', uses: [{ card: { name: 'Hullbreaker Horror', imageUriFrontNormal: 'https://img/h' } }, { card: { name: 'Sol Ring' } }],
      produces: [{ feature: { name: 'Infinite colorless mana' } }], requires: [], legalities: { commander: true }, popularity: 5,
      easyPrerequisites: 'All permanents on the battlefield.', notablePrerequisites: '', manaNeeded: '{1}',
      description: 'Cast Sol Ring.\nReturn it to hand.\n\nRepeat.',
    }] } })) as typeof fetch;
    const r = await findCombos(['Y'], ['Sol Ring'], 'https://proxy.test/?url=');
    const c = r.almost[0];
    expect(c.images).toEqual(['https://img/h', undefined]);
    expect(c.prereqs).toEqual(['All permanents on the battlefield.']);
    expect(c.steps).toEqual(['Cast Sol Ring.', 'Return it to hand.', 'Repeat.']);
    expect(c.mana).toBe('{1}');
    expect(comboUrl(c)).toBe('https://commanderspellbook.com/combo/513-5034/');
  });
});

describe('Imports', () => {
  it('reads the commander from an MTGO-style sideboard', () => {
    const p = parseText("1 Sol Ring\n1 Arcane Signet\n\nSIDEBOARD:\n1 Atraxa, Praetors' Voice");
    expect(p.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(p.maybe).toEqual([]);
  });
  it('keeps a real sideboard as the Sideboard', () => {
    const p = parseText('Commander\n1 Atraxa, Praetors\' Voice\nDeck\n1 Sol Ring\nSideboard\n1 Mind Stone\n1 Fellwar Stone\n1 Wayfarer\'s Bauble');
    expect(p.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(p.side?.map((c) => c.name)).toEqual(['Mind Stone', 'Fellwar Stone', "Wayfarer's Bauble"]);
    expect(p.maybe).toEqual([]);
  });
});

describe('Deck correctness', () => {
  it("doesn't suggest counterspells or tutors in a non-blue deck's notes", () => {
    seedCards([card('Red Cmdr', { identity: ['R'] })]);
    const notes = deckNotes(deckStats(deck({ commanders: ['Red Cmdr'] })), baseline, ['R']);
    expect(notes.some((n) => /counterspell|tutor/i.test(n))).toBe(false);
  });

  it('manual search never adds a second copy of a non-basic', async () => {
    seedCards([card('Solo Cmdr', { identity: ['R'] }), card('Lightning Greaves'), card('Relentless Rats', { oracle: 'A deck can have any number of cards named Relentless Rats.' })]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Solo Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['R'] });
    await s.addCard('Lightning Greaves', 'search');
    await s.addCard('Lightning Greaves', 'search');
    await s.addCard('Relentless Rats', 'search');
    await s.addCard('Relentless Rats', 'search');
    const cards = useStore.getState().decks.find((x) => x.id === d.id)!.cards;
    expect(cards.find((c) => c.name === 'Lightning Greaves')!.qty).toBe(1);
    expect(cards.find((c) => c.name === 'Relentless Rats')!.qty).toBe(2);
  });

  it('a deck deleted on one device stays deleted after sync', () => {
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Solo Cmdr'] });
    const copy = useStore.getState().decks.find((x) => x.id === d.id)!;
    s.deleteDeck(d.id);
    mergeSnapshot({ version: 1, savedAt: Date.now(), decks: [copy], favorites: [], packages: [], baseline, settings: { ...settings } });
    expect(useStore.getState().decks.some((x) => x.id === d.id)).toBe(false);
  });
});
