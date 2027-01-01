import { describe, it, expect, afterEach } from 'vitest';
import { seedCards, trimCard, isStale, refreshLowPrices, cached } from '../src/data/cards';
import { excluded, scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { upgradePairs } from '../src/engine/upgrade';
import { planFinish, applyAdds } from '../src/engine/finish';
import { planPackage } from '../src/engine/packages';
import { breaksConcept, conceptFilters } from '../src/engine/concept';
import { parseMoney, priceInfo, priceLabel, setCurrency, budgetWarning, overBudget, maxCardPrice, priceTone, priceTag, budgetPace } from '../src/engine/budget';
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
  seedCards([cmdr, cheap, mid, pricey, unpriced, wastes, card('Two Spell', { ...G, priceUsd: 2 })]);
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

  it('deck total counts commanders and quantities; basics are free; maybeboard not counted', () => {
    const dk = d({ cards: [
      { name: 'Wastes', qty: 30, board: 'main', addedBy: 'finish' },
      { name: 'Mid Spell', qty: 1, board: 'main', addedBy: 'swipe' },
      { name: 'Pricey Spell', qty: 1, board: 'maybe', addedBy: 'swipe' },
    ] });
    expect(deckStats(dk).price).toBeCloseTo(3 + 4, 5);
  });

  it('deck cap: on $100, no single card over 15% of what is left in the feed (your own per-card cap wins)', () => {
    const dk = d({ budgetDeck: 100 }); // $3 commander, $97 left
    const st = deckStats(dk);
    expect(excluded(card('Fourteen', { ...G, priceUsd: 14 }), dk, st, ['G'])).toBeNull();
    expect(excluded(card('Sixteen', { ...G, priceUsd: 16 }), dk, st, ['G'])).toBe('over deck budget');
    expect(maxCardPrice(dk, st)).toBeCloseTo(14.55, 5);
    const own = d({ budgetDeck: 100, budgetCard: 30 });
    expect(excluded(card('TwentyFive', { ...G, priceUsd: 25 }), own, deckStats(own), ['G'])).toBeNull();
  });

  it('the ceiling tightens as you spend, but the last few slots can still use what is left', () => {
    const dk = d({ budgetDeck: 50 });
    const at = (price: number, size: number, lands = 0, opts = {}) => maxCardPrice(dk, { price, size, lands, pickedLands: 38 }, opts);
    expect(at(0, 1)).toBeCloseTo(7.5, 5);
    // Matt's deck (2027-01-01): 33 cards in, $20 of $50 spent, and a $7.24 card came up.
    expect(at(20, 33)).toBeCloseTo(4.5, 5);
    const st = { price: 20, size: 33, lands: 0, pickedLands: 38 };
    expect(overBudget(card('Court', { priceUsd: 7.24 }), dk, st)).toBe('over deck budget');
    expect(overBudget(card('Four', { priceUsd: 4 }), dk, st)).toBeNull();
    expect(at(35, 45)).toBeLessThan(at(20, 33));
    // 52 cards in, no lands, about $25 left for 10 spells: still 15%, so a $4.68 card stays out.
    expect(at(25, 52)).toBeCloseTo(3.75, 5);
    // Two spells to go with $6 left: 15% would be $0.90; a fair split is $3.
    expect(at(44, 60)).toBeCloseTo(3, 5);
    // ...and still never over 15% of the whole budget.
    expect(at(20, 61)).toBeCloseTo(7.5, 5);
    expect(at(25, 62)).toBeCloseTo(7.5, 5);
    // Lands split what's left with the nonbasics still to come: $10 over about 17 of them.
    expect(at(40, 62, 0, { isLand: true })).toBeCloseTo(1.5, 5);
    // A swap counts the money the outgoing card frees.
    expect(at(20, 33, 0, { swap: true, credit: 10 })).toBeCloseTo(6, 5);
  });

  it('deck cap keeps about $0.75 back per open nonland slot (lands to the target are basics, free)', () => {
    // 38 lands in, $47 spent of $100: 58 open nonland slots, 57 after this card.
    const lands = { name: 'Wastes', qty: 38, board: 'main' as const, addedBy: 'finish' as const };
    const spent = [lands, ...['Pricey Spell', 'Mid Spell', 'Unpriced Spell'].map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }))];
    const dk = d({ budgetDeck: 100, budgetCard: 100, cards: spent });
    const st = deckStats(dk);
    expect(st.price).toBe(47);
    expect(maxCardPrice(dk, st)).toBeCloseTo(53 - 57 * Math.min(0.75, 0.8 * 53 / 58), 5); // about $11
    expect(excluded(card('Ten', { ...G, priceUsd: 10 }), dk, st, ['G'])).toBeNull();
    expect(excluded(card('Twelve', { ...G, priceUsd: 12 }), dk, st, ['G'])).toBe('over deck budget');
    // Plenty left: the full $0.75 per slot.
    const roomy = d({ budgetDeck: 300, budgetCard: 300, cards: [lands] });
    expect(maxCardPrice(roomy, deckStats(roomy))).toBeCloseTo(297 - 60 * 0.75, 5);
  });

  it('a $15 deck: $2.25 ceiling to start, money kept back scales down, cheap cards win', () => {
    const dk = d({ budgetDeck: 15 }); // $3 commander counts...
    expect(maxCardPrice(dk, deckStats(dk))).toBeCloseTo(1.8, 5); // ...so 15% of the $12 left
    const free = d({ budgetDeck: 15, budgetSkipCommander: true }); // ...unless you say it doesn't
    expect(deckStats(free).price).toBe(0);
    const st = deckStats(free);
    expect(maxCardPrice(free, st)).toBeCloseTo(2.25, 5); // 15% ceiling
    expect(excluded(card('Two', { ...G, priceUsd: 2 }), free, st, ['G'])).toBeNull();
    expect(excluded(card('Three', { ...G, priceUsd: 3 }), free, st, ['G'])).toBe('over deck budget');
    expect(priceTone(card('One', { priceUsd: 1 }), free, st)).toBe('pricey'); // over 4 even shares (~$0.25 each)
    expect(priceTone(card('Dime', { priceUsd: 0.1 }), free, st)).toBeNull();
    // After one $2 key card with 2 cards in, pacing pushes the next pricey one down hard.
    const after = d({ budgetDeck: 15, budgetSkipCommander: true, cards: [{ name: 'Two Spell', qty: 1, board: 'main', addedBy: 'swipe' }] });
    expect(budgetPace(card('One', { priceUsd: 1 }), after, deckStats(after))).toBeGreaterThan(0.2);
    expect(budgetPace(card('Dime', { priceUsd: 0.1 }), after, deckStats(after))).toBe(0);
    // Same card, different price: the cheap one ranks clearly higher.
    const ctx = { deck: free, stats: st, baseline, settings };
    const gap = scoreCard(card('Cheap twin', { ...G, priceUsd: 0.15 }), undefined, ctx).score - scoreCard(card('Pricey twin', { ...G, priceUsd: 2 }), undefined, ctx).score;
    expect(gap).toBeGreaterThan(1.5);
  });

  it('soft pacing pushes pricey cards down when spending runs ahead of filling', () => {
    const early = d({ budgetDeck: 100, cards: [{ name: 'Pricey Spell', qty: 1, board: 'main', addedBy: 'swipe' }] }); // $43 of $100 with 2 cards
    const st = deckStats(early);
    expect(budgetPace(card('Ten', { priceUsd: 10 }), early, st)).toBeGreaterThan(0.5);
    expect(budgetPace(card('Dime', { priceUsd: 0.1 }), early, st)).toBe(0);
    const onPace = d({ budgetDeck: 100, cards: [{ name: 'Wastes', qty: 50, board: 'main', addedBy: 'finish' }] }); // $3 spent, half built
    expect(budgetPace(card('Ten', { priceUsd: 10 }), onPace, deckStats(onPace))).toBe(0);
  });

  it('the price tag turns orange at the same bar the feed uses', () => {
    const dk = d({ budgetDeck: 100 });
    const st = deckStats(dk); // $97 over 61 open nonland slots: about $1.59 each
    expect(priceTone(card('Ten', { priceUsd: 10 }), dk, st)).toBe('pricey');
    expect(priceTone(card('Two', { priceUsd: 2 }), dk, st)).toBeNull();
    expect(priceTone(card('Ten', { priceUsd: 10 }), d(), st)).toBeNull(); // no deck cap
  });

  it('lands: once spells are full, what is left is split over the nonbasics still to come', () => {
    // 62 spells in, no lands yet, $45 left of $80: 38 lands to go, about 17 of them nonbasic, so about $2.65 each.
    const filler = { name: 'Cheap Spell', qty: 60, board: 'main' as const, addedBy: 'swipe' as const };
    const dk = d({ budgetDeck: 80, cards: [filler, { name: 'Two Spell', qty: 1, board: 'main', addedBy: 'swipe' }] }); // $35 spent
    const st = deckStats(dk);
    expect(st.size).toBe(62);
    const L = { typeLine: 'Land', isLand: true };
    const [cheapLand, dearLand] = [card('Cheap Land', { ...L, priceUsd: 0.5 }), card('Dear Land', { ...L, priceUsd: 11 })];
    expect(priceTone(dearLand, dk, st)).toBe('pricey');
    expect(priceTone(cheapLand, dk, st)).toBeNull();
    expect(priceTag(cheapLand, dk, st)).toEqual({ text: '$0.50', pricey: false });
    expect(priceTag(dearLand, d(), st)).toBeUndefined(); // no budget, no tag
    expect(excluded(dearLand, dk, st, ['G'])).toBe('over deck budget'); // over 15% of the $45 left
    expect(excluded(card('Six Land', { ...L, priceUsd: 6 }), dk, st, ['G'])).toBeNull();
    const ctx = { deck: dk, stats: st, baseline, settings };
    const gap = (c: typeof ctx) => scoreCard(cheapLand, undefined, c).score - scoreCard(dearLand, undefined, c).score;
    expect(gap(ctx) - gap({ ...ctx, deck: d({ cards: dk.cards }) })).toBeGreaterThan(0.9);
  });

  it('search warns only for your actual caps, not the feed ceiling', () => {
    const dk = d({ budgetDeck: 100 });
    expect(budgetWarning(card('Thirty', { priceUsd: 30 }), dk, deckStats(dk).price)).toBeNull();
    expect(budgetWarning(card('Ninety Nine', { priceUsd: 99 }), dk, deckStats(dk).price)).toMatch(/over your \$100 budget/);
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
    const roomy = { ...dk, budgetDeck: 500 }; // about $303 left plus the $35 cut: a $50 card is under 15% of that
    const ok = upgradePairs('powerUp', p2, [shiny], { deck: roomy, stats: deckStats(roomy), baseline, settings }, ['B'], new Set());
    expect(ok.some((p) => p.add.card.name === 'Shiny Kill')).toBe(true);
  });
});

describe('Finish with a deck budget', () => {
  const G = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}' };
  const cmdr = card('Thrift Cmdr', { typeLine: 'Legendary Creature — Elf', ...G, mv: 3, priceUsd: 1 });
  // The best-scoring cards are expensive: a greedy fill would spend the budget in the first few picks.
  const fancy = Array.from({ length: 20 }, (_, i) => card('Fancy ' + i, { ...G, typeLine: 'Creature — Elf', oracle: 'Trample', mv: (i % 4) + 1, priceUsd: 8, edhrecRank: 10 + i }));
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
    expect(urls[0]).toContain('game:paper prefer:usd-low'); // digital-only printings (MTGO, Arena) never set the price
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

  it('a digital-only default printing with no price gets its cheapest paper price, even on card objects picked up earlier', async () => {
    const mtgo = trimCard(raw('Goblin Chirurgeon', { tix: '0.04' }, { set: 'me1', set_name: 'Masters Edition' }));
    seedCards([mtgo]);
    expect(priceLabel(mtgo)).toBe('no price');
    globalThis.fetch = (async () => new Response(JSON.stringify({ object: 'list', has_more: false, data: [
      raw('Goblin Chirurgeon', { usd: '0.80', eur: '2.33' }, { set: 'fem', set_name: 'Fallen Empires' }),
    ] }), { status: 200 })) as typeof fetch;
    expect(await refreshLowPrices(['Goblin Chirurgeon'])).toBe(1);
    expect(priceLabel(mtgo)).toBe('$0.80'); // the old object (pool, open sheet) reads the new price
    expect(deckStats({ ...deck(), cards: [{ name: 'Goblin Chirurgeon', qty: 1, board: 'main' }] } as never).price).toBeCloseTo(0.8);
  });

  it('a later search or collection fetch of the card keeps the cheapest-printing price it found', async () => {
    seedCards([trimCard(raw('Night\'s Whisper', { usd: '1.40' }))]);
    globalThis.fetch = (async () => new Response(JSON.stringify({ object: 'list', has_more: false, data: [
      raw('Night\'s Whisper', { usd: '0.25' }),
    ] }), { status: 200 })) as typeof fetch;
    expect(await refreshLowPrices(['Night\'s Whisper'])).toBe(1);
    const at = cached('Night\'s Whisper')!.lowPriceAt;
    seedCards([trimCard(raw('Night\'s Whisper', { usd: '1.40' }))]); // the feed fetched it again: default printing
    expect(cached('Night\'s Whisper')!.priceUsd).toBe(0.25);
    expect(cached('Night\'s Whisper')!.lowPriceAt).toBe(at);
    // Still fresh: not looked up again.
    let asked = 0;
    globalThis.fetch = (async () => { asked++; return new Response('{}', { status: 200 }); }) as typeof fetch;
    await refreshLowPrices(['Night\'s Whisper']);
    expect(asked).toBe(0);
  });

  it('a card replaced by a fresher copy mid-lookup still gets its cheapest price', async () => {
    seedCards([trimCard(raw('Harmonize', { usd: '0.90' }))]);
    globalThis.fetch = (async () => {
      seedCards([trimCard(raw('Harmonize', { usd: '0.95' }))]); // a feed search lands while the lookup runs
      return new Response(JSON.stringify({ object: 'list', has_more: false, data: [raw('Harmonize', { usd: '0.20' })] }), { status: 200 });
    }) as typeof fetch;
    expect(await refreshLowPrices(['Harmonize'])).toBe(1);
    expect(cached('Harmonize')!.priceUsd).toBe(0.2);
  });

  it('a week later the cheapest printing is looked up again and followed up if it rose', async () => {
    seedCards([trimCard(raw('Read the Bones', { usd: '0.60' }))]);
    let price = '0.30';
    globalThis.fetch = (async () => new Response(JSON.stringify({ object: 'list', has_more: false, data: [
      raw('Read the Bones', { usd: price }),
    ] }), { status: 200 })) as typeof fetch;
    const t0 = Date.now();
    await refreshLowPrices(['Read the Bones'], 'usd', t0);
    expect(cached('Read the Bones')!.priceUsd).toBe(0.3);
    price = '0.45';
    await refreshLowPrices(['Read the Bones'], 'usd', t0 + (tuning.budget.priceMaxAgeDays + 1) * 86400e3);
    expect(cached('Read the Bones')!.priceUsd).toBe(0.45);
  });

  it('a failed lookup keeps the default-printing price and tries again later', async () => {
    seedCards([trimCard(raw('Farseek', { usd: '0.90' }))]);
    globalThis.fetch = (async () => new Response('busy', { status: 400 })) as typeof fetch;
    await refreshLowPrices(['Farseek']);
    expect(cached('Farseek')!.priceUsd).toBe(0.9);
    expect(cached('Farseek')!.lowPriceAt).toBeUndefined();
  });
});

describe('budget tracker', () => {
  it('reads pace from spend share vs deck-built share', async () => {
    const { budgetTrack, budgetPaceLine } = await import('../src/engine/budget');
    const d = { ...deck(), budgetDeck: 100 } as never;
    expect(budgetTrack({ ...deck() } as never, { price: 10, size: 10, lands: 0 })).toBeNull();
    expect(budgetTrack(d, { price: 40, size: 40, lands: 10 })!.pace).toBe('on');
    expect(budgetTrack(d, { price: 60, size: 30, lands: 5 })!.pace).toBe('ahead');
    expect(budgetTrack(d, { price: 10, size: 50, lands: 10 })!.pace).toBe('room');
    const over = budgetTrack(d, { price: 112, size: 90, lands: 36 })!;
    expect(over.pace).toBe('over');
    expect(over.left).toBeCloseTo(-12);
    expect(budgetPaceLine(over)).toMatch(/Over by \$12\.00/);
    const on = budgetTrack(d, { price: 40, size: 40, lands: 10 })!;
    expect(budgetPaceLine(on)).toBe('On pace: 40% of the budget for 40% of the deck.');
    expect(on.perSlot).toBeCloseTo(60 / on.openSlots);
  });
});
