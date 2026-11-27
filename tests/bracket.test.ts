import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { powerTags, bracketPower } from '../src/engine/power';
import { scoreCard, rank, deckFeatureCounts } from '../src/engine/score';
import { stapleOptions, isOffThemeStaple, planFinish } from '../src/engine/finish';
import { upgradePairs } from '../src/engine/upgrade';
import { deckStats } from '../src/engine/stats';
import { bracketQueries } from '../src/sources/bracket';
import type { Card } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck, settings, baseline } from './fixtures';

// A black-green tokens deck. Power cards vs on-theme token makers and fair staples.
const BG = { identity: ['B', 'G'] as Card['identity'] };
const solRing = card('Sol Ring', { ...BG, identity: [], typeLine: 'Artifact', oracle: '{T}: Add {C}{C}.', mv: 1, edhrecRank: 1 });
const crypt = card('Mana Crypt', { ...BG, identity: [], typeLine: 'Artifact', oracle: '{T}: Add {C}{C}.', mv: 0, edhrecRank: 60, gameChanger: true });
const ritual = card('Dark Ritual', { ...BG, typeLine: 'Instant', oracle: 'Add {B}{B}{B}.', mv: 1, edhrecRank: 900 });
const demonic = card('Demonic Tutor', { ...BG, typeLine: 'Sorcery', oracle: 'Search your library for a card, put that card into your hand, then shuffle.', mv: 2, edhrecRank: 40, gameChanger: true });
const vamp = card('Vampiric Tutor', { ...BG, typeLine: 'Instant', oracle: 'Search your library for a card, then shuffle and put that card on top. You lose 2 life.', mv: 1, edhrecRank: 120, gameChanger: true });
const diabolic = card('Diabolic Tutor', { ...BG, typeLine: 'Sorcery', oracle: 'Search your library for a card, put that card into your hand, then shuffle.', mv: 4, edhrecRank: 1500 });
const snuff = card('Snuff Out', { ...BG, typeLine: 'Instant', oracle: "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost. Destroy target nonblack creature.", mv: 4, edhrecRank: 2500 });
const fatal = card('Fatal Push', { ...BG, typeLine: 'Instant', oracle: 'Destroy target creature if it has mana value 2 or less.', mv: 1, edhrecRank: 400 });
const cultivate = card('Cultivate', { ...BG, typeLine: 'Sorcery', oracle: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', mv: 3, edhrecRank: 20 });
const signet = card('Golgari Signet', { ...BG, typeLine: 'Artifact', oracle: '{1}, {T}: Add {B}{G}.', mv: 2, edhrecRank: 200 });
const big = card('Huge Dragon Thing', { ...BG, typeLine: 'Creature — Dragon', oracle: 'Flying', mv: 7, edhrecRank: 3000 });
const power = [solRing, crypt, ritual, demonic, vamp, snuff, fatal];
const tokens = Array.from({ length: 20 }, (_, i) => card(`Token Maker ${i}`, { ...BG, typeLine: 'Creature — Elf', oracle: 'When this enters, create two 1/1 green Saproling creature tokens.', mv: (i % 4) + 2, edhrecRank: 800 + i * 40 }));
const cmdr = card('Token Boss', { ...BG, typeLine: 'Legendary Creature — Elf', oracle: 'Whenever you create a token, draw a card.', mv: 4 });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], mv: 0, manaCost: '' });
const swamp = card('Swamp', { typeLine: 'Basic Land — Swamp', isLand: true, producedMana: ['B'], mv: 0, manaCost: '' });
const all = [...power, diabolic, cultivate, signet, big, ...tokens];
seedCards([cmdr, forest, swamp, ...all]);

const pool = new Map<string, Candidate>();
for (const c of all) pool.set(c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Token') ? 0.3 : 0.35, 'edhrec.theme': c.name.startsWith('Token') ? 0.3 : 0 }, reasons: [] });
const theme = ['theme:tokens'];

function ctxAt(bracket: number, have: Card[] = tokens.slice(0, 8), extra: Partial<Parameters<typeof deck>[0]> = {}) {
  const d = deck({ commanders: ['Token Boss'], bracket, vision: { picks: [], features: theme }, cards: have.map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), ...extra });
  return { deck: d, stats: deckStats(d), baseline, settings, deckFeatures: deckFeatureCounts(d, cached) };
}
const ids = ['B', 'G'];

describe('power tags', () => {
  const tags = (c: Card) => powerTags(c).map((t) => t.tag);
  it('spots fast mana, tutors, free spells, cheap interaction and clunky cards', () => {
    expect(tags(solRing)).toContain('fastMana');
    expect(tags(crypt)).toEqual(expect.arrayContaining(['gameChanger', 'fastMana']));
    expect(tags(ritual)).toContain('fastMana');
    expect(tags(signet)).toContain('fastMana'); // 2 mana that makes 2
    expect(tags(cultivate)).not.toContain('fastMana'); // land ramp isn't fast mana
    expect(tags(demonic)).toContain('tutor');
    expect(tags(snuff)).toContain('freeSpell');
    expect(tags(fatal)).toContain('cheapInteraction');
    expect(tags(big)).toEqual(['clunky']);
    expect(tags(tokens[0])).toEqual([]);
  });
  it('expensive tutors count for less', () => {
    const d = deck({ bracket: 5 });
    expect(bracketPower(diabolic, d).value).toBeLessThan(bracketPower(demonic, d).value - 2);
  });
});

describe('bracket steers the swipe feed', () => {
  const score = (c: Card, b: number) => scoreCard(c, pool.get(c.name), { ...ctxAt(b), phase: 1 }).score;
  it('bracket 5 favors fast mana, tutors and Game Changers; bracket 1-2 push them down', () => {
    for (const c of [solRing, crypt, demonic, vamp]) {
      expect(score(c, 5)).toBeGreaterThan(score(c, 3));
      expect(score(c, 3)).toBeGreaterThan(score(c, 2));
      expect(score(c, 2)).toBeGreaterThanOrEqual(score(c, 1));
    }
  });
  it('fair, on-theme cards are untouched by the bracket', () => {
    expect(score(tokens[10], 5)).toBeCloseTo(score(tokens[10], 2));
  });
  it('bracket 5 puts power cards near the top; bracket 2 keeps them low', () => {
    const top = (b: number) => rank(all, pool, { ...ctxAt(b), phase: 1 }, ids).slice(0, 10).map((s) => s.card.name);
    const p5 = top(5).filter((n) => power.some((c) => c.name === n));
    const p2 = top(2).filter((n) => power.some((c) => c.name === n));
    expect(p5.length).toBeGreaterThanOrEqual(5);
    expect(p2.length).toBeLessThanOrEqual(2);
    expect(top(5).some((n) => n.startsWith('Token Maker'))).toBe(true); // theme still in the mix
  });
  it('early in the deck, theme cards still lead even at bracket 5', () => {
    const r = rank(all, pool, { ...ctxAt(5), phase: 0 }, ids);
    expect(r[0].card.name).toMatch(/^Token Maker/);
  });
  it('tutors phase in early at bracket 5 but stay held back at bracket 3', () => {
    const at = (b: number) => scoreCard(demonic, pool.get(demonic.name), { ...ctxAt(b), phase: 0 }).score;
    expect(at(5) - at(3)).toBeGreaterThan(8);
  });
  it('a bracket 3 deck at its Game Changer limit gets no boost for more (they are flagged)', () => {
    const full = ctxAt(3, [...tokens.slice(0, 5), crypt, demonic, vamp]);
    expect(scoreCard(card('Rhystic Thing', { ...BG, gameChanger: true, oracle: 'Flying' }), undefined, { ...full, phase: 1 }).signals.bracketPower ?? 0).toBeLessThanOrEqual(0);
  });
  it('explains the pick', () => {
    expect(scoreCard(solRing, pool.get(solRing.name), { ...ctxAt(5), phase: 1 }).reasons.join(' ')).toMatch(/Strong pick for bracket 5: fast mana/);
  });
});

describe('bracket and the spice staple cap', () => {
  it('at bracket 4-5, power cards are not capped staples (at 3 they are)', () => {
    const at = (b: number) => isOffThemeStaple(scoreCard(solRing, pool.get(solRing.name), { ...ctxAt(b, undefined, { spice: 5 }), phase: 1 }));
    expect(at(3)).toBe(true);
    expect(at(4)).toBe(false);
    expect(at(5)).toBe(false);
  });
  it('Finish at bracket 5, spice 5 still adds the fast mana and tutors', () => {
    const inp = (b: number) => ({
      deck: ctxAt(b, tokens.slice(0, 8), { spice: 5 }).deck, baseline, settings, pool, poolCards: all.filter((c) => !tokens.slice(0, 8).includes(c)),
      landCards: [forest, swamp], identity: ['B', 'G'] as Card['identity'], combos: { included: [], almost: [] },
    });
    const names = (b: number) => planFinish(inp(b)).adds.map((a) => a.name);
    for (const c of [solRing, crypt, demonic, vamp]) expect(names(5)).toContain(c.name);
    expect(names(2)).not.toContain(crypt.name); // Game Changer: breaks bracket 2
  });
});

describe('bracket in Finish pick rounds and Upgrade', () => {
  const input = (b: number) => ({
    deck: ctxAt(b).deck, baseline, settings, pool, poolCards: all, landCards: [forest], identity: ['B', 'G'] as Card['identity'], combos: { included: [], almost: [] },
  });
  it('the ramp round leads with fast mana at bracket 5', () => {
    const r5 = stapleOptions(input(5), 'ramp').map((s) => s.card.name);
    expect(r5[0]).toMatch(/Sol Ring|Mana Crypt/);
    const r3 = stapleOptions(input(3), 'ramp').map((s) => s.card.name);
    expect(r3.indexOf('Cultivate')).toBeLessThanOrEqual(r5.indexOf('Cultivate') === -1 ? 99 : r5.indexOf('Cultivate'));
  });
  it('Power up at bracket 5 suggests power cards', () => {
    const c = ctxAt(5, [...tokens.slice(0, 8), big, cultivate]);
    const pairs = upgradePairs('powerUp', pool, all, c, ids, new Set());
    expect(pairs.some((p) => power.includes(p.add.card))).toBe(true);
  });
});

describe('bracket sourcing', () => {
  it('searches for more power at higher brackets', () => {
    expect(bracketQueries(1)).toEqual([]);
    expect(bracketQueries(3).length).toBe(1);
    expect(bracketQueries(4).length).toBeGreaterThan(bracketQueries(3).length);
    expect(bracketQueries(5).length).toBeGreaterThan(bracketQueries(4).length);
  });
});
