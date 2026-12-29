/**
 * How many off-theme cards the feed shows, and how many no's they get, over 200 swipes of a two-theme deck on sample cards
 * (Matt 2026-12-29, tests/yesNoBalance.test.ts). The player takes theme cards 55% of the time at first and 20% by the end,
 * anything else 10%, about what the live numbers were. One line per 50 swipes.
 *   npx vite-node tools/eval/yesno.ts -- <theme cards> <other cards> <before|taste|dry|both> <seeds, like 1,2,3>
 */
import { deckFeatureCounts, pickFeed, rank, spiceOf, type PickWhy } from '../../src/engine/score';
import { momentum } from '../../src/engine/steer';
import { staplePhase } from '../../src/engine/phase';
import { deckStats } from '../../src/engine/stats';
import { swipeDeck } from '../../src/engine/swipe';
import { cached, seedCards } from '../../src/data/cards';
import type { Card, Deck } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';
import { tuning } from '../../src/config/tuning';
import { baseline, card, deck, settings } from '../../tests/fixtures';

const [nOn, nOff, mode, seeds] = process.argv.slice(-4);
const KW = ['Convoke', 'Flash', 'Cascade', 'Ninjutsu', 'Exploit'], TYPES = ['Beast', 'Elf Druid', 'Zombie', 'Wizard', 'Goblin'];
const ORACLE: Record<string, string> = {
  counters: 'Whenever another creature you control enters, put a +1/+1 counter on target creature you control.',
  mill: 'Whenever this creature attacks, each opponent mills three cards.',
  lifegain: 'Whenever you gain life, draw a card.',
  landfall: 'Landfall \u2014 Whenever a land you control enters, you gain 1 life.',
  burn: 'Whenever this creature attacks, it deals 2 damage to any target.',
  tokens: 'When this creature enters, create two 1/1 white Soldier creature tokens.',
  bounce: "When this creature enters, return target nonland permanent to its owner's hand.",
  plain: 'Vigilance',
};
const MINE = ['counters', 'mill'];
const cards: Card[] = Object.entries(ORACLE).flatMap(([k, o]) => [...Array(MINE.includes(k) ? +nOn / 2 : Math.round(+nOff / 6))].map((_, i) => {
  const kw = KW[(i * 7 + k.length) % 5];
  return card(`${k} ${i}`, { identity: ['G'], typeLine: `Creature \u2014 ${TYPES[(i * 3 + k.length) % 5]}`, mv: 1 + (i % 6), edhrecRank: 300 + ((i * 7919 + k.length * 977) % 15000),
    oracle: `${kw}\n${o}`, keywords: [kw, ...(k === 'landfall' ? ['Landfall'] : [])] } as Parameters<typeof card>[1]);
}));
seedCards(cards);
const pool = new Map<string, Candidate>(cards.map((c, i) => [c.name, { name: c.name, reasons: [], signals: { 'edhrec.inclusion': 0.05 + ((i * 31) % 40) / 100, 'edhrec.synergy': ((i * 17) % 30) / 100 - 0.1 } }]));
const seeded = (s: number) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
if (mode === 'before' || mode === 'dry') Object.assign(tuning.quality.fit.taste, { early: 1, late: 1 });
if (mode === 'before' || mode === 'taste') tuning.dryRun.after = 0;
if (mode === 'before') tuning.steering.sideBackoff.max = 1;
if (process.env.LATE) tuning.quality.fit.taste.late = +process.env.LATE;

const part = [0, 1, 2, 3].map(() => ({ n: 0, off: 0, no: 0 }));
const slots: Record<string, [number, number]> = {};
let inRuns = 0, nos = 0;
for (const seed of seeds.split(',').map(Number)) {
  const feed = seeded(seed * 7919), taste = seeded(seed * 104729 + 5);
  const themes = ['theme:counters', 'theme:mill'];
  let d: Deck = deck({ cards: [], spice: 3, vision: { picks: [], features: themes, goalFeatures: themes } }), run = 0;
  for (let i = 0; i < 200; i++) {
    const m = momentum(d, cards) ?? null, sp = spiceOf(d), why: PickWhy = {};
    const ranked = rank(cards, pool, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, pool), deckFeatures: deckFeatureCounts(d, cached), momentum: m }, ['G']);
    const p = pickFeed(ranked, d, m, feed, sp.explore, sp.exploreDepth, undefined, 0, why);
    if (!p) break;
    const off = !MINE.includes(p.card.name.split(' ')[0]), yes = taste() < (off ? 0.1 : 0.55 - 0.35 * (i / 200));
    const b = part[Math.floor(i / 50)], s = (slots[why.reason!] ??= [0, 0]);
    b.n++; s[0]++;
    if (off) { b.off++; s[1]++; }
    if (yes) { if (run >= 10) inRuns += run; run = 0; } else { b.no++; nos++; run++; }
    d = swipeDeck(d, settings, p.card.name, yes ? 'right' : 'left').deck;
  }
  if (run >= 10) inRuns += run;
}
const pc = (a: number, b: number) => Math.round((100 * a) / b);
const sum = (k: 'n' | 'off' | 'no') => part.reduce((a, b) => a + b[k], 0);
console.log(nOn, nOff, mode.padEnd(6), `off-theme ${pc(sum('off'), sum('n'))}% (${part.map((b) => pc(b.off, b.n)).join(' ')}) no ${pc(sum('no'), sum('n'))}% (${part.map((b) => pc(b.no, b.n)).join(' ')}) no's in runs of 10+ ${pc(inRuns, nos)}%`, JSON.stringify(slots));
