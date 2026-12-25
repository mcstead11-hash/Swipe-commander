import { describe as group, it, expect, afterEach } from 'vitest';
import { covers, describe, listsOf, parseRule, previewQuery, ruleHides, ruleLean, setRuleList, setRules, splitRules, type RuleLookups } from '../src/engine/rules';
import { ORIGINAL_DUALS, RULE_EXAMPLES } from '../src/config/rules';
import { excluded } from '../src/engine/score';
import { nextRound } from '../src/engine/direction';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import type { CardRule } from '../src/data/types';
import { baseline, card, deck, settings } from './fixtures';

const NAMES = ['Sol Ring', 'Mana Crypt', 'Blood Moon', 'Counterspell', 'Jace, the Mind Sculptor', 'Swords to Plowshares', 'Rhystic Study', 'Smothering Tithe', 'Mana Drain', 'Path to Exile', 'Sword of Fire and Ice'];
const f = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const look: RuleLookups = {
  names: async (ps) => new Map(ps.flatMap((p) => { const n = NAMES.find((x) => f(x) === f(p)); return n ? [[p, n] as [string, string]] : []; })),
  isType: async (w) => ['dragon', 'goblin', 'sliver', 'elf', 'human'].includes(w.toLowerCase()),
  fuzzy: async (p) => (f(p) === 'smotherng tithe' ? 'Smothering Tithe' : undefined),
};
const read = async (t: string) => { const r = await parseRule(t, look); return r.readings[0] ? `${r.mode}: ${describe(r.readings[0].rule)}` : `? ${r.unknown.join(' | ')}`; };
const rule = async (t: string): Promise<CardRule> => { const r = await parseRule(t, look); return { id: t, text: t, at: 0, ...r.readings[0].rule }; };
afterEach(() => setRules([]));

group('reading rules', () => {
  const cases: [string, string][] = [
    ["For example I don't ever want to see alpha/beta dual lands", 'hide: Original dual lands'],
    ['never show original dual lands', 'hide: Original dual lands'],
    ['No ABUR duals', 'hide: Original dual lands'],
    ['dual lands', 'hide: Original dual lands'],
    ['No cards over $20', 'hide: Cards over $20'],
    ['never show me anything that costs more than 20 dollars', 'hide: Cards over $20'],
    ['no more than $20', 'only: Cards $20 or less'],
    ['only show cards under $5', 'only: Cards under $5'],
    ['Only cards I own', 'only: Cards you own'],
    ["never show cards I don't own", "hide: Cards you don't own"],
    ['no more tutors', 'hide: Tutors'],
    ['no tutors except land tutors', 'hide: Tutors, except land tutors'],
    ['No extra turns or mass land destruction', 'hide: Extra turns and mass land destruction'],
    ['Fewer counterspells', 'less: Counterspells'],
    ["don't show me so many counterspells", 'less: Counterspells'],
    ['More Dragons', 'more: Dragons'],
    ['show more red dragons and goblins', 'more: Red Dragons and Goblins'],
    ['No blue and red instants', 'hide: Blue instants and red instants'],
    ['no creatures over 6 mana', 'hide: Creatures over 6 mana'],
    ['no 7 drops', 'hide: Cards that cost 7'],
    ['hide artifacts with mana value 5 or more', 'hide: Artifacts 5 mana or more'],
    ['No Universes Beyond', 'hide: Universes Beyond cards'],
    ['never show Sol Ring', 'hide: Sol Ring'],
    ['ban Sol Ring, Mana Crypt and tutors', 'hide: Sol Ring, Mana Crypt and tutors'],
    ['no Blood Moon', 'hide: Blood Moon'],
    ['hide mana drain', 'hide: Mana Drain'],
    ['never suggest jace the mind sculptor', 'hide: Jace, the Mind Sculptor'],
    ['never suggest Jace, the Mind Sculptor', 'hide: Jace, the Mind Sculptor'],
    ['no sword of fire and ice', 'hide: Sword of Fire and Ice'],
    ['no smotherng tithe', 'hide: Smothering Tithe'],
    ['i hate stax', 'hide: Stax'],
    ['no lands that enter tapped', 'hide: Lands that enter tapped'],
    ['no annihilator', 'hide: Cards with annihilator'],
    ['never show cards that say "each opponent"', 'hide: Cards that say "each opponent"'],
    ['never show is:dual', 'hide: is:dual'],
    ['no game changers in any deck', 'hide: Game Changers'],
    ['never show white mythics', 'hide: White mythic cards'],
    ["I'm sick of seeing Sol Ring", 'hide: Sol Ring'],
    ['keep it under $10 a card', 'only: Cards under $10'],
    ['max $10 per card', 'only: Cards $10 or less'],
    ['no cards more expensive than $20', 'hide: Cards over $20'],
    ['show cards from my collection more', 'more: Cards you own'],
    ['no cards released after 2020', 'hide: Cards first printed after 2020'],
    ['no goblin tribal', 'hide: Goblins'],
    ['no vehicles, equipment, or auras', 'hide: Vehicles, equipment and auras'],
    ["don't put Sol Ring in my decks", 'hide: Sol Ring'],
    ['no planeswalkers', 'hide: Planeswalkers'],
  ];
  it.each(cases)('%s', async (t, want) => { expect(await read(t)).toBe(want); });

  it('every example it suggests works', async () => { for (const x of RULE_EXAMPLES) expect((await parseRule(x, look)).readings.length, x).toBeGreaterThan(0); });

  it('says what it did not get instead of saving half a rule', async () => {
    expect(await read('never show tutors that sparkle')).toBe('? sparkle');
    expect((await parseRule('no counterspells in my blue decks', look)).readings).toHaveLength(0);
    expect((await parseRule('no counterspells in my blue decks', look)).hint).toMatch(/every deck/);
    expect((await parseRule('no infinite combos', look)).hint).toMatch(/Combos/);
    expect((await parseRule('no expensive cards', look)).hint).toMatch(/price/);
    expect((await parseRule('never show', look)).readings).toHaveLength(0);
  });

  it('asks when words mean two things', async () => {
    expect((await parseRule('no dual lands', look)).readings.map((r) => r.label)).toEqual(['Original dual lands', 'Every two-color land']);
    expect((await parseRule('never show Counterspell', look)).readings.map((r) => r.label)).toEqual(['Counterspell', 'Just the card Counterspell']);
  });

  it('"only" on a card type becomes Show More, so decks still get lands', async () => { expect((await parseRule('only show creatures', look)).mode).toBe('more'); });

  it('splits several rules', () => {
    expect(splitRules('No tutors. Show more dragons')).toEqual(['No tutors', 'Show more dragons']);
    expect(splitRules('no stax but more goblins\nno cards over $2.50')).toEqual(['no stax', 'more goblins', 'no cards over $2.50']);
  });
});

group('applying rules', () => {
  const sea = card('Underground Sea', { typeLine: 'Land — Island Swamp', isLand: true, identity: [] });
  const grave = card('Watery Grave', { typeLine: 'Land — Island Swamp', isLand: true, identity: [] });

  it('hides all ten originals from feeds, in any printing, and nothing else', async () => {
    setRules([await rule('never show alpha/beta dual lands')]);
    for (const n of ORIGINAL_DUALS) expect(ruleHides(card(n, { isLand: true, typeLine: 'Land', set: 'vma' })), n).toBe(true);
    expect(ORIGINAL_DUALS).toHaveLength(10);
    const d = deck();
    expect(excluded(sea, d, deckStats(d), [])).toBe('your rule');
    expect(excluded(grave, d, deckStats(d), [])).toBeNull();
    setRules([{ ...(await rule('never show alpha/beta dual lands')), off: true }]);
    expect(excluded(sea, d, deckStats(d), [])).toBeNull();
  });

  it('direction rounds follow rules too', async () => {
    const pool = ['A', 'B', 'C', 'D'].map((n) => card(n, { typeLine: 'Creature — Goblin', oracle: 'Whenever another creature you control dies, each opponent loses 1 life.' }));
    setRules([{ id: 'x', text: '', mode: 'hide', any: [{ conds: [{ k: 'name', v: ['A'] }] }], at: 0 }]);
    expect(nextRound(pool, new Map(), [], new Set(), deck()).map((c) => c.name)).not.toContain('A');
  });

  it('a searched group waits for its card list, then applies; exceptions spare cards', async () => {
    const r = await rule('no tutors except land tutors');
    const [main, ex] = listsOf([r]);
    setRules([r]);
    const demonic = card('Demonic Tutor'), crop = card('Crop Rotation');
    setRuleList(main, ['Demonic Tutor', 'Crop Rotation']);
    expect(ruleHides(demonic)).toBe(false); // the exception list isn't here yet
    setRuleList(ex, ['Crop Rotation']);
    expect(ruleHides(demonic)).toBe(true);
    expect(ruleHides(crop)).toBe(false);
  });

  it('prices, mana costs and basics', async () => {
    const over = await rule('no cards over $20'), only = await rule('only cards under $5');
    expect(covers(card('Pricey', { priceUsd: 25 }), over)).toBe(true);
    expect(covers(card('No Price', { priceUsd: null }), over)).toBe(false);
    expect(covers(card('No Price', { priceUsd: null }), only)).toBe(false);
    expect(covers(card('Pricey', { priceUsd: 25 }), only)).toBe(true);
    expect(covers(card('Forest', { priceUsd: 25, typeLine: 'Basic Land — Forest', isLand: true }), over)).toBe(false);
    const mv = await rule('nothing under 2 mana');
    expect(covers(card('Tower', { mv: 0, isLand: true, typeLine: 'Land' }), mv)).toBe(false);
    expect(covers(card('Zero', { mv: 0 }), mv)).toBe(true);
  });

  it('types match whole words; Changelings count', async () => {
    const elf = await rule('no elves');
    expect(covers(card('Llanowar Elves', { typeLine: 'Creature — Elf Druid' }), elf)).toBe(true);
    expect(covers(card('Shelf', { typeLine: 'Artifact — Shelfish' }), elf)).toBe(false);
    expect(covers(card('Shifter', { typeLine: 'Creature — Shapeshifter', keywords: ['Changeling'] }), elf)).toBe(true);
  });

  it('Show More and Show Less move cards without hiding them', async () => {
    const cards = ['A', 'B', 'C'].map((n) => card(n, { typeLine: n === 'B' ? 'Creature — Dragon' : n === 'C' ? 'Creature — Goblin' : 'Creature — Human' }));
    setRules([await rule('more dragons'), await rule('fewer goblins')]);
    expect(cards.map(ruleLean)).toEqual([0, 1, -1]);
    const d = deck();
    const out = rank(cards, new Map(), { deck: d, stats: deckStats(d), baseline, settings }, []).map((s) => s.card.name);
    expect(out).toEqual(['B', 'A', 'C']);
  });

  it('cards you own', async () => {
    setRules([await rule('only cards I own')], ['Sol Ring']);
    expect(ruleHides(card('Sol Ring'))).toBe(false);
    expect(ruleHides(card('Mana Crypt'))).toBe(true);
  });

  it('previews with one search, and knows when its count is only a guess', async () => {
    expect(previewQuery(await rule('no tutors except land tutors'))).toEqual({ q: '((otag:tutor -otag:tutor-land)) -(otag:tutor-land)', exact: true });
    expect(previewQuery(await rule('no creatures over $20')).exact).toBe(false);
  });
});
