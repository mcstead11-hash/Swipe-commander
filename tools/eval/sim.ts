/**
 * Steering evaluation, step 2 (Node): replays swiping on a real snapshot
 * (from collect.ts) with simulated players, and measures how fast the feed
 * moves toward what they accept and away from what they skip.
 *   npx vite-node tools/eval/sim.ts [snapshot names...]
 */
import { seedCards, cached } from '../../src/data/cards';
import { loadIndexes, addCardOtags, otagsOf } from '../../src/engine/roles';
import { rank, pickFeed, deckFeatureCounts, spiceOf } from '../../src/engine/score';
import { momentum } from '../../src/engine/steer';
import { deckStats } from '../../src/engine/stats';
import { staplePhase } from '../../src/engine/phase';
import { swipeDeck } from '../../src/engine/swipe';
import { bumpOtagVersion } from '../../src/engine/steer';
import { tuning } from '../../src/config/tuning';
import { themeOtags } from '../../src/engine/themes';
import type { Card, Deck, Settings } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';
import type { Snapshot } from './collect';

/** Snapshots by name (fill before calling report). */
export const snapshots: Record<string, Snapshot> = {};
const loadSnapshot = (name: string) => snapshots[name];

/** Install a snapshot into the card cache and otag indexes. With poolOtags, every pool card also learns its otags (what the app's pool tagging does). */
const installed = new Set<Snapshot>();
export function install(s: Snapshot, poolOtags: boolean) {
  if (installed.has(s)) return;
  installed.add(s);
  seedCards(s.cards.map((c) => ({ ...c, images: [], scryfallUri: '' }) as Card));
  loadIndexes(s.indexes);
  const tagged = new Set([...tuning.steering.otags, ...themeOtags()]); // what tagPool looks up
  if (poolOtags) for (const [t, names] of Object.entries(s.otagMembers)) for (const n of names.slice(0, 175 * tuning.steering.tagPages)) if (tagged.has(t)) addCardOtags(n, [t]);
  bumpOtagVersion();
}

export const simOpts = { seeds: 8, pullIn: true, poolOtags: true };
const settings0: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
const baseline = { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} };

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}

export interface Persona { label: string; likes: (name: string, i: number) => boolean }

/** Simulate `n` swipes. Returns, per swipe, the card shown and whether the persona liked it. */
export function run(s: Snapshot, persona: Persona, n: number, seed: number, onShow?: (i: number, d: Deck, shown: string) => void) {
  const pool = new Map<string, Candidate>(s.candidates.map((c) => [c.name, c]));
  const cards = [...new Set(s.candidates.map((c) => c.name))].map((x) => cached(x)).filter((c): c is Card => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  let deck: Deck = { id: 'eval' + seed, name: 'eval', commanders: s.commanders, bracket: 3, spice: 2, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0,
    vision: { picks: [], features: [], goal: s.goal, goalFeatures: s.goalFeatures } };
  let settings = settings0;
  const r = rng(seed);
  const pulled = new Set<string>();
  const pullIn = simOpts.pullIn && simOpts.poolOtags;
  const shown: { name: string; liked: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const stats = deckStats(deck);
    const ctx = { deck, stats, baseline, settings, phase: staplePhase(deck, pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent(deck) };
    const m = momentum(deck, cards) ?? null;
    const ranked = rank(cards, pool, { ...ctx, momentum: m }, s.identity);
    const sp = spiceOf(deck);
    const next = pickFeed(ranked, deck, m, r, sp.explore, sp.exploreDepth);
    if (!next) break;
    const liked = persona.likes(next.card.name, i);
    shown.push({ name: next.card.name, liked });
    onShow?.(i, deck, next.card.name);
    ({ deck, settings } = swipeDeck(deck, settings, next.card.name, liked ? 'right' : 'left'));
    if (liked && pullIn) {
      // Mirror the store: an accept pulls its otags' tagged cards into the pool.
      for (const t of otagsOf(next.card)) {
        if (pulled.has(t)) continue;
        pulled.add(t);
        for (const nm of (s.otagMembers[t] || []).slice(0, 175 * tuning.steering.tagPages)) {
          const c = cached(nm);
          if (c && !c.isLand && !pool.has(nm) && c.identity.every((x) => s.identity.includes(x))) { pool.set(nm, { name: nm, signals: {}, reasons: [] }); cards.push(c); }
        }
      }
    }
  }
  return shown;
}

function recent(deck: Deck): string[][] {
  const out: string[][] = [];
  for (let i = deck.history.length - 1; i >= 0 && out.length < tuning.feed.recentWindow; i--) {
    const a = deck.history[i];
    if (a.kind === 'swipe' || a.kind === 'add') out.push(a.features);
  }
  return out;
}

/** Share of the initial feed's top `k` cards a persona would like (what you'd see with no steering at all). */
export function baseRate(s: Snapshot, likes: (n: string) => boolean, k = 40) {
  const pool = new Map<string, Candidate>(s.candidates.map((c) => [c.name, c]));
  const cards = [...pool.keys()].map((x) => cached(x)).filter((c): c is Card => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  const deck: Deck = { id: 'base', name: 'b', commanders: s.commanders, bracket: 3, spice: 2, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0, vision: { picks: [], features: [], goal: s.goal, goalFeatures: s.goalFeatures } };
  const stats = deckStats(deck);
  const ranked = rank(cards, pool, { deck, stats, baseline, settings: settings0, phase: staplePhase(deck, pool), deckFeatures: deckFeatureCounts(deck, cached) }, s.identity);
  const top = ranked.slice(0, k);
  return top.filter((x) => likes(x.card.name)).length / Math.max(1, top.length);
}

export const memberSet = (s: Snapshot, tags: string[]) => new Set(tags.flatMap((t) => s.otagMembers[t] || []));

/** Average hit rate per window over several seeds. */
export function windows(s: Snapshot, persona: Persona, wins: [number, number][], seeds = simOpts.seeds, hit?: (name: string, i: number) => boolean) {
  const n = Math.max(...wins.map((w) => w[1]));
  const sums = wins.map(() => 0);
  for (let seed = 1; seed <= seeds; seed++) {
    const shown = run(s, persona, n, seed * 101);
    wins.forEach(([a, b], k) => {
      const part = shown.slice(a, b);
      sums[k] += part.filter((x, j) => (hit ? hit(x.name, a + j) : x.liked)).length / Math.max(1, part.length);
    });
  }
  return sums.map((x) => x / seeds);
}

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);

/** Scenarios: which snapshot, what the player is after. */
export const SCENARIOS: { snap: string; label: string; like: string[]; hit?: string[] }[] = [
  { snap: 'tatyova', label: 'Tatyova, no goal: player wants landfall', like: ['landfall', 'lands-matter'] },
  { snap: 'teysa', label: 'Teysa Karlov, no goal: player wants sacrifice/death triggers', like: ['sacrifice-outlet', 'death-trigger'] },
  { snap: 'zedruu', label: 'Zedruu, no goal: player wants donate/give-away', like: ['donate', 'threaten', 'group-hug', 'punisher'] },
  { snap: 'tatyova-goal', label: 'Tatyova, goal "landfall": player wants only bounce', like: ['bounce'] },
  { snap: 'tatyova-goal', label: 'Tatyova, goal "landfall": player takes landfall and bounce (bounce share)', like: ['landfall', 'lands-matter', 'bounce'], hit: ['bounce'] },
  { snap: 'teysa-goal', label: 'Teysa, goal "tokens": player takes tokens and lifegain (lifegain share)', like: ['synergy-token', 'lifegain', 'life-drain'], hit: ['lifegain', 'life-drain'] },
];
export const PIVOTS = [
  { snap: 'teysa', label: 'Teysa: sacrifice for 15 swipes, then switches to lifegain', a: ['sacrifice-outlet', 'death-trigger'], b: ['lifegain', 'life-drain'] },
];
export const AVOIDS = [
  { snap: 'tatyova', label: 'Tatyova: player takes anything except mana dorks/rocks', avoid: ['mana-dork', 'mana-rock'] },
];

export function report(poolOtags: boolean, only?: string[]) {
  installed.clear();
  simOpts.poolOtags = poolOtags;
  const lines: string[] = [];
  const W: [number, number][] = [[0, 10], [10, 20], [20, 40]];
  for (const sc of SCENARIOS) {
    if (only && !only.includes(sc.snap)) continue;
    const s = loadSnapshot(sc.snap); install(s, poolOtags);
    const like = memberSet(s, sc.like);
    const hitSet = sc.hit ? memberSet(s, sc.hit) : like;
    const base = baseRate(s, (n) => hitSet.has(n));
    const w = windows(s, { label: sc.label, likes: (n) => like.has(n) }, W, simOpts.seeds, (n) => hitSet.has(n));
    lines.push(`${sc.label}\n  unsteered top-40: ${pct(base)} | swipes 1-10: ${pct(w[0])} | 11-20: ${pct(w[1])} | 21-40: ${pct(w[2])}`);
  }
  for (const p of PIVOTS) {
    if (only && !only.includes(p.snap)) continue;
    const s = loadSnapshot(p.snap); install(s, poolOtags);
    const A = memberSet(s, p.a), B = memberSet(s, p.b);
    const base = baseRate(s, (n) => B.has(n));
    const w = windows(s, { label: p.label, likes: (n, i) => (i < 15 ? A.has(n) : B.has(n)) }, [[10, 15], [15, 25], [25, 40]], simOpts.seeds, (n) => B.has(n));
    const wa = windows(s, { label: p.label, likes: (n, i) => (i < 15 ? A.has(n) : B.has(n)) }, [[10, 15], [15, 25], [25, 40]], simOpts.seeds, (n) => A.has(n) && !B.has(n));
    lines.push(`${p.label}\n  new theme share: unsteered ${pct(base)} | swipes 11-15: ${pct(w[0])} | 16-25: ${pct(w[1])} | 26-40: ${pct(w[2])}\n  old theme share:                swipes 11-15: ${pct(wa[0])} | 16-25: ${pct(wa[1])} | 26-40: ${pct(wa[2])}`);
  }
  for (const a of AVOIDS) {
    if (only && !only.includes(a.snap)) continue;
    const s = loadSnapshot(a.snap); install(s, poolOtags);
    const X = memberSet(s, a.avoid);
    const base = baseRate(s, (n) => X.has(n));
    const w = windows(s, { label: a.label, likes: (n) => !X.has(n) }, W, simOpts.seeds, (n) => X.has(n));
    lines.push(`${a.label}\n  share of avoided cards: unsteered ${pct(base)} | swipes 1-10: ${pct(w[0])} | 11-20: ${pct(w[1])} | 21-40: ${pct(w[2])}`);
  }
  return lines.join('\n');
}

