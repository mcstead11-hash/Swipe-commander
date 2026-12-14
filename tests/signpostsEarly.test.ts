import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const raw = (name: string) => ({ name, id: name, oracle_id: name, type_line: 'Creature — Elf', oracle_text: 'Whenever another creature dies, draw a card.', color_identity: ['G'], legalities: { commander: 'legal' }, rarity: 'common', prices: { usd: '1' } });

describe('Deck Direction starts before the whole pool is in (Matt 2026-12-14)', () => {
  it('signposts are ready once the commander’s EDHREC cards are merged, while the slow searches still run', async () => {
    seedCards([card('Early Cmdr', { identity: ['G'], typeLine: 'Legendary Creature — Elf' })]);
    const names = Array.from({ length: 120 }, (_, i) => `Early Card ${i}`);
    let searches = 0;
    globalThis.fetch = (async (u: string, init?: RequestInit) => {
      const url = String(u);
      if (url.includes('json.edhrec.com')) {
        return new Response(JSON.stringify({ container: { json_dict: { cardlists: [{ cardviews: names.map((name, i) => ({ name, synergy: 0.5 - i / 300, num_decks: 50, potential_decks: 100 })) }] } } }), { status: 200 });
      }
      if (url.includes('/cards/collection')) {
        const ids: { name: string }[] = JSON.parse(String(init?.body)).identifiers;
        return new Response(JSON.stringify({ data: ids.map((i) => raw(names.find((n) => n.toLowerCase() === i.name.toLowerCase()) || i.name)) }), { status: 200 });
      }
      if (url.includes('/cards/search')) { searches++; await sleep(150); return new Response(JSON.stringify({ data: [], has_more: false }), { status: 200 }); }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Early Cmdr'] });
    const open = s.openDeck(d.id);
    for (let i = 0; i < 200 && !useStore.getState().signpostsReady; i++) await sleep(10);
    const st = useStore.getState();
    expect(st.signpostsReady).toBe(true);
    expect(st.loading).not.toBe(''); // the role and land searches are still going
    expect(st.poolCards.length).toBeGreaterThanOrEqual(100); // the whole page, not just the first 75
    expect(searches).toBeLessThan(10);
    await open;
    expect(useStore.getState().signpostsReady).toBe(true);
  }, 20_000);

  it('waits for the full load when the commander page has too few cards', async () => {
    seedCards([card('Thin Cmdr', { identity: ['G'], typeLine: 'Legendary Creature — Elf' })]);
    globalThis.fetch = (async (u: string, init?: RequestInit) => {
      const url = String(u);
      if (url.includes('json.edhrec.com')) return new Response(JSON.stringify({ container: { json_dict: { cardlists: [{ cardviews: [{ name: 'Thin One', synergy: 0.3, num_decks: 5, potential_decks: 10 }] }] } } }), { status: 200 });
      if (url.includes('/cards/collection')) return new Response(JSON.stringify({ data: JSON.parse(String(init?.body)).identifiers.map(() => raw('Thin One')) }), { status: 200 });
      if (url.includes('/cards/search')) { await sleep(20); return new Response(JSON.stringify({ data: [], has_more: false }), { status: 200 }); }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Thin Cmdr'] });
    const open = s.openDeck(d.id);
    await sleep(60);
    if (useStore.getState().loading) expect(useStore.getState().signpostsReady).toBe(false);
    await open;
    expect(useStore.getState().signpostsReady).toBe(true);
  });
});
