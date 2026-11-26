/** Speed bench (Node): ranks a synthetic 5,000-card pool like a mid-build swipe. npx vite-node tools/eval/bench.ts */
import { seedCards, cached } from '../../src/data/cards';
import { rank, deckFeatureCounts, pickFeed } from '../../src/engine/score';
import { momentum } from '../../src/engine/steer';
import { deckStats } from '../../src/engine/stats';
import { staplePhase } from '../../src/engine/phase';
import { addCardOtags } from '../../src/engine/roles';
import { tuning } from '../../src/config/tuning';
import type { Card, Deck } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';

const TEXTS = ['Whenever a creature you control dies, each opponent loses 1 life.', 'Landfall — Whenever a land enters under your control, create a 1/1 token.', 'Destroy target creature.', 'Draw two cards.', 'Search your library for a basic land card, put it onto the battlefield tapped.', 'Flying\nWhenever this attacks, put a +1/+1 counter on target creature.', 'Sacrifice a creature: Add {B}.', 'Return target creature card from your graveyard to the battlefield.', 'Counter target spell.', 'Target player gains control of target permanent you control.'];
const TAGS = ['sacrifice-outlet', 'death-trigger', 'landfall', 'spot-removal', 'draw', 'ramp', 'counters-matter', 'reanimate', 'donate', 'synergy-token'];
let s = 7; const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
const cards: Card[] = Array.from({ length: 5000 }, (_, i) => ({
  name: 'Card ' + i, id: 'c' + i, oracleId: 'o' + i, manaCost: '{2}{B}', mv: 1 + (i % 6), typeLine: i % 3 ? 'Creature — Zombie Wizard' : 'Instant', oracle: TEXTS[i % TEXTS.length] + (i % 7 ? '' : '\n' + TEXTS[(i * 3) % TEXTS.length]),
  colors: ['B'], identity: ['B'], images: [], priceUsd: 1 + (i % 30), edhrecRank: 100 + i * 7, gameChanger: false, keywords: i % 4 ? [] : ['Flying'], isLand: false, isMdfcLand: false, producedMana: [], legalCommander: true, scryfallUri: '',
}));
seedCards([...cards, { ...cards[0], name: 'Bench Cmdr', typeLine: 'Legendary Creature — Zombie' }]);
cards.forEach((c, i) => addCardOtags(c.name, [TAGS[i % TAGS.length], TAGS[(i * 7) % TAGS.length]]));
const pool = new Map<string, Candidate>(cards.map((c, i) => [c.name, { name: c.name, signals: i < 300 ? { 'edhrec.inclusion': r(), 'edhrec.synergy': r() * 0.5 } : { 'scryfall.popularity': r() }, reasons: i < 300 ? ['In 30% of EDHREC decks'] : [] }]));
const picked = cards.slice(0, 45).map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));
const deck: Deck = { id: 'b', name: 'b', commanders: ['Bench Cmdr'], bracket: 3, spice: 2, theme: '', cards: picked, skipped: cards.slice(45, 120).map((c) => c.name), history: cards.slice(0, 120).map((c, i) => ({ kind: 'swipe', name: c.name, dir: i < 45 ? 'right' : 'left', features: [] })) as Deck['history'], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0, swipeCount: 120,
  vision: { picks: ['Card 1', 'Card 2'], features: ['otag:sacrifice-outlet', 'otag:death-trigger', 'theme:aristocrats'], goal: 'aristocrats', goalFeatures: ['otag:sacrifice-outlet', 'otag:death-trigger'], perfect: ['Card 3'] } };
const settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
const baseline = { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} };
const times: number[] = [];
for (let k = 0; k < 15; k++) {
  const d = { ...deck, swipeCount: 120 + k };
  const t = performance.now();
  const stats = deckStats(d);
  const ctx = { deck: d, stats, baseline, settings, phase: staplePhase(d, pool), deckFeatures: deckFeatureCounts(d, cached), recent: [] };
  const m = momentum(d, cards) ?? null;
  const ranked = rank(cards, pool, { ...ctx, momentum: m }, ['B']);
  pickFeed(ranked, d, m, r);
  times.push(performance.now() - t);
}
times.sort((a, b) => a - b);
console.log('rank ms median', times[7].toFixed(1), 'min', times[0].toFixed(1), 'max', times[14].toFixed(1));
