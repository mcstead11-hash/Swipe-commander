/**
 * Why does a card never come up? (runs in a browser on the live site's origin, like pressure.ts; read-only: it only
 * touches the card cache, never decks). Follows named cards through sources -> pool -> filters -> score -> rank -> feed.
 */
import { sources } from '../../src/sources';
import { getCards, search, cached, norm } from '../../src/data/cards';
import { scryfallFailures } from '../../src/data/http';
import { colorQuery, deckFits } from '../../src/engine/rulebreaker';
import { formatQuery } from '../../src/engine/pauper';
import { tagPool, membersOf } from '../../src/engine/otags';
import { bumpOtagVersion } from '../../src/engine/steer';
import { excluded, gatedPart, pickFeed, scoreCard, spiceOf, WANT_SIGNALS, POPULAR_SIGNALS, type Scored } from '../../src/engine/score';
import { computeRank } from '../../src/ui/hooks';
import { finish as runAll } from '../../src/engine/score';
import { swipeDeck } from '../../src/engine/swipe';
import { gradeCard, peerIndexNow } from '../../src/engine/quality';
import { deckStats, bracketStatus, bracketFlags } from '../../src/engine/stats';
import { planFinish } from '../../src/engine/finish';
import { goalVision } from '../../src/engine/goal';
import { otagsOf, rolesOf, featuresOf } from '../../src/engine/roles';
import { themeScores } from '../../src/engine/themes';
import { isGenericStaple, isUbiquitous, staplePhase } from '../../src/engine/phase';
import { nextRound, rejectedFeatures } from '../../src/engine/direction';
import { tuning } from '../../src/config/tuning';
import type { Baseline, Card, Color, Deck, Settings } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';

export const baseline: Baseline = { deckCount: 0, roles: {}, curve: [...tuning.defaults.curve], lands: tuning.defaults.lands, cardFrequency: {} };
export const settings: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
const rng = (seed: number) => { let s = seed || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296; };

export interface TraceWorld { deck: Deck; pool: Map<string, Candidate>; poolCards: Card[]; landCards: Card[]; identity: Color[]; bySource: Record<string, string[]>; errors: string[]; failures: number }

/** Same steps as the store's openDeck, on a deck that exists only here. */
export async function world(commanders: string[], goal: string, bracket = 2, spice = 1): Promise<TraceWorld> {
  const failedBefore = scryfallFailures;
  const db = await getCards(commanders);
  const cmd = commanders.map((n) => db.get(norm(n))!).filter(Boolean);
  const identity = [...new Set(cmd.flatMap((c) => c.identity))] as Color[];
  const deck: Deck = { id: 'trace-' + commanders.join('+'), name: 'trace', commanders: cmd.map((c) => c.name), bracket, spice, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0,
    vision: { picks: [], features: [], ...goalVision(goal, [], commanders) } };
  const w: TraceWorld = { deck, pool: new Map(), poolCards: [], landCards: [], identity, bySource: {}, errors: [], failures: 0 };
  const merge = async (cands: Candidate[]) => {
    const got = await getCards(cands.map((c) => c.name));
    for (const c of cands) {
      const prev = w.pool.get(c.name);
      if (!prev) { w.pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] }); continue; }
      for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
    }
    const have = new Set([...w.poolCards, ...w.landCards].map((c) => c.name));
    for (const c of got.values()) if (!have.has(c.name) && deckFits(c, deck, identity)) { have.add(c.name); (c.isLand ? w.landCards : w.poolCards).push(c); }
  };
  const ctx = { deck, commanders: cmd, identity, baseline, settings, favorites: [] };
  const res = await Promise.all(sources.map(async (s) => { try { const r = await s.gather(ctx); w.bySource[s.id] = r.map((c) => c.name); return r; } catch (e) { w.errors.push(s.id + ': ' + e); return []; } }));
  await merge(res.flat());
  const lands = await search(`t:land -t:basic ${colorQuery(identity, deck)} ${formatQuery(deck)}`, 2).catch(() => []);
  await merge(lands.map((c) => ({ name: c.name, signals: {}, reasons: [] })));
  w.deck = { ...deck, vision: { picks: [], features: [], ...goalVision(goal, w.poolCards, commanders) } };
  await tagPool(colorQuery(identity, deck), formatQuery(deck));
  bumpOtagVersion();
  w.failures = scryfallFailures - failedBefore;
  return w;
}

export const ranking = (w: TraceWorld, deck: Deck) => runAll(computeRank({ filter: { kind: 'main' }, deck, stats: deckStats(deck), pool: w.pool, poolCards: w.poolCards, landCards: w.landCards, baseline, settings, identity: w.identity, combos: { almost: [] } }));
export const at = (w: TraceWorld, spice: number, patch: Partial<Deck> = {}): Deck => ({ ...w.deck, spice, ...patch });

/** Every scoring part of one ranked card, as it counts in its score (after the Quality and Fit gates). */
export function parts(s: Scored, deck: Deck, phase: number, ctxWeights?: Record<string, number>): Record<string, number> {
  const w: Record<string, number> = { ...tuning.weights, ...spiceOf(deck).weights, ...(ctxWeights || {}) };
  const g = s.grades!;
  const fGate = !s.roles.some((r) => tuning.phasing.stapleRoles.includes(r)) ? g.fGate : 1;
  const out: Record<string, number> = {};
  let sum = 0;
  for (const [k, v] of Object.entries(s.signals)) {
    if (k === 'staplePhase') continue;
    let wk = w[k] ?? 0;
    if (k === 'edhrec.synergy' && !(deck.vision?.goalFeatures || []).some((f) => !f.startsWith('role:'))) wk *= tuning.feed.noGoal.synergyBoost;
    if (k === 'mdfcLand') wk = tuning.landFeed.mdfcBonus;
    const p = gatedPart(k, v * wk, g, fGate);
    if (Math.abs(p) >= 0.005) out[k] = +p.toFixed(2);
    sum += p;
  }
  const rest = s.score - sum; // the staple hold-back sets its own weight
  if (Math.abs(rest) >= 0.01) out[s.signals.staplePhase ? 'staplePhase' : 'UNEXPLAINED'] = +rest.toFixed(2);
  void phase;
  return out;
}

export function lookAt(w: TraceWorld, name: string, deck: Deck, r = ranking(w, deck)) {
  const card = cached(name);
  const cand = w.pool.get(card?.name ?? name);
  const base = { name, sources: Object.entries(w.bySource).filter(([, v]) => v.includes(card?.name ?? name)).map(([k]) => k), inPool: !!cand, isPoolCard: w.poolCards.some((c) => c.name === card?.name) };
  if (!card) return { ...base, card: false };
  const i = r.ranked.findIndex((s) => s.card.name === card.name);
  const why = excluded(card, deck, deckStats(deck), w.identity);
  const s = r.ranked[i];
  return { ...base, card: { mv: card.mv, rank: card.edhrecRank, type: card.typeLine, legal: card.legalCommander, kw: card.keywords, oracle: card.oracle, gc: card.gameChanger }, source: cand?.signals, excluded: why, place: i + 1, of: r.ranked.length,
    roles: rolesOf(card), otags: otagsOf(card), themes: themeScores(card).map((t) => `${t.key} ${t.raw} (${t.why.join(',')})`),
    staple: isGenericStaple(card, cand), ubiquitous: isUbiquitous(card, cand), score: s && +s.score.toFixed(2),
    grades: s?.grades && { quality: +s.grades.quality.toFixed(1), fit: s.grades.fit === undefined ? undefined : +s.grades.fit.toFixed(1), fitLevel: s.grades.fitLevel, bar: s.grades.bar, qGate: +s.grades.qGate.toFixed(2), fGate: +s.grades.fGate.toFixed(2), pop: +s.grades.pop.toFixed(2), popWhy: s.grades.popWhy, strength: s.grades.strength && { v: +s.grades.strength.v.toFixed(2), sure: +s.grades.strength.sure.toFixed(2), label: s.grades.strength.label }, rel: s.grades.rel === undefined ? undefined : +s.grades.rel.toFixed(2), peerJob: s.grades.peerJob },
    signals: s && Object.fromEntries(Object.entries(s.signals).map(([k, v]) => [k, +v.toFixed(3)])), parts: s && parts(s, deck, staplePhase(deck, w.pool)) };
}

/** Shows `n` cards the way the main feed does. `like`: what the player says yes to. */
export function feed(w: TraceWorld, deck0: Deck, n: number, seed: number, like: (s: Scored, r: () => number) => boolean) {
  let deck = deck0, set = settings;
  const roll = rng(seed), shown: { name: string; yes: boolean; score: number; place: number }[] = [];
  let poolCards = w.poolCards, pool = w.pool;
  const pulled = new Set<string>();
  for (let i = 0; i < n; i++) {
    const r = runAll(computeRank({ filter: { kind: 'main' }, deck, stats: deckStats(deck), pool, poolCards, landCards: w.landCards, baseline, settings: set, identity: w.identity, combos: { almost: [] } }));
    const sp = spiceOf(deck);
    const p = pickFeed(r.ranked, deck, r.ctxM.momentum, roll, sp.explore, sp.exploreDepth, r.gapRole);
    if (!p) break;
    const yes = like(p, roll);
    shown.push({ name: p.card.name, yes, score: +p.score.toFixed(2), place: r.ranked.indexOf(p) + 1 });
    const g = p.card.isLand ? undefined : gradeCard(p.card, pool.get(p.card.name), deck, undefined, peerIndexNow(poolCards, pool));
    const out = swipeDeck(deck, set, p.card.name, yes ? 'right' : 'left', false, g);
    deck = out.deck; set = out.settings;
    if (yes) { // picks bring their mechanics' other cards in, as in the store
      const extra = otagsOf(p.card).filter((t) => !pulled.has(t) && (pulled.add(t), true)).flatMap(membersOf).filter((x) => !pool.has(x));
      if (extra.length) {
        pool = new Map(pool); poolCards = [...poolCards];
        const have = new Set(poolCards.map((c) => c.name));
        for (const x of extra) { pool.set(x, { name: x, signals: {}, reasons: [] }); const c = cached(x); if (c && !c.isLand && !have.has(c.name) && deckFits(c, deck, w.identity)) { have.add(c.name); poolCards.push(c); } }
      }
    }
  }
  return { shown, deck };
}

/** EDHREC's own list for the commander, most-played first, lands out. */
export function edhrecTop(w: TraceWorld, n = 20): { name: string; inc: number; syn: number }[] {
  return (w.bySource.edhrec || []).map((name) => ({ name, inc: w.pool.get(name)?.signals['edhrec.inclusion'] ?? 0, syn: w.pool.get(name)?.signals['edhrec.synergy'] ?? 0 }))
    .filter((x) => { const c = cached(x.name); return !c || !/\bLand\b/.test(c.typeLine.split(' // ')[0]); })
    .sort((a, b) => b.inc - a.inc).slice(0, n);
}

export function finishDeck(w: TraceWorld, deck: Deck) {
  return planFinish({ deck, baseline, settings, pool: w.pool, poolCards: w.poolCards, landCards: w.landCards, identity: w.identity, combos: { included: [], almost: [] } });
}
export function wouldFlag(w: TraceWorld, deck: Deck, name: string) {
  const c = cached(name), st = deckStats(deck);
  return c ? bracketFlags(c, deck, st, bracketStatus(deck, st, []), []) : [];
}
/** Signpost rounds: what they show (a shown card you don't pick then rests for 100 swipes). */
export function signpostsShown(w: TraceWorld, seed: number, take: (c: Card) => boolean, rounds = tuning.direction.rounds) {
  const r = rng(seed), shown = new Set<string>(), picks: Card[] = [], log: { shown: Card[]; picks: Card[] }[] = [];
  for (let i = 0; i < rounds; i++) {
    const o = nextRound(w.poolCards, w.pool, picks, shown, w.deck, new Set(), r, w.deck.vision?.goalFeatures || [], rejectedFeatures(log));
    o.forEach((c) => shown.add(c.name));
    const hit = o.filter(take); picks.push(...hit); log.push({ shown: o, picks: hit });
  }
  return { shown: [...shown], passed: [...shown].filter((x) => !picks.some((p) => p.name === x)) };
}
export { cached, getCards, search, tuning, gradeCard, scoreCard, excluded, deckStats, staplePhase, isGenericStaple, isUbiquitous, themeScores, otagsOf, rolesOf, featuresOf, WANT_SIGNALS, POPULAR_SIGNALS, membersOf };
