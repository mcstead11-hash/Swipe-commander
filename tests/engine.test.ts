import { describe, it, expect } from 'vitest';
import { parseText, exportText } from '../src/engine/importExport';
import { seedCards } from '../src/data/cards';
import { deckStats, bracketStatus, bracketFlags, deckNotes } from '../src/engine/stats';
import { heuristicRoles, setOtagRoles, rolesOf, featuresOf } from '../src/engine/roles';
import { rank, scoreCard, learn, excluded } from '../src/engine/score';
import { upgradePairs } from '../src/engine/upgrade';
import { edhrecSlug } from '../src/sources/edhrec';
import { card, deck, settings, baseline } from './fixtures';

const cmdr = card('Cmdr', { typeLine: 'Legendary Creature — Elf', identity: ['G'], mv: 4 });
const sol = card('Sol Ring', { oracle: '{T}: Add {C}{C}.', mv: 1, producedMana: ['C'], gameChanger: true, priceUsd: 2 });
const rampant = card('Rampant Growth', { oracle: 'Search your library for a basic land card, put that card onto the battlefield tapped', identity: ['G'], typeLine: 'Sorcery', manaCost: '{1}{G}' });
const harmonize = card('Harmonize', { oracle: 'Draw three cards.', identity: ['G'], typeLine: 'Sorcery', mv: 4, manaCost: '{2}{G}{G}' });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, priceUsd: 0 });
const mdfc = card('Turntimber Symbiosis // Turntimber, Serpentine Wood', { isMdfcLand: true, identity: ['G'], mv: 7, producedMana: ['G'], typeLine: 'Sorcery // Land' });
const armageddon = card('Armageddon', { oracle: 'Destroy all lands.', identity: ['W'], typeLine: 'Sorcery' });
const pricey = card('Gaea\'s Cradle', { priceUsd: 900, isLand: true, typeLine: 'Legendary Land' });
seedCards([cmdr, sol, rampant, harmonize, forest, mdfc, armageddon, pricey]);

describe('import/export', () => {
  it('parses Moxfield-style text with sections and set codes', () => {
    const d = parseText('1 Sol Ring (C21) 263 *F*\n2x Forest\n\nCOMMANDER:\n1 Cmdr\n\nMAYBEBOARD:\n1 Harmonize');
    expect(d.commanders).toEqual(['Cmdr']);
    expect(d.cards).toEqual([{ name: 'Sol Ring', qty: 1 }, { name: 'Forest', qty: 2 }]);
    expect(d.maybe).toEqual([{ name: 'Harmonize', qty: 1 }]);
  });
  it('parses Archidekt commander tags', () => {
    const d = parseText('1x Cmdr (abc) 1 [Commander{top}]\n1x Sol Ring [Ramp]');
    expect(d.commanders).toEqual(['Cmdr']);
    expect(d.cards[0].name).toBe('Sol Ring');
  });
  it('round-trips plain export', () => {
    const txt = exportText(['Cmdr'], [{ name: 'Sol Ring', qty: 1, board: 'main' }, { name: 'Forest', qty: 2 }, { name: 'Harmonize', qty: 1 }], 'plain');
    const back = parseText(txt);
    expect(back.commanders).toEqual(['Cmdr']);
    expect(back.cards).toEqual([{ name: 'Sol Ring', qty: 1 }, { name: 'Forest', qty: 2 }, { name: 'Harmonize', qty: 1 }]);
  });
});

describe('roles', () => {
  it('uses text patterns as fallback', () => {
    expect(heuristicRoles(rampant)).toContain('ramp');
    expect(heuristicRoles(harmonize)).toContain('draw');
  });
  it('prefers otags when known', () => {
    setOtagRoles('Sol Ring', ['ramp']);
    expect(rolesOf(sol)).toEqual(['ramp']);
  });
});

describe('stats', () => {
  it('counts MDFCs as a full land', () => {
    const s = deckStats(deck({ cards: [{ name: 'Forest', qty: 10, board: 'main', addedBy: 'lands' }, { name: mdfc.name, qty: 2, board: 'main', addedBy: 'swipe' }] }));
    expect(s.realLands).toBe(10);
    expect(s.mdfcs).toBe(2);
    expect(s.lands).toBe(12);
  });
  it('notes light categories once the deck has enough cards to judge', () => {
    const light = (forests: number) => {
      const s = deckStats(deck({ cards: [{ name: 'Harmonize', qty: 1, board: 'main', addedBy: 'swipe' }, { name: 'Forest', qty: forests, board: 'main', addedBy: 'lands' }] }));
      return deckNotes(s, baseline).some((n) => n.startsWith('Light on ramp'));
    };
    expect(light(5)).toBe(false);
    expect(light(tuning.analytics.flagsFrom)).toBe(true);
  });
});

describe('bracket guard', () => {
  it('flags a Game Changer in bracket 2 while within, and drops flags once broken', () => {
    const d = deck({ bracket: 2 });
    const s = deckStats(d);
    const st = bracketStatus(d, s, []);
    expect(st.within).toBe(true);
    expect(bracketFlags(sol, d, s, st, [])).toContain('Game Changer');
    const d2 = deck({ bracket: 2, cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' }] });
    const s2 = deckStats(d2);
    const st2 = bracketStatus(d2, s2, []);
    expect(st2.within).toBe(false);
    expect(bracketFlags(armageddon, d2, s2, st2, [])).toEqual([]);
  });
  it('flags mass land denial by text', () => {
    const d = deck({ bracket: 3 });
    const s = deckStats(d);
    expect(bracketFlags(armageddon, d, s, bracketStatus(d, s, []), [])).toContain('Mass land denial');
  });
  it('flags two-card combos', () => {
    const d = deck({ bracket: 3 });
    const s = deckStats(d);
    expect(bracketFlags(harmonize, d, s, bracketStatus(d, s, []), [{ cards: ['Harmonize', 'Cmdr'], produces: ['Infinite mana'] }])).toContain('Two-card combo');
  });
});

describe('scoring', () => {
  const d = deck();
  const s = deckStats(d);
  const ctx = { deck: d, stats: s, baseline, settings };
  it('excludes off-color and over-budget cards but never bracket-breakers', () => {
    expect(excluded(armageddon, d, s, ['G'])).toBe('colors');
    expect(excluded(sol, deck({ budgetCard: 1 }), s, ['G'])).toBe('over card budget');
    expect(excluded(sol, deck({ bracket: 1 }), s, ['G'])).toBeNull();
  });
  it('boosts role gaps and explains why', () => {
    const r = scoreCard(rampant, undefined, ctx);
    expect(r.signals.roleGap).toBe(1);
    expect(r.reasons[0]).toMatch(/Fills ramp/);
  });
  it('learns from swipes', () => {
    const { deck: aff } = learn({}, {}, ['role:draw'], 1);
    const before = scoreCard(harmonize, undefined, ctx).score;
    const after = scoreCard(harmonize, undefined, { ...ctx, deck: { ...d, affinity: { 'role:draw': aff['role:draw'] * 10 } } }).score;
    expect(after).toBeGreaterThan(before);
  });
  it('ranks source signals', () => {
    const pool = new Map([['Harmonize', { name: 'Harmonize', signals: { 'edhrec.inclusion': 0.9 }, reasons: ['popular'] }]]);
    const ranked = rank([rampant, harmonize], pool, ctx, ['G']);
    expect(ranked[0].card.name).toBe('Harmonize');
  });
});

describe('upgrade', () => {
  it('pairs a pricey card with a cheaper one in the same role for budget goal', () => {
    const exp = card('Expensive Draw', { oracle: 'Draw two cards.', identity: ['G'], priceUsd: 40, mv: 4 });
    seedCards([exp]);
    const d = deck({ cards: [{ name: 'Expensive Draw', qty: 1, board: 'main', addedBy: 'import' }] });
    const s = deckStats(d);
    const pairs = upgradePairs('budget', new Map(), [harmonize], { deck: d, stats: s, baseline, settings }, ['G'], new Set());
    expect(pairs[0].cut.card.name).toBe('Expensive Draw');
    expect(pairs[0].add.card.name).toBe('Harmonize');
  });
});

describe('edhrec slug', () => {
  it('handles partners and punctuation', () => {
    expect(edhrecSlug(["Atraxa, Praetors' Voice"])).toBe('atraxa-praetors-voice');
    expect(edhrecSlug(['Tymna the Weaver', 'Kraum, Ludevic\'s Opus'])).toBe('kraum-ludevics-opus-tymna-the-weaver');
  });
});

import { planPackage } from '../src/engine/packages';
describe('packages', () => {
  it('adds only on-color, not-in-deck, under-cap cards', () => {
    const simic = card('Simic Signet', { identity: ['G', 'U'] });
    const arcane = card('Arcane Signet', { priceUsd: 0.5 });
    const fancy = card('Fancy Rock', { priceUsd: 30 });
    seedCards([simic, arcane, fancy]);
    const d = deck({ budgetCard: 10, cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' }] });
    const plan = planPackage({ id: 'p', name: 'Rocks', updatedAt: 0, cards: ['Sol Ring', 'Arcane Signet', 'Simic Signet', 'Fancy Rock', 'Nope Card'] }, d, ['G']);
    expect(plan.add.map((c) => c.name)).toEqual(['Arcane Signet']);
    expect(plan.inDeck).toEqual(['Sol Ring']);
    expect(plan.offColor).toEqual(['Simic Signet']);
    expect(plan.overBudget).toEqual(['Fancy Rock']);
    expect(plan.unknown).toEqual(['Nope Card']);
  });
});

import { staplePhase, isGenericStaple } from '../src/engine/phase';
import { tuning } from '../src/config/tuning';
describe('feed phasing', () => {
  const elf = card('Elf Lord', { oracle: 'Other Elves get +1/+1.', identity: ['G'], typeLine: 'Creature — Elf' });
  const archdruid = card('Elvish Archdruid', { oracle: '{T}: Add {G} for each Elf you control.', identity: ['G'], typeLine: 'Creature — Elf', producedMana: ['G'] });
  seedCards([elf, archdruid]);
  setOtagRoles('Elvish Archdruid', ['ramp']);
  const pool = new Map([
    ['Elvish Archdruid', { name: 'Elvish Archdruid', signals: { 'edhrec.synergy': 0.4 }, reasons: [] }],
    ['Rampant Growth', { name: 'Rampant Growth', signals: { 'edhrec.synergy': 0.0, 'edhrec.inclusion': 0.6 }, reasons: [] }],
    ['Elf Lord', { name: 'Elf Lord', signals: { 'edhrec.synergy': 0.3, 'edhrec.inclusion': 0.3 }, reasons: [] }],
  ]);
  it('treats low-synergy ramp as a vegetable but synergistic ramp as core', () => {
    expect(isGenericStaple(rampant, pool.get('Rampant Growth'))).toBe(true);
    expect(isGenericStaple(archdruid, pool.get('Elvish Archdruid'))).toBe(false);
    expect(isGenericStaple(elf, pool.get('Elf Lord'))).toBe(false);
  });
  it('holds generic staples back early and lets them in later', () => {
    const d = deck();
    const s = deckStats(d);
    const early = rank([rampant, elf, archdruid], pool, { deck: d, stats: s, baseline, settings, phase: staplePhase(d, pool) }, ['G']);
    expect(early[early.length - 1].card.name).toBe('Rampant Growth');
    const late = rank([rampant, elf], pool, { deck: d, stats: s, baseline, settings, phase: 1 }, ['G']);
    expect(late[0].card.name).toBe('Rampant Growth');
  });
  it('phase grows with core picks', () => {
    const many = Array.from({ length: tuning.phasing.coreUntil + tuning.phasing.rampUp }, (_, i) => `Core ${i}`);
    seedCards(many.map((n) => card(n, { identity: ['G'], typeLine: 'Creature — Elf' })));
    const d = deck({ cards: many.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) });
    expect(staplePhase(d, new Map())).toBe(1);
    expect(staplePhase(deck(), new Map())).toBe(0);
  });
});

import { deckFeatureCounts } from '../src/engine/score';
import { cached } from '../src/data/cards';
describe('spice', () => {
  const popular = card('Popular Elf', { identity: ['G'], typeLine: 'Creature — Elf', edhrecRank: 50 });
  const obscure = card('Obscure Elf', { identity: ['G'], typeLine: 'Creature — Elf', edhrecRank: 15000, oracle: 'Elf thing.' });
  const offTheme = card('Obscure Beast', { identity: ['G'], typeLine: 'Creature — Beast', edhrecRank: 15000 });
  const picks = ['Elf A', 'Elf B', 'Elf C'].map((n) => card(n, { identity: ['G'], typeLine: 'Creature — Elf' }));
  seedCards([popular, obscure, offTheme, ...picks]);
  const pool = new Map([['Popular Elf', { name: 'Popular Elf', signals: { 'edhrec.inclusion': 0.8, 'scryfall.popularity': 0.8 }, reasons: ['In 80% of EDHREC decks'] }]]);
  const mk = (spice: number) => {
    const d = deck({ spice, cards: picks.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) });
    return { deck: d, stats: deckStats(d), baseline, settings, deckFeatures: deckFeatureCounts(d, cached) };
  };
  it('spice 1 favors the popular card', () => {
    expect(rank([popular, obscure], pool, mk(1), ['G'])[0].card.name).toBe('Popular Elf');
  });
  it('spice 5 favors the deep cut that shares your mechanics over an off-theme one', () => {
    const r = rank([popular, obscure, offTheme], pool, mk(5), ['G']);
    expect(r[0].card.name).toBe('Obscure Elf');
    expect(r[0].reasons[0]).toMatch(/Same themes as your picks: Elf/);
  });
});

import { nextRound, visionFeatures, rejectedFeatures } from '../src/engine/direction';
describe('deck direction', () => {
  const mkc = (name: string, sub: string, oracle: string) => card(name, { identity: ['G'], typeLine: `Creature — ${sub}`, oracle });
  const elves = ['Elf 1', 'Elf 2', 'Elf 3', 'Elf 4'].map((n) => mkc(n, 'Elf', 'Create a 1/1 Elf token.'));
  const counters = ['Hydra 1', 'Hydra 2', 'Hydra 3'].map((n) => mkc(n, 'Hydra', 'Put a +1/+1 counter on target creature.'));
  const lands = ['Wurm 1', 'Wurm 2'].map((n) => mkc(n, 'Wurm', 'Landfall — whenever a land enters, draw.'));
  const all = [...elves, ...counters, ...lands];
  seedCards(all);
  const cands = new Map(all.map((c) => [c.name, { name: c.name, signals: { 'edhrec.synergy': 0.3 }, reasons: [] }]));
  it('round 1 offers three different directions', () => {
    const r = nextRound(all, cands, [], new Set(), deck(), new Set(), () => 0);
    expect(r).toHaveLength(3);
    const subs = new Set(r.map((c) => c.typeLine));
    expect(subs.size).toBe(3);
  });
  it('later rounds build on picks with one contrast card', () => {
    // round 3 (the first rounds are all fresh directions; tuning.direction.openRounds)
    const r = nextRound(all, cands, [elves[0]], new Set([elves[0].name, 'x1', 'x2', 'x3', 'x4', 'x5']), deck(), new Set(), () => 0);
    expect(r.filter((c) => c.typeLine.includes('Elf')).length).toBe(2);
    expect(r.filter((c) => !c.typeLine.includes('Elf')).length).toBe(1);
  });
  it('the first two rounds show three different directions, even after a pick', () => {
    const r = nextRound(all, cands, [elves[0]], new Set([elves[0].name, counters[0].name, lands[0].name]), deck(), new Set(), () => 0);
    expect(r.filter((c) => c.typeLine.includes('Elf')).length).toBeLessThanOrEqual(1);
  });
  it('a skipped round steers the next round away from those mechanics', () => {
    const shownR1 = [elves[0], counters[0], lands[0]];
    const rej = rejectedFeatures([{ shown: [elves[0], counters[0]], picks: [] }]);
    expect(rej.get('sub:elf')).toBe(1);
    const r = nextRound(all, cands, [], new Set(shownR1.map((c) => c.name)), deck(), new Set(), () => 0, [], rej);
    expect(r[0].typeLine).toContain('Wurm');
    expect(r.filter((c) => c.typeLine.includes('Elf')).length).toBeLessThanOrEqual(1);
  });
  it('passed-over cards count lightly, and anything you picked is forgiven', () => {
    const rej = rejectedFeatures([{ shown: [elves[0], counters[0], lands[0]], picks: [elves[0]] }, { shown: [elves[1], counters[1]], picks: [] }]);
    expect(rej.has('sub:elf')).toBe(false);
    expect(rej.get('sub:hydra')).toBeCloseTo(1.3);
    expect(rej.get('sub:wurm')).toBeCloseTo(0.3);
  });
  it('infers vision features and boosts matching cards', () => {
    const f = visionFeatures([elves[0], elves[1]], []).features;
    expect(f).toContain('sub:elf');
    const d = deck({ vision: { picks: ['Elf 1'], features: f } });
    const s = deckStats(d);
    const ranked = rank([counters[0], elves[2]], cands, { deck: d, stats: s, baseline, settings }, ['G']);
    expect(ranked[0].card.name).toBe('Elf 3');
    expect(ranked[0].reasons[0]).toMatch(/Fits your vision/);
  });
});

describe('perfect fit', () => {
  const mkc = (name: string, sub: string, oracle: string) => card(name, { identity: ['G'], typeLine: `Creature — ${sub}`, oracle });
  const sprout = mkc('Sprout', 'Plant', 'Landfall — whenever a land enters, create a 0/1 Plant token.');
  const hydra = mkc('Hydra X', 'Hydra', 'Put a +1/+1 counter on target creature.');
  const plant2 = mkc('Plant Two', 'Plant', 'Defender.');
  const hydra2 = mkc('Hydra Two', 'Hydra', 'Put a +1/+1 counter on it.');
  seedCards([sprout, hydra, plant2, hydra2]);
  it('stars the themes of perfect picks and ranks them first', () => {
    const v = visionFeatures([sprout, hydra], [], new Set(['Sprout']));
    expect(v.starred).toContain('sub:plant');
    expect(v.starred).not.toContain('sub:hydra');
    expect(v.features[0]).not.toBe('sub:hydra');
  });
  it('a starred theme outweighs a normal one in scoring', () => {
    const d = deck({ vision: { picks: ['Sprout', 'Hydra X'], features: ['sub:plant', 'sub:hydra'], perfect: ['Sprout'], starred: ['sub:plant'] } });
    const s = deckStats(d);
    const r = rank([hydra2, plant2], new Map(), { deck: d, stats: s, baseline, settings }, ['G']);
    expect(r[0].card.name).toBe('Plant Two');
    expect(r[0].reasons[0]).toMatch(/Perfect fit/);
  });
});

import { pickNext, featureSimilarity } from '../src/engine/score';
describe('variety', () => {
  const a = card('Elf Token Maker', { identity: ['G'], typeLine: 'Creature — Elf', mv: 3, oracle: 'Create a 1/1 Elf token.' });
  const b = card('Elf Token Maker 2', { identity: ['G'], typeLine: 'Creature — Elf', mv: 3, oracle: 'Create a 1/1 Elf token.' });
  const c = card('Big Spell', { identity: ['G'], typeLine: 'Sorcery', mv: 6, oracle: 'Trample.' });
  seedCards([a, b, c]);
  it('pushes down a near-copy of a card you just saw', () => {
    const d = deck();
    const s = deckStats(d);
    const pool = new Map([['Elf Token Maker 2', { name: 'Elf Token Maker 2', signals: { 'edhrec.inclusion': 0.8 }, reasons: [] }], ['Big Spell', { name: 'Big Spell', signals: { 'edhrec.inclusion': 0.3 }, reasons: [] }]]);
    const without = rank([b, c], pool, { deck: d, stats: s, baseline, settings }, ['G']);
    expect(without[0].card.name).toBe('Elf Token Maker 2');
    const recent = [featuresOf(a)];
    const withRecent = rank([b, c], pool, { deck: d, stats: s, baseline, settings, recent }, ['G']);
    expect(withRecent[0].card.name).toBe('Big Spell');
    expect(featureSimilarity(featuresOf(a), featuresOf(b))).toBe(1);
  });
  it('samples among the top few instead of always the first', () => {
    const ranked = [5, 4.9, 4.8, 1].map((score, i) => ({ card: card('c' + i), score, signals: {}, reasons: [], roles: [] }));
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(pickNext(ranked, Math.random, 0)!.card.name);
    expect(seen.has('c0') && seen.has('c1') && seen.has('c2')).toBe(true);
    expect(pickNext(ranked, Math.random, 0, 25, 6, 0)!.card.name).toBe('c0');
  });
  it('old taste decays', () => {
    const r = learn({ 'sub:elf': 2 }, {}, ['sub:goblin'], 1);
    expect(r.deck['sub:elf']).toBeLessThan(2);
  });
});

import { goalFeatures } from '../src/engine/goal';
import { comboPieces, relevantCombos, comboBadge } from '../src/engine/combos';
describe('deck goal', () => {
  it('parses phrases and creature types', () => {
    const elfCard = card('Some Elf', { typeLine: 'Creature — Elf Druid' });
    const f = goalFeatures("Go wide with elves and steal opponents' stuff", [elfCard]);
    expect(f).toEqual(expect.arrayContaining(['theme:tokens', 'theme:theft', 'sub:elf']));
    expect(goalFeatures('')).toEqual([]);
  });
  it('boosts cards matching the goal', () => {
    const thief = card('Thief', { identity: ['G'], typeLine: 'Sorcery', oracle: 'Gain control of target creature.' });
    const other = card('Other', { identity: ['G'], typeLine: 'Sorcery', oracle: 'Trample.' });
    seedCards([thief, other]);
    const d = deck({ vision: { picks: [], features: [], goal: 'steal stuff', goalFeatures: ['theme:theft'] } });
    const r = rank([other, thief], new Map(), { deck: d, stats: deckStats(d), baseline, settings }, ['G']);
    expect(r[0].card.name).toBe('Thief');
  });
});

describe('combo setting', () => {
  const inf = { cards: ['Cmdr', 'Piece A'], produces: ['Infinite damage'] };
  const three = { cards: ['Cmdr', 'Sol Ring', 'Piece B'], produces: ['Infinite mana'] };
  const four = { cards: ['Cmdr', 'Sol Ring', 'X', 'Piece C'], produces: ['Infinite mana'] };
  const finite = { cards: ['Cmdr', 'Piece D'], produces: ['Draw a card'] };
  const pa = card('Piece A', { identity: ['G'] }), pb = card('Piece B', { identity: ['G'] });
  seedCards([pa, pb]);
  it('keeps only 2-3 card infinites', () => {
    expect(relevantCombos([inf, three, four, finite])).toEqual([inf, three]);
  });
  it('leaves out combos that need an unnamed piece or are not Commander-legal', () => {
    // Live shape: Hullbreaker Horror + Sol Ring also needs "a permanent castable for {C}"
    const templ = { cards: ['Cmdr', 'Piece A'], produces: ['Infinite mana'], templates: 1 };
    const banned = { cards: ['Cmdr', 'Piece A'], produces: ['Infinite mana'], legal: false };
    expect(relevantCombos([templ, banned, inf])).toEqual([inf]);
  });
  it('maps missing pieces and names partners', () => {
    const d = deck({ cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' }] });
    const m = comboPieces([inf, three, four, finite], d);
    expect([...m.keys()].sort()).toEqual(['Piece A', 'Piece B']);
    expect(comboBadge('Piece B', m.get('Piece B'))).toBe('∞ with Cmdr + Sol Ring');
  });
  it('off pushes pieces down, seek pushes them up', () => {
    const base = deck({ cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' }] });
    const m = comboPieces([three], base);
    const score = (mode: 'off' | 'flag' | 'seek') => {
      const d = { ...base, comboMode: mode };
      return scoreCard(pb, undefined, { deck: d, stats: deckStats(d), baseline, settings, comboMap: m }).score;
    };
    expect(score('off')).toBeLessThan(score('flag'));
    expect(score('seek')).toBeGreaterThan(score('flag'));
  });
  it('flag only marks: no pull-up from the combo source, and nothing for combos the deck is not one card from', () => {
    const base = deck({ comboMode: 'flag' });
    const pool = { name: 'Piece B', signals: { 'spellbook.combo': 1, 'edhrec.inclusion': 0.2 }, reasons: [] };
    const plain = { name: 'Piece B', signals: { 'edhrec.inclusion': 0.2 }, reasons: [] };
    const ctx = { deck: base, stats: deckStats(base), baseline, settings };
    // Sol Ring isn't in the deck, so Piece B doesn't finish anything: no badge, no boost
    expect(comboPieces([three], base).has('Piece B')).toBe(false);
    expect(scoreCard(pb, pool, ctx).score).toBe(scoreCard(pb, plain, ctx).score);
    const seek = { ...base, comboMode: 'seek' as const };
    expect(scoreCard(pb, pool, { ...ctx, deck: seek }).score).toBeGreaterThan(scoreCard(pb, plain, { ...ctx, deck: seek }).score);
  });
});

import { tidyReasons, themeNames } from '../src/engine/score';
describe('why this card text', () => {
  it('names each theme once across the list, goal first', () => {
    const r = tidyReasons([
      'Fits your vision: Landfall, Burn, Landfall',
      'On your goal: Landfall',
      'Because you added Weather Maker (Landfall)',
      "You've been picking Landfall",
      'Same themes as your picks: Landfall, Burn',
      'Fills ramp (3 of 10)',
    ]);
    expect(r).toEqual(['Fits your vision: Burn', 'On your goal: Landfall', 'Because you added Weather Maker', 'Fills ramp (3 of 10)']);
  });
  it('drops plain keywords and creature types the card does not care about', () => {
    const c = card('Burnham', { typeLine: 'Legendary Creature — Human Officer', oracle: 'Trample\nLandfall — Whenever a land you control enters, deal 1 damage to each opponent.' });
    expect(themeNames(['sub:human', 'kw:trample', 'kw:trample'], c)).toEqual([]);
    expect(themeNames(['sub:human'], c, 3, true)).toEqual(['Human']);
  });
});

import { pendingEvents, clearEvents, logEvent } from '../src/engine/events';
describe('combo insights', () => {
  it('every event carries the deck combo setting', () => {
    clearEvents();
    logEvent('deck_created', deck({ comboMode: 'seek' }));
    logEvent('swipe', deck(), { card: 'X', data: { dir: 'right', combo: true } });
    const [a, b] = pendingEvents();
    expect(a.data?.combos).toBe('seek');
    expect(b.data?.combos).toBe('flag');
    expect(b.data?.combo).toBe(true);
    clearEvents();
  });
});
