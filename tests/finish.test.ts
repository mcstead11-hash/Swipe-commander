import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { planFinish, applyAdds, stapleRoles, stapleOptions } from '../src/engine/finish';
import { deckStats, landTarget } from '../src/engine/stats';
import { importUrl, isDeckLink } from '../src/engine/importExport';
import { withProxy } from '../src/data/http';
import type { Card } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const G = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}' };
const cmdr = card('Fin Cmdr', { typeLine: 'Legendary Creature — Elf', ...G, mv: 3 });
const spells: Card[] = [];
for (let i = 0; i < 40; i++) spells.push(card('Ramp ' + i, { ...G, typeLine: 'Sorcery', oracle: 'Search your library for a basic land card, put it onto the battlefield tapped.', mv: 2 }));
for (let i = 0; i < 40; i++) spells.push(card('Draw ' + i, { ...G, typeLine: 'Sorcery', oracle: 'Draw two cards.', mv: 3 }));
for (let i = 0; i < 40; i++) spells.push(card('Elf ' + i, { ...G, typeLine: 'Creature — Elf', oracle: 'Trample', mv: (i % 5) + 1 }));
const gc = card('Big GC', { ...G, typeLine: 'Sorcery', oracle: 'Draw seven cards.', gameChanger: true, edhrecRank: 1 });
const pricey = card('Pricey Draw', { ...G, typeLine: 'Sorcery', oracle: 'Draw three cards.', priceUsd: 80 });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, manaCost: '' });
const lands = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => card('Green Land ' + i, { typeLine: 'Land', isLand: true, producedMana: ['G'], mv: 0, manaCost: '', ...{ identity: ['G'] as Card['identity'] } }));
seedCards([cmdr, ...spells, gc, pricey, forest, ...lands]);

const input = (p: Parameters<typeof deck>[0] = {}) => ({
  deck: deck({ commanders: ['Fin Cmdr'], cards: spells.slice(80, 90).map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), ...p }),
  baseline, settings, pool: new Map(), poolCards: [...spells, gc, pricey], landCards: [...lands, forest], identity: ['G'] as Card['identity'],
  combos: { included: [], almost: [] },
});

describe('finish my deck', () => {
  it('fills to exactly 100 with lands near target', () => {
    const inp = input();
    const plan = planFinish(inp);
    const after = { ...inp.deck, cards: applyAdds(inp.deck.cards, plan.adds) };
    const st = deckStats(after);
    expect(st.size).toBe(100);
    expect(st.lands).toBe(38);
    expect(plan.adds.some((a) => a.kind === 'land')).toBe(true);
    expect(plan.adds.find((a) => a.kind === 'basic')?.name).toBe('Forest');
    expect(new Set(plan.adds.map((a) => a.name)).size).toBe(plan.adds.length);
  });
  it('fills role gaps (ramp and draw both get picks)', () => {
    const plan = planFinish(input());
    expect(plan.adds.filter((a) => a.name.startsWith('Ramp')).length).toBeGreaterThanOrEqual(5);
    expect(plan.adds.filter((a) => a.name.startsWith('Draw')).length).toBeGreaterThanOrEqual(5);
  });
  it('respects bracket and budget', () => {
    const plan = planFinish(input({ bracket: 2, budgetCard: 20 }));
    expect(plan.adds.some((a) => a.name === 'Big GC')).toBe(false);
    expect(plan.adds.some((a) => a.name === 'Pricey Draw')).toBe(false);
  });
  it('stacks basics and moves maybes into main', () => {
    const out = applyAdds([{ name: 'Forest', qty: 3, board: 'main', addedBy: 'lands' }, { name: 'Draw 1', qty: 1, board: 'maybe', addedBy: 'swipe' }], [{ name: 'Forest', qty: 10 }, { name: 'Draw 1', qty: 1 }]);
    expect(out.find((c) => c.name === 'Forest')!.qty).toBe(13);
    expect(out.filter((c) => c.name === 'Draw 1').map((c) => c.board)).toEqual(['main']);
  });
});

describe('deck links', () => {
  it('recognises links and builds proxy urls', () => {
    expect(isDeckLink('https://moxfield.com/decks/abc_123')).toBe(true);
    expect(isDeckLink('https://archidekt.com/decks/12345/my-deck')).toBe(true);
    expect(isDeckLink('https://example.com')).toBe(false);
    expect(withProxy('https://a.b/c?d=1', 'https://p.dev/?url=')).toBe('https://p.dev/?url=https%3A%2F%2Fa.b%2Fc%3Fd%3D1');
    expect(withProxy('https://a.b/', 'https://p.dev/fetch/{url}/x')).toBe('https://p.dev/fetch/https%3A%2F%2Fa.b%2F/x');
    expect(withProxy('https://a.b/', '')).toBe('https://a.b/');
  });
  it('falls back to the proxy when direct fails', async () => {
    const calls: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (u: string) => {
      calls.push(u);
      if (!u.startsWith('https://p.dev/')) throw new TypeError('CORS');
      return new Response(JSON.stringify({ name: 'Mox Deck', boards: { commanders: { cards: { a: { quantity: 1, card: { name: 'Fin Cmdr' } } } }, mainboard: { cards: { b: { quantity: 1, card: { name: 'Elf 1' } } } } } }));
    }) as typeof fetch;
    try {
      const res = await importUrl('https://moxfield.com/decks/xyz', 'https://p.dev/?url=');
      expect('error' in res).toBe(false);
      if (!('error' in res)) { expect(res.commanders).toEqual(['Fin Cmdr']); expect(res.cards[0].name).toBe('Elf 1'); }
      expect(calls.length).toBe(2);
      const noProxy = await importUrl('https://moxfield.com/decks/xyz');
      expect('error' in noProxy && noProxy.error).toMatch(/link proxy/);
    } finally { globalThis.fetch = orig; }
  });
});

describe('finish with a thin pool', () => {
  it('leaves slots open rather than padding with lands', () => {
    const inp = input();
    const plan = planFinish({ ...inp, poolCards: spells.slice(0, 5) });
    const st = deckStats({ ...inp.deck, cards: applyAdds(inp.deck.cards, plan.adds) });
    expect(st.lands).toBe(38);
    expect(st.size).toBeLessThan(100);
  });
});

describe('finish pick rounds', () => {
  it('offers a round per short role, 3 cards of that role each', () => {
    const inp = input();
    const roles = stapleRoles(inp).map((r) => r.role);
    expect(roles).toContain('ramp');
    expect(roles).toContain('draw');
    expect(roles).not.toContain('counter'); // not a blue control deck
    const opts = stapleOptions(inp, 'ramp');
    expect(opts).toHaveLength(3);
    expect(opts.every((s) => s.card.name.startsWith('Ramp'))).toBe(true);
    const next = stapleOptions(inp, 'ramp', [opts[0].card.name], opts.map((s) => s.card.name));
    expect(next.some((s) => opts.some((o) => o.card.name === s.card.name))).toBe(false);
  });
  it('respects bracket and budget in the rounds too', () => {
    const opts = stapleOptions(input({ bracket: 2, budgetCard: 20 }), 'draw', [], spells.filter((c) => c.name.startsWith('Draw')).map((c) => c.name));
    expect(opts.map((s) => s.card.name)).not.toContain('Big GC');
    expect(opts.map((s) => s.card.name)).not.toContain('Pricey Draw');
  });
  it('adds your picks first and never the cards you passed on', () => {
    const inp = input();
    const passed = ['Ramp 0', 'Ramp 1', 'Ramp 2'];
    const plan = planFinish({ ...inp, picked: [{ name: 'Draw 7', role: 'draw' }], passed });
    expect(plan.adds[0]).toMatchObject({ name: 'Draw 7', group: 'Card Draw', picked: true });
    expect(plan.adds.some((a) => passed.includes(a.name))).toBe(false);
    expect(deckStats({ ...inp.deck, cards: applyAdds(inp.deck.cards, plan.adds) }).size).toBe(100);
  });
  it('no rounds once the deck is full', () => {
    const full = input({ cards: [...spells.slice(0, 61).map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), { name: 'Forest', qty: 38, board: 'main', addedBy: 'lands' }] });
    expect(stapleRoles(full)).toEqual([]);
  });
});

describe('land target', () => {
  const sp = (n: number, avgMv: number) => ({ nonland: Array(n).fill(cmdr), avgMv });
  it('is 38 unless the curve is very low', () => {
    expect(landTarget()).toBe(38);
    expect(landTarget(sp(60, 3.1))).toBe(38);
    expect(landTarget(sp(60, 2.4))).toBe(38);
    expect(landTarget(sp(60, 2.2))).toBe(37);
    expect(landTarget(sp(60, 2.0))).toBe(36);
    expect(landTarget(sp(60, 1.2))).toBe(36); // never below 36
    expect(landTarget(sp(10, 1.2))).toBe(38); // too few spells to judge
  });
});

describe('pick rounds lead with staples', () => {
  it('a widely played ramp card beats a niche on-theme one', () => {
    const G2 = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}', typeLine: 'Sorcery' };
    const staple = card('Popular Ramp', { ...G2, oracle: 'Search your library for up to two basic land cards, put one onto the battlefield tapped.', edhrecRank: 15, mv: 3 });
    const niche = card('Niche Elf Ramp', { ...G2, typeLine: 'Creature — Elf', oracle: 'Elves you control have "{T}: Add {G}."', edhrecRank: 15000, mv: 2 });
    seedCards([staple, niche]);
    const inp = { ...input(), poolCards: [niche, staple, ...spells.filter((c) => c.name.startsWith('Ramp'))] };
    const opts = stapleOptions(inp, 'ramp').map((s) => s.card.name);
    expect(opts[0]).toBe('Popular Ramp');
  });
});

describe('pick rounds: quality bar (sample decks)', () => {
  const mk = (name: string, p: Partial<Card>) => card(name, { typeLine: 'Sorcery', mv: 2, ...p });
  const B = { identity: ['B'] as Card['identity'], manaCost: '{B}' };
  const G3 = { identity: ['G'] as Card['identity'], manaCost: '{G}' };
  const deckOf = (cmdrName: string, identity: Card['identity'], pool: Card[], fillers: Card[]) => ({
    deck: deck({ commanders: [cmdrName], cards: fillers.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) }),
    baseline, settings, pool: new Map(), poolCards: pool, landCards: [], identity, combos: { included: [], almost: [] },
  });
  it('green ramp: cheap proven staples, not niche or clunky ones', () => {
    const pool = [
      mk('Sol Ring X', { ...G3, identity: [], typeLine: 'Artifact', oracle: '{T}: Add {C}{C}.', mv: 1, edhrecRank: 1 }),
      mk('Cultivate X', { ...G3, oracle: 'Search your library for up to two basic land cards, put one onto the battlefield tapped.', mv: 3, edhrecRank: 12 }),
      mk('Rampant Growth X', { ...G3, oracle: 'Search your library for a basic land card, put it onto the battlefield tapped.', mv: 2, edhrecRank: 40 }),
      mk('Niche Shrine X', { ...G3, typeLine: 'Enchantment', oracle: 'Search your library for up to X basic land cards, put them onto the battlefield tapped.', mv: 3, edhrecRank: 9000 }),
      mk('Clunky Ramp X', { ...G3, oracle: 'Search your library for up to three basic land cards, put them onto the battlefield tapped.', mv: 7, edhrecRank: 300 }),
    ];
    seedCards(pool);
    const fillers = spells.filter((c) => c.name.startsWith('Elf')).slice(0, 20);
    const opts = stapleOptions(deckOf('Fin Cmdr', ['G'], [...pool, ...fillers], fillers), 'ramp').map((s) => s.card.name);
    expect(opts.sort()).toEqual(['Cultivate X', 'Rampant Growth X', 'Sol Ring X']);
  });
  it('black wipes: cheap popular wipes beat an 8-drop; a thin pool still fills the round', () => {
    const pool = [
      mk('Damnation X', { ...B, oracle: 'Destroy all creatures.', mv: 4, edhrecRank: 150 }),
      mk('Toxic Deluge X', { ...B, oracle: 'All creatures get -X/-X until end of turn.', mv: 3, edhrecRank: 90 }),
      mk('Big Walker X', { identity: [], manaCost: '{8}', typeLine: 'Legendary Planeswalker', oracle: 'Exile each permanent with mana value X or less that is one or more colors.', mv: 8, edhrecRank: 200 }),
      mk('Obscure Wipe X', { ...B, oracle: 'Destroy all creatures.', mv: 5, edhrecRank: 15000 }),
    ];
    const cmdrB = card('Black Cmdr', { ...B, typeLine: 'Legendary Creature' });
    seedCards([cmdrB, ...pool]);
    const opts = stapleOptions(deckOf('Black Cmdr', ['B'], pool, []), 'wipe').map((s) => s.card.name);
    expect(opts.slice(0, 2).sort()).toEqual(['Damnation X', 'Toxic Deluge X']);
    expect(opts).toHaveLength(3); // only two clear the bar, so the best of the rest fills the third slot
  });
});

describe('pick rounds: theme fit among proven staples', () => {
  it('prefers a staple that fits the theme, but never lets an unproven one in', () => {
    const U = { identity: ['G'] as Card['identity'], manaCost: '{1}{G}', mv: 2 };
    const draw = (name: string, rank: number, typeLine = 'Sorcery') => card(name, { ...U, typeLine, oracle: 'Draw two cards.', edhrecRank: rank });
    const pool = [draw('Generic Draw A', 20), draw('Generic Draw B', 30), draw('Generic Draw C', 50),
      draw('Library Enchantment', 150, 'Enchantment'), draw('Obscure Enchant Draw', 12000, 'Enchantment')];
    seedCards(pool);
    const signals = new Map([
      ['Library Enchantment', { name: 'Library Enchantment', signals: { 'edhrec.theme': 0.5 }, reasons: [] }],
      ['Obscure Enchant Draw', { name: 'Obscure Enchant Draw', signals: { 'edhrec.theme': 0.9 }, reasons: [] }],
    ]);
    const inp = { ...input(), pool: signals, poolCards: [...pool, ...spells.filter((c) => c.name.startsWith('Elf'))] };
    const opts = stapleOptions(inp, 'draw').map((s) => s.card.name);
    expect(opts[0]).toBe('Library Enchantment');
    expect(opts).not.toContain('Obscure Enchant Draw');
  });
});
