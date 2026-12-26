import { describe, it, expect, afterEach } from 'vitest';
import { earlyCards } from '../src/engine/fastStart';
import { popularNames } from '../src/data/popular';
import { scryfallFetch } from '../src/data/http';
import { tuning } from '../src/config/tuning';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });

describe('fast start (first cards while the pool loads)', () => {
  it('takes the commander page’s highest-synergy cards, play rate breaking ties, one lookup’s worth', () => {
    const c = (name: string, synergy: number, inclusion: number) => ({ name, signals: { 'edhrec.synergy': synergy, 'edhrec.inclusion': inclusion }, reasons: [] });
    const found = [c('Staple', 0, 0.9), c('Signature', 0.6, 0.4), c('Niche', 0.3, 0.1), ...Array.from({ length: 100 }, (_, i) => c(`Filler ${i}`, -0.1, 0.01))];
    const early = earlyCards(found);
    expect(early.length).toBe(tuning.feed.fastStartCards);
    expect(early.slice(0, 3).map((x) => x.name)).toEqual(['Signature', 'Staple', 'Niche']);
  });

  it('an urgent Scryfall request goes ahead of searches already queued', async () => {
    const was = { gap: tuning.network.scryfallLimitedGapMs, d: tuning.network.scryfallDelayMs };
    tuning.network.scryfallLimitedGapMs = 50; tuning.network.scryfallDelayMs = 0; // wide enough that a busy machine queues all five before the second may start
    const order: string[] = [];
    globalThis.fetch = (async (u: string) => { order.push(String(u).split('q=')[1] || 'collection'); return new Response('{}', { status: 200 }); }) as typeof fetch;
    const jobs = [1, 2, 3, 4].map((i) => scryfallFetch(`https://api.scryfall.com/cards/search?q=s${i}`));
    jobs.push(scryfallFetch('https://api.scryfall.com/cards/collection', { method: 'POST' }, { urgent: true }));
    await Promise.all(jobs);
    Object.assign(tuning.network, { scryfallLimitedGapMs: was.gap, scryfallDelayMs: was.d });
    // s1 was already on its way; the urgent lookup is next.
    expect(order.indexOf('collection')).toBeLessThanOrEqual(1);
  });
});

describe('popular commanders', () => {
  it('reads single commanders from EDHREC’s commanders page and drops partner pairs', () => {
    const json = { container: { json_dict: { cardlists: [{ cardviews: [{ name: 'Edgar Markov' }, { name: 'Kraum + Tymna' }, { name: 'Edgar Markov' }, { name: 'Vivi Ornitier' }] }] } } };
    expect(popularNames(json)).toEqual(['Edgar Markov', 'Vivi Ornitier']);
    expect(popularNames(null)).toEqual([]);
  });
});
