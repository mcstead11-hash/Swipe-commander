import { describe, it, expect, afterEach } from 'vitest';
import { seedCards, trimCard, isStale, refreshLowPrices, cached } from '../src/data/cards';
import { excluded } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { upgradePairs } from '../src/engine/upgrade';
import { planFinish, applyAdds } from '../src/engine/finish';
import { planPackage } from '../src/engine/packages';
import { breaksConcept, conceptFilters } from '../src/engine/concept';
import { parseMoney, priceInfo, priceLabel, setCurrency, budgetWarning, overBudget, maxCardPrice, priceTone } from '../src/engine/budget';
import { tuning } from '../src/config/tuning';
import type { Card } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck, settings, baseline } from './fixtures';

/** Scryfall-shaped card JSON (the fields trimCard reads), with real-world price shapes. */
function raw(name: string, prices: Record<string, string | null>, extra: Record<string, unknown> = {}) {
  return {
    object: 'card', id: 'id-' + name, oracle_id: 'o-' + name, name, layout: 'normal', mana_cost: '{1}{G}', cmc: 2,
    type_line: 'Sorcery', oracle_text: 'Draw a card.', colors: ['G'], color_identity: ['G'],
    image_uris: { normal: `https://cards.scryfall.io/normal/${name}.jpg` },
    prices: { usd: null, usd_foil: null, usd_etched: null, eur: null, eur_foil: null, tix: null, ...prices },
    edhrec_rank: 500, keywords: [], legalities: { commander: 'legal' }, rarity: 'common', set: 'cmm', set_name: 'Commander Masters',
    scryfall_uri: 'https://scryfall.com/card/x', ...extra,
  };
}

afterEach(() => setCurrency('usd'));

describe('reading Scryfall prices', () => {
  it('uses the nonfoil price, falling back to foil then etched; strings become numbers', () => {
    expect(trimCard(raw('A', { usd: '0.25', usd_foil: '3.10' })).priceUsd).toBe(0.25);
    expect(trimCard(raw('B', { usd_foil: '1.99' })).priceUsd).toBe(1.99); // foil-only printing
    expect(trimCard(raw('C', { usd_etched: '4.50' })).priceUsd).toBe(4.5); // etched-only
    expect(trimCard(raw('D', {})).priceUsd).toBeNull(); // no price at all
    expect(trimCard(raw('E', { usd: '', eur: '0.40' })).priceEur).toBe(0.4);
    expect(trimCard(raw('F', { usd: '1.00' })).fetchedAt).toBeGreaterThan(0);
  });

  it('modal DFCs carry one price for the card (top level), not per face', () => {
    const mdfc = raw('Turntimber Symbiosis // Turntimber, Serpentine Wood', { usd: '0.79', eur: '0.65' }, {
      layout: 'modal_dfc', image_uris: undefined, mana_cost: undefined, type_line: undefined, oracle_text: undefined,
      card_faces: [
        { name: 'Turntimber Symbiosis', mana_cost: '{4}{G}{G}{G}', type_line: 'Sorcery', oracle_text: 'Look at the top seven…', image_uris: { normal: 'a' } },
        { name: 'Turntimber, Serpentine Wood', mana_cost: '', type_line: 'Land', oracle_text: '{T}: Add {G}.', image_uris: { normal: 'b' } },
      ],
    });
    const c = trimCard(mdfc);
    expect(c.isMdfcLand).toBe(true);
    expect(c.priceUsd).toBe(0.79);
    expect(c.priceEur).toBe(0.65);
  });

  it('cached cards older than a week (or from before prices were dated) are fetched again', () => {
    const now = Date.now();
    const fresh = trimCard(raw('G', { usd: '1' }));
    expect(isStale(fresh, now)).toBe(false);
    expect(isStale({ ...fresh, fetchedAt: now - 8 * 86400e3 }, now)).toBe(true);
    expect(isStale({ ...fresh, fetchedAt: undefined }, now)).toBe(true);
  });
});

describe('currency', () => {
  const both = card('Both', { priceUsd: 2, priceEur: 1.5 });
  const usdOnly = card('UsdOnly', { priceUsd: 2, priceEur: null });
  const none = card('None', { priceUsd: null, priceEur: null });
  it('dollars use usd, euros use eur (Cardmarket) rather than converting', () => {
    expect(priceLabel(both)).toBe('$2.00');
    setCurrency('eur');
    expect(priceLabel(both)).toBe('€1.50');
  });
  it('a missing price in your currency is converted from the other and marked ≈', () => {
    setCurrency('eur');
    expect(priceInfo(usdOnly)).toEqual({ value: +(2 * tuning.budget.eurPerUsd).toFixed(2), approx: true });
    expect(priceLabel(usdOnly)).toMatch(/^≈€/);
    expect(priceLabel(none)).toBe('no price');
  });
  it('deck totals and caps follow the currency', () => {
    const d = deck({ commanders: [], cards: [{ name: 'Both', qty: 1, board: 'main', addedBy: 'swipe' }] });
    seedCards([both]);
    expect(deckStats(d).price).toBe(2);
    setCurrency('eur');
    expect(deckStats(d).price).toBe(1.5);
    expect(overBudget(card('X', { priceUsd: 5, priceEur: 1.8 }), deck({ budgetCard: 2 }), 0)).toBeNull(); // €1.80 under a €2 cap
  });
  it('the Under $1 rule becomes Under €1 with euro prices', () => {
    const c = { text: 'x', rules: [{ key: 'cheap' as const }] };
    expect(breaksConcept(card('P', { priceUsd: 1.2, priceEur: 0.8 }), c)).toBe('Over $1');
    setCurrency('eur');
    expect(breaksConcept(card('P', { priceUsd: 1.2, priceEur: 0.8 }), c)).toBeNull();
    expect(conceptFilters(c)).toContain('eur<=1');
  });
});

describe('typing a cap', () => {
  it('accepts $, commas, comma decimals and spaces; empty/zero/garbage = no cap', () => {
    expect(parseMoney('5')).toBe(5);
    expect(parseMoney('$5')).toBe(5);
    expect(parseMoney(' €40 ')).toBe(40);
    expect(parseMoney('2.50')).toBe(2.5);
    expect(parseMoney('2,50')).toBe(2.5);
    expect(parseMoney('1,000')).toBe(1000);
    expect(parseMoney('.5')).toBe(0.5);
    expect(parseMoney('2.')).toBe(2); // mid-typing a decimal
    expect(parseMoney('')).toBeUndefined();
    expect(parseMoney('0')).toBeUndefined();
    expect(parseMoney('abc')).toBeUndefined();
    expect(parseMoney('-5')).toBeUndefined();
  });
});

describe('budget caps in the feed', () => {
  const G = { identity: ['G'] as Card['identity'] };
  const cmdr = card('Budget Cmdr', { ...G, typeLine: 'Legendary Creature — Elf', priceUsd: 3 });
  const cheap = card('Cheap Spell', { ...G, priceUsd: 0.5 });
  const mid = card('Mid Spell', { ...G, priceUsd: 4 });
  const pricey = card('Pricey Spell', { ...G, priceUsd: 40 });
  const unpriced = card('Unpriced Spell', { ...G, priceUsd: null });
  const wastes = card('Wastes', { typeLine: 'Basic Land', isLand: true, priceUsd: 0.2 });
  seedCards([cmdr, cheap, mid, pricey, unpriced, wastes]);
  const d = (p = {}) => deck({ commanders: ['Budget Cmdr'], ...p });

  it('per-card cap hides cards over it; exactly at the cap is fine', () => {
    const dk = d({ budgetCard: 4 });
    const st = deckStats(dk);
    expect(excluded(pricey, dk, st, ['G'])).toBe('over card budget');
    expect(excluded(mid, dk, st, ['G'])).toBeNull();
  });

  it('cards with no price pass caps (never hidden for missing data) and say so', () => {
    const dk = d({ budgetCard: 1, budgetDeck: 5 });
    expect(excluded(unpriced, dk, deckStats(dk), ['G'])).toBeNull();
    expect(priceLabel(unpriced)).toBe('no price');
  });

  it('deck total counts commanders and quantities, not the maybeboard', () => {
    const dk = d({ cards: [
      { name: 'Wastes', qty: 30, board: 'main', addedBy: 'finish' },
      { name: 'Mid Spell', qty: 1, board: 'main', addedBy: 'swipe' },
      { name: 'Pricey Spell', qty: 1, board: 'maybe', addedBy: 'swipe' },
    ] });
    expect(deckStats(dk).price).toBeCloseTo(3 + 30 * 0.2 + 4, 5);
  });

  it('deck cap: a $100 deck shows a $40 key card early, but keeps money back for the empty slots', () => {
    const dk = d({ budgetDeck: 100 }); // $3 commander, 99 slots open
    const st = deckStats(dk);
    expect(excluded(card('Forty', { ...G, priceUsd: 40 }), dk, st, ['G'])).toBeNull();
    expect(excluded(card('Seventy', { ...G, priceUsd: 70 }), dk, st, ['G'])).toBeNull(); // $97 left - 98 x $0.25
    expect(excluded(card('Eighty', { ...G, priceUsd: 80 }), dk, st, ['G'])).toBe('over deck budget');
    expect(maxCardPrice(dk, st.price, 98)).toBeCloseTo(97 - 98 * 0.25, 5);
  });

  it('deck cap: once money is tight, each card gets at most an even share of what\'s left', () => {
    const dk = d({ budgetDeck: 10, cards: [{ name: 'Mid Spell', qty: 1, board: 'main', addedBy: 'swipe' }] }); // $7 spent, $3 for 98 slots
    const st = deckStats(dk);
    expect(excluded(card('Dime', { ...G, priceUsd: 0.03 }), dk, st, ['G'])).toBeNull();
    expect(excluded(card('Quarter', { ...G, priceUsd: 0.25 }), dk, st, ['G'])).toBe('over deck budget');
  });

  it('the price tag warms up when a card is a big bite of what\'s left', () => {
    const dk = d({ budgetDeck: 100 });
    const st = deckStats(dk);
    expect(priceTone(card('Twenty', { priceUsd: 20 }), dk, st.price, st.size)).toBe('pricey');
    expect(priceTone(card('Two', { priceUsd: 2 }), dk, st.price, st.size)).toBeNull();
    expect(priceTone(card('Twenty', { priceUsd: 20 }), d(), st.price, st.size)).toBeNull(); // no deck cap
  });

  it('a swap frees the outgoing card\'s price, so a deck at its cap can still swap', () => {
    const dk = d({ budgetDeck: 7, cards: [{ name: 'Mid Spell', qty: 1, board: 'main', addedBy: 'swipe' }] }); // exactly at cap
    const st = deckStats(dk);
    expect(excluded(cheap, dk, st, ['G'])).toBe('over deck budget');
    expect(excluded(cheap, dk, st, ['G'], 4)).toBeNull();
    const over = d({ budgetDeck: 5, cards: [{ name: 'Mid Spell', qty: 1, board: 'main', addedBy: 'swipe' }] }); // already over
    expect(excluded(cheap, over, deckStats(over), ['G'], 4)).toBeNull(); // swapping down is always allowed
    expect(excluded(card('Five', { priceUsd: 5 }), over, deckStats(over), ['G'], 4)).toBe('over deck budget');
  });

  it('search adds are allowed but warned about', () => {
    const dk = d({ budgetCard: 10 });
    expect(budgetWarning(pricey, dk, deckStats(dk).price)).toBe('Over your $10 per-card cap');
    expect(budgetWarning(cheap, dk, deckStats(dk).price)).toBeNull();
  });

  it('base packages skip cards over the per-card cap and flag going over the deck budget', () => {
    const dk = d({ budgetCard: 5, budgetDeck: 6 });
    const plan = planPackage({ id: 'p', name: 'P', updatedAt: 0, cards: ['Cheap Spell', 'Mid Spell', 'Pricey Spell'] }, dk, ['G']);
    expect(plan.overBudget).toEqual(['Pricey Spell']);
    expect(plan.add.map((c) => c.name)).toEqual(['Cheap Spell', 'Mid Spell']);
    expect(plan.overDeckBudget).toMatch(/\$8.*\$6/);
  });
});

describe('Upgrade: Cut cost', () => {
  const B = { identity: ['B'] as Card['identity'], manaCost: '{1}{B}', mv: 2 };
  const cmdr = card('Cost Cmdr', { ...B, typeLine: 'Legendary Creature — Zombie', priceUsd: 2 });
  const expensive = Array.from({ length: 6 }, (_, i) => card('Gold Kill ' + i, { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', priceUsd: 30 + i }));
  const budget = Array.from({ length: 6 }, (_, i) => card('Tin Kill ' + i, { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', priceUsd: 0.5 }));
  const mystery = card('Mystery Kill', { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', priceUsd: null, edhrecRank: 1 });
  seedCards([cmdr, ...expensive, ...budget, mystery]);
  const pool = new Map<string, Candidate>([...budget, mystery].map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': 0.4 }, reasons: [] }]));
  const dk = deck({ commanders: ['Cost Cmdr'], cards: expensive.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'import' as const })) });

  it('works on a deck already over its budget (that\'s when you need it)', () => {
    const d = { ...dk, budgetDeck: 100 }; // deck is ~$197
    const pairs = upgradePairs('budget', pool, [...budget, mystery], { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set());
    expect(pairs.length).toBe(6);
    expect(pairs[0].cut.card.name).toBe('Gold Kill 5'); // priciest first
    expect(pairs[0].note).toBe('Saves $34.50');
  });

  it('never offers a card with no price as a saving', () => {
    const pairs = upgradePairs('budget', pool, [...budget, mystery], { deck: dk, stats: deckStats(dk), baseline, settings }, ['B'], new Set());
    expect(pairs.some((p) => p.add.card.name === 'Mystery Kill')).toBe(false);
  });

  it('other upgrade goals respect the deck cap, counting the cut as freed', () => {
    const shiny = card('Shiny Kill', { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', priceUsd: 50, edhrecRank: 1 });
    seedCards([shiny]);
    const p2 = new Map(pool).set('Shiny Kill', { name: 'Shiny Kill', signals: { 'edhrec.inclusion': 1 }, reasons: [] });
    const d = { ...dk, budgetDeck: 200 }; // ~$197 spent: +$50 -$30..35 goes over
    const pairs = upgradePairs('powerUp', p2, [shiny], { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set());
    expect(pairs.some((p) => p.add.card.name === 'Shiny Kill')).toBe(false);
    const roomy = { ...dk, budgetDeck: 260 }; // room for +$15 net, with money kept back for the 93 empty slots
    const ok = upgradePairs('powerUp', p2, [shiny], { deck: roomy, stats: deckStats(roomy), baseline, settings }, ['B'], new Set());
    expect(ok.some((p) => p.add.card.name === 'Shiny Kill')).toBe(true);
  });
});

describe('Finish with a deck budget', () => {
  const G = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}' };
  const cmdr = card('Thrift Cmdr', { typeLine: 'Legendary Creature — Elf', ...G, mv: 3, priceUsd: 1 });
  // The best-scoring cards are expensive: a greedy fill would spend the budget in the first few picks.
  const fancy = Array.from({ length: 20 }, (_, i) => card('Fancy ' + i, { ...G, typeLine: 'Creature — Elf', oracle: 'Trample', mv: (i % 4) + 1, priceUsd: 9, edhrecRank: 10 + i }));
  const plain = Array.from({ length: 80 }, (_, i) => card('Plain ' + i, { ...G, typeLine: 'Creature — Elf', oracle: 'Trample', mv: (i % 4) + 1, priceUsd: 0.25, edhrecRank: 5000 + i }));
  const shocks = Array.from({ length: 10 }, (_, i) => card('Pricey Land ' + i, { typeLine: 'Land', isLand: true, producedMana: ['G'], mv: 0, manaCost: '', identity: ['G'], priceUsd: 15 }));
  const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, manaCost: '', priceUsd: 0.1 });
  seedCards([cmdr, ...fancy, ...plain, ...shocks, forest]);
  const pool = new Map<string, Candidate>([...fancy, ...plain].map((c) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Fancy') ? 0.9 : 0.1 }, reasons: [] }]));

  it('fills to 100 and stays within budget, spreading the money', () => {
    const d = deck({ commanders: ['Thrift Cmdr'], budgetDeck: 60 });
    const inp = { deck: d, baseline, settings, pool, poolCards: [...fancy, ...plain], landCards: [...shocks, forest], identity: ['G'] as Card['identity'], combos: { included: [], almost: [] } };
    const plan = planFinish(inp);
    const after = { ...d, cards: applyAdds(d.cards, plan.adds) };
    const st = deckStats(after);
    expect(st.size).toBe(100);
    expect(st.price).toBeLessThanOrEqual(60);
    expect(plan.adds.filter((a) => a.kind === 'spell').length).toBe(plan.spellsWanted);
    expect(plan.adds.some((a) => a.name.startsWith('Fancy'))).toBe(true); // still buys some good cards
  });
});

describe('cheapest printing', () => {
  const orig = globalThis.fetch;
  afterEach(() => { globalThis.fetch = orig; });

  it('looks up each card\'s cheapest printing in batches and only ever lowers the price', async () => {
    const a = trimCard(raw('Cultivate', { usd: '1.50', eur: '1.20' }));
    const b = trimCard(raw('Rhystic Study', { usd: '30.00' }));
    const c = trimCard(raw('Odd Card', { usd: '0.30' }));
    seedCards([a, b, c]);
    const urls: string[] = [];
    globalThis.fetch = (async (u: string) => {
      urls.push(decodeURIComponent(u));
      return new Response(JSON.stringify({ object: 'list', has_more: false, data: [
        raw('Cultivate', { usd: '0.35' }, { image_uris: { normal: 'cheap-print.jpg' } }),
        raw('Rhystic Study', { usd: '35.00' }), // a "cheapest" that's dearer than what we have: keep ours
      ] }), { status: 200 });
    }) as typeof fetch;
    const n = await refreshLowPrices(['Cultivate', 'Rhystic Study', 'Odd Card', 'Forest']);
    expect(n).toBe(1);
    expect(urls.length).toBe(1);
    expect(urls[0]).toContain('prefer:usd-low');
    expect(urls[0]).toContain('!"Cultivate" or !"Rhystic Study" or !"Odd Card"');
    expect(urls[0]).not.toContain('Forest');
    expect(cached('Cultivate')!.priceUsd).toBe(0.35);
    expect(cached('Cultivate')!.images[0]).toContain('Cultivate'); // art stays
    expect(cached('Rhystic Study')!.priceUsd).toBe(30);
    expect(cached('Odd Card')!.lowPriceAt).toBeGreaterThan(0); // not returned: still counts as checked
    // Checked recently: no second lookup.
    await refreshLowPrices(['Cultivate', 'Rhystic Study', 'Odd Card']);
    expect(urls.length).toBe(1);
  });

  it('a failed lookup keeps the default-printing price and tries again later', async () => {
    seedCards([trimCard(raw('Farseek', { usd: '0.90' }))]);
    globalThis.fetch = (async () => new Response('busy', { status: 400 })) as typeof fetch;
    await refreshLowPrices(['Farseek']);
    expect(cached('Farseek')!.priceUsd).toBe(0.9);
    expect(cached('Farseek')!.lowPriceAt).toBeUndefined();
  });
});
