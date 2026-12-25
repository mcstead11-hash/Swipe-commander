import { describe as group, it, expect, afterEach } from 'vitest';
import { covers, describe, listsOf, parseRule, previewQuery, ruleHides, ruleKey, ruleLean, setRuleList, setRules, splitRules, type RuleLookups } from '../src/engine/rules';
import { describeDecks, inDecks } from '../src/engine/ruleDecks';
import { planPackage } from '../src/engine/packages';
import { pending, FIT_VERSION, type ReturnsResult } from '../src/engine/returns';
import { seedCards } from '../src/data/cards';
import { exampleKey } from '../src/state/rules';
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
    expect(await read('no counterspells in my sparkle decks')).toBe('? sparkle');
    expect((await parseRule('no counterspells in my sparkle decks', look)).hint).toMatch(/color, bracket/);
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

group('rules for some decks', () => {
  const own = [{ id: 'k', name: 'Goblin Bombs', commanders: ['Krenko, Mob Boss'] }, { id: 's', name: 'Sword and Shield', commanders: ['Cmdr'] }];
  const dl: RuleLookups = { ...look, decks: () => own, commanders: async (p) => (f(p) === 'meren' ? ['Meren of Clan Nel Toth'] : []) };
  const say = async (t: string) => { const r = await parseRule(t, dl); const x = r.readings[0]?.rule; return x ? `${r.mode}: ${describe(x)} | ${describeDecks(x.decks)}` : `? ${r.unknown.join(' | ')}`; };
  const cases: [string, string][] = [
    ['no counterspells in my blue decks', 'hide: Counterspells | In blue decks'],
    ['Fewer counterspells in blue decks', 'less: Counterspells | In blue decks'],
    ['In my blue decks, never show counterspells', 'hide: Counterspells | In blue decks'],
    ['blue decks: no counterspells', 'hide: Counterspells | In blue decks'],
    ["my blue decks shouldn't have counterspells", 'hide: Counterspells | In blue decks'],
    ['keep counterspells out of my blue decks', 'hide: Counterspells | In blue decks'],
    ['no counterspells except in blue decks', 'hide: Counterspells | In every deck except blue decks'],
    ['no counterspells unless the deck is blue', 'hide: Counterspells | In every deck except blue decks'],
    ['only show counterspells in blue decks', 'hide: Counterspells | In every deck except blue decks'],
    ['counterspells only in blue decks', 'hide: Counterspells | In every deck except blue decks'],
    ['no tutors at bracket 2 or lower', 'hide: Tutors | In decks at bracket 2 or lower'],
    ["no tutors unless it's bracket 4 or higher", 'hide: Tutors | In every deck except decks at bracket 4 or higher'],
    ['no tutors unless the bracket is 4 or higher', 'hide: Tutors | In every deck except decks at bracket 4 or higher'],
    ['no tutors below bracket 3', 'hide: Tutors | In decks at bracket 2 or lower'],
    ['no tutors in bracket 3 decks', 'hide: Tutors | In decks at bracket 3'],
    ['no tutors in brackets 1-3', 'hide: Tutors | In decks at bracket 3 or lower'],
    ['more fast mana in cedh decks', 'more: Fast mana | In decks at bracket 5'],
    ['no tapped lands in decks with 3 or more colors', 'hide: Lands that enter tapped | In decks with 3 or more colors'],
    ['no tapped lands in two-color decks', 'hide: Lands that enter tapped | In two-color decks'],
    ['no counterspells in mono blue or azorius decks', 'hide: Counterspells | In mono-blue decks or white-blue decks'],
    ['no counterspells in decks without blue', 'hide: Counterspells | In non-blue decks'],
    ['no extra turns in decks with blue and red', 'hide: Extra turns | In decks that are blue and red'],
    ['never show Sol Ring except in my Krenko deck', 'hide: Sol Ring | In every deck except Krenko, Mob Boss decks'],
    ['no Sol Ring in my sword and shield deck', 'hide: Sol Ring | In your Sword and Shield deck'],
    ['no Sol Ring when Meren is my commander', 'hide: Sol Ring | In Meren of Clan Nel Toth decks'],
    ['more goblins in goblin decks', 'more: Goblins | In Goblin decks'],
    ['no board wipes in my token decks', 'hide: Board wipes | In Tokens decks'],
    ['only cards I own in budget decks', 'only: Cards you own | In budget decks'],
    ['only cards under $5 in my pauper decks', 'only: Cards under $5 | In Pauper decks'],
    ['no counterspells in my blue bracket 2 decks', 'hide: Counterspells | In blue decks at bracket 2'],
    ['no creatures with flying in my red decks', 'hide: Creatures with flying | In red decks'],
    ['no cards over $20 in any deck', 'hide: Cards over $20 | '],
  ];
  it.each(cases)('%s', async (t, want) => { expect(await say(t)).toBe(want); });

  const blue = deck({ id: 'b', commanders: ['Blue Cmdr'] }), red = deck({ id: 'r', commanders: ['Red Cmdr'] }), gone = deck({ commanders: ['Not Loaded'] });
  seedCards([card('Blue Cmdr', { identity: ['U', 'W'] }), card('Red Cmdr', { identity: ['R'], oracle: 'Other Goblins you control get +1/+1.' })]);
  const get = async (t: string): Promise<CardRule> => ({ id: t, text: t, at: 0, ...(await parseRule(t, dl)).readings[0].rule });

  it('applies in those decks and nowhere else', async () => {
    const ring = card('Sol Ring');
    setRules([await get('no Sol Ring in blue decks')]);
    expect([blue, red, gone, undefined].map((d) => ruleHides(ring, d))).toEqual([true, false, false, false]);
    expect(excluded(ring, blue, deckStats(blue), ['U', 'W'])).toBe('your rule');
    expect(excluded(ring, red, deckStats(red), ['R'])).toBeNull();
    setRules([await get('no Sol Ring except in blue decks')]);
    expect([blue, red, gone, undefined].map((d) => ruleHides(ring, d))).toEqual([false, true, false, false]);
    setRules([await get('more Sol Ring in blue decks')]);
    expect([blue, red].map((d) => ruleLean(ring, d))).toEqual([1, 0]);
  });

  it('knows each kind of deck', async () => {
    const at = async (t: string, d: ReturnType<typeof deck>) => inDecks(d, (await get(`no Sol Ring in ${t}`)).decks);
    expect(await at('mono blue decks', blue)).toBe(false);
    expect(await at('azorius decks', blue)).toBe(true);
    expect(await at('two color decks', blue)).toBe(true);
    expect(await at('bracket 3 decks', blue)).toBe(true);
    expect(await at('decks below bracket 3', blue)).toBe(false);
    expect(await at('goblin decks', red)).toBe(true);
    expect(await at('goblin decks', blue)).toBe(false);
    expect(await at('token decks', { ...blue, vision: { picks: [], features: ['theme:tokens'] } })).toBe(true);
    expect(await at('token decks', { ...blue, vision: { picks: [], features: ['theme:tokens'], offThemes: ['theme:tokens'] } })).toBe(false);
    expect(await at('budget decks', { ...blue, budgetDeck: 50 })).toBe(true);
  });

  it('packages and Cheaper Now follow rules', async () => {
    seedCards([card('Sol Ring'), card('Mind Stone')]);
    setRules([await get('no Sol Ring in blue decks')]);
    const pkg = { id: 'p', name: 'Rocks', updatedAt: 0, cards: ['Sol Ring', 'Mind Stone'] };
    expect(planPackage(pkg, blue, ['U', 'W'])).toMatchObject({ ruledOut: ['Sol Ring'], add: [{ name: 'Mind Stone' }] });
    expect(planPackage(pkg, red, ['R']).add).toHaveLength(2);
    const full = Array.from({ length: 60 }, (_, i) => ({ name: `C${i}`, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));
    const maybe = (n: string) => ({ name: n, qty: 1, board: 'maybe' as const, addedBy: 'swipe' as const });
    const r: ReturnsResult = { at: 0, cur: 'usd', v: FIT_VERSION, fresh: [], drops: ['Sol Ring', 'Mind Stone'].map((name) => ({ name, board: 'maybe' as const, was: 5, now: 1, day: '' })) };
    const cards = [...full, maybe('Sol Ring'), maybe('Mind Stone')];
    expect(pending({ ...blue, cards }, r, new Set(), null, 'usd').drops.map((d) => d.name)).toEqual(['Mind Stone']);
    expect(pending({ ...red, cards }, r, new Set(), null, 'usd').drops).toHaveLength(2);
  });

  it('a suggestion matches its rule however you typed it, and only that rule', async () => {
    expect(await exampleKey('Never show original dual lands')).toBe(ruleKey(await get('I never want to see alpha/beta dual lands')));
    expect(await exampleKey('No cards over $20')).toBe(ruleKey(await get('never show anything that costs more than 20 dollars')));
    expect(await exampleKey('Fewer counterspells in blue decks')).not.toBe(ruleKey(await get('fewer counterspells')));
    for (const x of RULE_EXAMPLES) expect(await exampleKey(x), x).toBe(ruleKey(await get(x)));
  });

  it('keeps "only in" with its rule when splitting', () => { expect(splitRules('no tutors but only in blue decks. In my red decks, no stax')).toEqual(['no tutors but only in blue decks', 'In my red decks, no stax']); });
});
