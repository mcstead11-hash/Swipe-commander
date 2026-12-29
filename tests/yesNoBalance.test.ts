import { afterEach, describe, expect, it } from 'vitest';
import { deckFeatureCounts, pickFeed, rank, sideGap, spiceOf, type PickWhy } from '../src/engine/score';
import { dryRunPick, noStreak, onDryRun } from '../src/engine/dryRun';
import { momentum } from '../src/engine/steer';
import { staplePhase } from '../src/engine/phase';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { gradeCard } from '../src/engine/quality';
import { cached, seedCards } from '../src/data/cards';
import type { Card, Deck } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { tuning } from '../src/config/tuning';
import { baseline, card, deck, settings } from './fixtures';

// Too many no's (Matt 2026-12-29): off-theme cards got 89% no's and grew to most of the feed late in a build, and over half
// of all no's came in runs of 10 or more. Sample cards: two goal themes, and as many again about something else.
const ORACLE: Record<string, [string, string[]?]> = {
  counters: ['Whenever another creature you control enters, put a +1/+1 counter on target creature you control.'],
  mill: ['Whenever this creature attacks, each opponent mills three cards.'],
  lifegain: ['Whenever you gain life, draw a card.'],
  landfall: ['Landfall \u2014 Whenever a land you control enters, you gain 1 life.', ['Landfall']],
  burn: ['Whenever this creature attacks, it deals 2 damage to any target.'],
};
const MINE = ['counters', 'mill'];
// Every card also has a keyword that isn't a theme, shared across all of them: what used to pull off-theme cards in.
const TYPES = ['Beast', 'Elf Druid', 'Zombie', 'Wizard', 'Goblin'];
const KW = ['Convoke', 'Flash', 'Cascade', 'Ninjutsu', 'Exploit'];
const cards: Card[] = Object.entries(ORACLE).flatMap(([k, [oracle, keywords = []]]) => [...Array(MINE.includes(k) ? 60 : 50)].map((_, i) => {
  const kw = KW[(i * 7 + k.length) % 5];
  return card(`${k} ${i}`, { identity: ['G'], typeLine: `Creature \u2014 ${TYPES[(i * 3 + k.length) % 5]}`, mv: 1 + (i % 6), edhrecRank: 300 + ((i * 7919 + k.length * 977) % 15000), oracle: `${kw}\n${oracle}`, keywords: [kw, ...keywords] } as Parameters<typeof card>[1]);
}));
seedCards(cards);
const pool = new Map<string, Candidate>(cards.map((c, i) => [c.name, { name: c.name, reasons: [], signals: { 'edhrec.inclusion': 0.05 + ((i * 31) % 40) / 100, 'edhrec.synergy': ((i * 17) % 30) / 100 - 0.1 } }]));
const seeded = (s: number) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
const kind = (c: Card) => c.name.split(' ')[0];
const start = () => deck({ cards: [], spice: 3, vision: { picks: [], features: ['theme:counters', 'theme:mill'], goalFeatures: ['theme:counters', 'theme:mill'] } });

function next(d: Deck, r: () => number, why?: PickWhy) {
  const m = momentum(d, cards) ?? null, sp = spiceOf(d);
  const ranked = rank(cards, pool, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, pool), deckFeatures: deckFeatureCounts(d, cached), momentum: m }, ['G']);
  return { ranked, pick: pickFeed(ranked, d, m, r, sp.explore, sp.exploreDepth, undefined, 0, why)! };
}
const skip = (d: Deck, names: string[]) => names.reduce((x, n) => swipeDeck(x, settings, n, 'left').deck, d);

const taste = { ...tuning.quality.fit.taste };
afterEach(() => { Object.assign(tuning.quality.fit.taste, taste); });

describe('off-theme cards', () => {
  it('get less of the pull from your picks once the deck is filling up; theme cards score as before', () => {
    const d0: Deck = { ...start(), cards: [...Array(40)].map((_, i) => ({ name: `counters ${i}`, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) };
    // A pick, and a card that shares something with it but fits none of the deck's themes.
    const alike = (x: Deck) => next(x, seeded(1)).ranked.find((r) => r.grades!.fit! < 2 && (r.signals.steer ?? 0) > 0)?.card.name;
    const d = [45, 46, 47, 48, 49].map((i) => swipeDeck(d0, settings, `counters ${i}`, 'right').deck).find(alike)!;
    const score = (n: string) => next(d, seeded(1)).ranked.find((x) => x.card.name === n)!;
    const like = alike(d)!;
    const off = score(like), on = score('mill 3');
    Object.assign(tuning.quality.fit.taste, { early: 1, late: 1 });
    expect(off.score).toBeLessThan(score(like).score - 0.3);
    expect(Math.abs(on.score - score('mill 3').score)).toBeLessThan(0.3);
  });
  it('get a slot every 4 cards, less often while you turn them down, back to normal after a yes', () => {
    const no = (n: number) => skip(start(), [...Array(n)].map((_, i) => `burn ${i}`));
    expect([0, 3, 4, 8, 30].map((n) => sideGap(no(n)))).toEqual([4, 4, 8, 12, 12]);
    expect(sideGap(skip(start(), ['counters 1', 'mill 1', 'mill 2', 'mill 3', 'mill 4']))).toBe(4); // no's on goal cards don't count
    expect(sideGap(swipeDeck(no(30), settings, 'lifegain 2', 'right').deck)).toBe(4);
    expect(sideGap(deck({ cards: [] }))).toBe(0); // no goal, no slot
  });
  it('keep most of the pull from your picks in a new deck, less in a fuller one; theme cards keep all of it', () => {
    const full = { ...start(), cards: [...Array(40)].map((_, i) => ({ name: `counters ${i}`, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) };
    const g = (n: string, d: Deck) => gradeCard(cached(n)!, pool.get(n), d).tGate!;
    expect(g('burn 1', start())).toBeGreaterThan(0.65);
    expect(g('burn 1', full)).toBeLessThan(0.4);
    expect(g('mill 1', full)).toBeGreaterThan(0.9);
  });
});

describe('a run of no\'s', () => {
  const ten = [...Array(10)].map((_, i) => `counters ${i}`);
  it('of 10 brings back strong theme cards, starting with the theme you turned down least', () => {
    expect(onDryRun(skip(start(), ten.slice(1)))).toBe(false);
    const d = skip(start(), ten), why: PickWhy = {};
    expect(noStreak(d)).toBe(10);
    const { pick } = next(d, seeded(5), why);
    expect(why.reason).toBe('dryRun');
    expect(kind(pick.card)).toBe('mill');
  });
  it('lasts 5 cards, then the usual feed, and any yes or maybe ends it', () => {
    const d = skip(start(), ten);
    expect([0, 4, 5, 9, 10].map((a) => onDryRun(d, a))).toEqual([true, true, false, false, true]);
    expect(noStreak(swipeDeck(d, settings, 'burn 3', 'right').deck)).toBe(0);
    expect(noStreak(swipeDeck(d, settings, 'burn 3', 'up').deck)).toBe(0);
  });
  it('changes nothing when no strong theme card is left', () => {
    const d = skip(start(), ten);
    expect(dryRunPick(next(d, seeded(5)).ranked.filter((r) => !MINE.includes(kind(r.card))), d)).toBeUndefined();
  });
});
