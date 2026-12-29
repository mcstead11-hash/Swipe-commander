import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import type { Candidate } from '../sources/types';
import { cached } from '../data/cards';
import { featuresOf, rolesOf, steeringFeatures, caresAboutType, indexStamp, cardStamp } from './roles';
import { themeScores, definingThemes, themeOfFeature, isThemeKey, themeLabel, isWeakOtag, isBroadTheme } from './themes';
import { hasBalance, sidesOf } from './themeBalance';
import { ownCreatureTypes } from './tribes';
import { bodyFeatures, goalFeaturesOn } from './goalBodies';
import { meritOf, strengthIn, strengthOf, strengthWords, type Strength } from './strength';

/**
 * Two grades per card, 0-10 each (tuning.quality):
 *   Quality: is it a good card? Mostly what its text does for its mana, and whether this deck has the cards it
 *            needs (engine/strength.ts); play data (EDHREC, your favorite decks) is the smaller share. Then compared
 *            with cards doing the same job at about the same mana value.
 *   Fit:     does it do what this deck is about? Its themes against your goal, vision, commander and
 *            the themes you keep picking. A payoff or engine scores high, a passing mention low.
 * The score needs both (see gates in score.ts), and a "no" is blamed on the weaker one (swipe.ts).
 */

type Sig = Record<string, number>;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const Q = () => tuning.quality;

export type PopWhy = 'commander' | 'theme' | 'rank' | 'favorites' | 'none';
export type FitLevel = 'payoff' | 'enabler' | 'leans' | 'touches' | 'once' | 'tribe' | 'body' | 'tag' | 'page' | 'synergy' | 'similar' | 'concept' | 'none';

export interface Grades {
  quality: number; // 0-10
  fit?: number; // 0-10; undefined when the deck has no themes to fit
  bar: number; // the Quality bar for this card (spice + what you've taught it for this card's themes)
  qGate: number; // share of the "want" signals that count (0-1)
  fGate: number; // share of the popularity signals that count (0-1)
  tGate?: number; // share of the pull from your recent picks that counts (0-1), by Fit; left out = all of it
  pop: number; // popularity 0-1
  popWhy: PopWhy;
  strength?: Strength; // what its text does for its mana, in this deck
  inclusion?: number; // share of decks behind popWhy (commander / theme / favorites)
  rel?: number; // percentile among peers 0-1
  peerJob?: string; // the job it was compared on (theme:landfall, role:removal, sub:elf)
  fitKey?: string; // the deck theme it fits best
  fitLevel: FitLevel;
  themeFitKey?: string; // when Fit comes from outside your themes (🎯, EDHREC), the deck theme it touches anyway
  themeFitLevel?: FitLevel;
  similarTo?: string; // the 🎯 card it's like (set by scoreCard)
  themeKeys: string[]; // keys the learned quality bar applies to (its themes, matched deck themes)
}

/** Popularity 0-1: the best of overall rank, this commander's decks, the theme page and your favorite decks. */
export function popularity(card: Card, signals: Sig = {}): { v: number; why: PopWhy; inclusion?: number } {
  const C = Q();
  const r = card.edhrecRank;
  let v = r ? 1 / (1 + Math.exp(C.rankSlope * (Math.log10(r) - Math.log10(C.rankMid)))) : C.noRank;
  let why: PopWhy = r ? 'rank' : 'none', inclusion: number | undefined;
  const inc = signals['edhrec.inclusion'], th = signals['edhrec.theme'], fav = signals['userDecks.frequency'];
  const consider = (x: number | undefined, full: number, w: PopWhy) => {
    if (!x || x <= 0) return;
    const p = Math.sqrt(Math.min(1, x / full));
    if (p > v + 1e-9) { v = p; why = w; inclusion = x; }
  };
  consider(inc, C.inclusionFull, 'commander');
  consider(th, C.themeInclusionFull, 'theme');
  consider(fav, C.favoriteFull, 'favorites');
  return { v, why, inclusion };
}

/** How good the card is on its own, 0-1: what it does for its mana plus how much it's played. Pass the deck to check it has what the card needs. */
export function merit(card: Card, signals: Sig = {}, deck?: Deck): number {
  const p = popularity(card, signals);
  return meritOf(card, p.v, p.why !== 'none', deck ? strengthIn(card, deck) : strengthOf(card));
}

/** What the card does, for comparing it with peers: its defining themes, its roles, tribes it cares about. */
const jobCache = new WeakMap<Card, { v: number; jobs: string[] }>();
export function jobsOf(card: Card): string[] {
  const v = cardStamp(card);
  const hit = jobCache.get(card);
  if (hit && hit.v === v) return hit.jobs;
  const out = definingThemes(card).map((k) => 'theme:' + k);
  for (const r of rolesOf(card)) out.push('role:' + r);
  for (const f of steeringFeatures(card)) if (f.startsWith('sub:') && caresAboutType(card, f)) out.push(f);
  jobCache.set(card, { v, jobs: out });
  return out;
}

const bucket = (mv: number) => Math.min(8, Math.max(0, Math.round(mv)));

export interface PeerIndex { byJob: Map<string, number[][]> }

const peerCache = new WeakMap<Card[], { pool: Map<string, Candidate> | undefined; stamp: number; idx: PeerIndex }>();
/** The last index worked out, whatever has changed since (see peerIndexNow). */
let latest: { cards: Card[]; idx: PeerIndex } | undefined;
/** Merit of every pool card, grouped by job and mana value (sorted), for percentiles. Cached per pool. */
export function peerIndex(cards: Card[], pool?: Map<string, Candidate>): PeerIndex {
  const g = peerSteps(cards, pool);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
/** peerIndex in slices: yields every `sliceMs`, like rankSteps in score.ts. On a phone a new pool takes long enough to freeze a swipe. */
export function* peerSteps(cards: Card[], pool?: Map<string, Candidate>, sliceMs = Infinity): Generator<void, PeerIndex> {
  const stamp = indexStamp();
  const hit = peerCache.get(cards);
  if (hit && hit.pool === pool && hit.stamp === stamp) return hit.idx;
  const byJob = new Map<string, number[][]>();
  let t = sliceMs < Infinity ? performance.now() : 0;
  for (let i = 0; i < cards.length; i++) {
    if (sliceMs < Infinity && (i & 15) === 15 && performance.now() - t > sliceMs) { yield; t = performance.now(); }
    const c = cards[i];
    if (c.isLand) continue;
    const p = merit(c, pool?.get(c.name)?.signals);
    const b = bucket(c.mv);
    // Every creature type is a job too, so a tribal deck's Advisors are judged against other Advisors.
    for (const j of new Set([...jobsOf(c), ...ownCreatureTypes(c)])) {
      let arr = byJob.get(j);
      if (!arr) byJob.set(j, (arr = Array.from({ length: 9 }, () => [])));
      arr[b].push(p);
    }
  }
  for (const arr of byJob.values()) for (const a of arr) a.sort((x, y) => x - y);
  const idx = { byJob };
  peerCache.set(cards, { pool, stamp, idx }); // the stamp it started from: tags that arrived meanwhile mean another pass
  latest = { cards, idx };
  return idx;
}
/**
 * The index the feed last ranked with, for work on the swipe itself: never rebuilt there, even if cards or tags have
 * arrived since (the background re-rank catches up). Only a pool that isn't a grown version of that one is worked out anew.
 */
export function peerIndexNow(cards: Card[], pool?: Map<string, Candidate>): PeerIndex {
  if (latest && cards.length && latest.cards[0] === cards[0] && latest.cards.length <= cards.length) return latest.idx;
  return peerIndex(cards, pool);
}

function countBelow(a: number[], v: number): [number, number] {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v - 1e-9) lo = m + 1; else hi = m; }
  let eq = lo;
  while (eq < a.length && a[eq] <= v + 1e-9) eq++;
  return [lo, eq - lo];
}

/** Percentile (0-1) of a merit among cards with this job within the mana window, or undefined with too few peers. */
function percentile(idx: PeerIndex, job: string, mv: number, m: number): number | undefined {
  const arr = idx.byJob.get(job);
  if (!arr) return undefined;
  const b = bucket(mv), w = Q().mvWindow;
  let below = 0, eq = 0, n = 0;
  for (let i = Math.max(0, b - w); i <= Math.min(8, b + w); i++) {
    const [lo, e] = countBelow(arr[i], m);
    below += lo; eq += e; n += arr[i].length;
  }
  if (n < Q().minPeers) return undefined;
  return (below + 0.5 * Math.max(0, eq - 1)) / Math.max(1, n - 1); // leave the card itself out of the ties
}

/* ---------- Deck themes ---------- */

export interface DeckThemes { keys: Map<string, string[]> } // theme key (or raw feature) -> the deck's features for it

const themeKey = (f: string) => themeOfFeature(f) ?? f;
const usable = (f: string) => /^(theme|otag|kw|sub|body):/.test(f);

const deckThemeCache = new WeakMap<Deck, DeckThemes>();
const bySig = new Map<string, DeckThemes>();
/** The deck's active themes: goal, vision (starred too), the commander's own themes, and themes you've picked a lot. */
export function deckThemes(deck: Deck): DeckThemes {
  const hit = deckThemeCache.get(deck);
  if (hit) return hit;
  const keys = new Map<string, string[]>();
  const add = (f: string) => {
    if (!usable(f)) return;
    const k = themeKey(f);
    const l = keys.get(k) || [];
    if (!l.includes(f)) l.push(f);
    keys.set(k, l);
  };
  const v = deck.vision;
  const off = new Set((v?.offThemes || []).map(themeKey));
  for (const f of [...(v?.goalFeatures || []), ...(v?.features || []), ...(v?.starred || [])]) add(f);
  for (const n of deck.commanders) {
    const c = cached(n);
    if (!c) continue;
    for (const k of definingThemes(c)) add('theme:' + k);
    // A tribe the commander cares about (not just the type of tokens it makes: Rhys's Elf Warriors aren't an Elf deck).
    const caring = { ...c, oracle: c.oracle.replace(/create[^.]*tokens?/gi, '') };
    for (const f of steeringFeatures(c)) if (f.startsWith('sub:') && caresAboutType(caring, f)) add(f);
  }
  const A = Q().fit.affinityActiveAt;
  for (const [f, val] of Object.entries(deck.affinity || {})) if (val >= A && (f.startsWith('theme:') || (f.startsWith('otag:') && !isWeakOtag(f.slice(5)))) && themeOfFeature(f)) add(f);
  for (const k of deckContentThemes(deck)) add('theme:' + k);
  for (const k of off) keys.delete(k);
  // Same themes as last time (most swipes don't change them): reuse the object so per-card caches keep working.
  const sig = [...keys.entries()].map(([k, f]) => k + '=' + f.join(',')).sort().join('|');
  let out = bySig.get(sig);
  if (!out) {
    if (bySig.size > 20) bySig.clear();
    bySig.set(sig, (out = { keys }));
  }
  deckThemeCache.set(deck, out);
  return out;
}

/**
 * Themes the deck's own spells show (tuning.themeBalance.fromDeck): a theme defining at least `min` of them, and
 * `share` of them, most cards first. So an imported list or a pile of death triggers you added by search is read
 * as an Aristocrats deck even if you never picked Aristocrats. Broad themes never count.
 */
export function deckContentThemes(deck: Deck, lookup: (n: string) => Card | undefined = cached): string[] {
  const D = tuning.themeBalance.fromDeck;
  const counts = new Map<string, number>();
  let spells = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = lookup(dc.name);
    if (!c || c.isLand) continue;
    spells += dc.qty;
    for (const k of definingThemes(c)) if (!isBroadTheme(k)) counts.set(k, (counts.get(k) || 0) + dc.qty);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= D.min && n >= D.share * spells)
    .sort((a, b) => b[1] - a[1])
    .slice(0, D.max)
    .map(([k]) => k);
}

/** How strongly a card fits one deck theme (0-1) and how. */
function themeMatch(card: Card, key: string, feats: string[]): { v: number; level: FitLevel } {
  const F = Q().fit;
  if (isThemeKey(key)) {
    const ts = themeScores(card).find((t) => t.key === key);
    // The goal asked for creatures this size ("high mv creatures"), whatever their text says.
    if (!ts && feats.some((f) => f.startsWith('body:')) && bodyFeatures(card).some((f) => feats.includes(f))) return { v: F.leans, level: 'leans' };
    if (!ts) return { v: 0, level: 'none' };
    if (ts.why.length === 1 && ts.why[0] === 'once') return { v: F.once, level: 'once' };
    if (definingThemes(card).includes(key)) return ts.score >= 2.5 ? { v: F.payoff, level: 'payoff' } : { v: F.leans, level: 'leans' };
    return { v: F.touches, level: 'touches' };
  }
  if (key.startsWith('sub:')) {
    if (caresAboutType(card, key)) return { v: F.tribeCares, level: 'tribe' };
    if (featuresOf(card).includes(key)) return { v: F.tribeBody, level: 'body' };
    return { v: 0, level: 'none' };
  }
  const mine = goalFeaturesOn(card, feats);
  return feats.some((f) => mine.includes(f)) ? { v: F.tag, level: 'tag' } : { v: 0, level: 'none' };
}
/** Enablers count as fitting the theme they make happen. */
function enablerMatch(card: Card, key: string): { v: number; level: FitLevel } {
  return hasBalance(key) && sidesOf(card, key).includes('enabler') ? { v: Q().fit.enabler, level: 'enabler' } : { v: 0, level: 'none' };
}

type Hit = { k: string; v: number; level: FitLevel };
const hitCache = new WeakMap<DeckThemes, WeakMap<Card, { v: number; hits: Hit[] }>>();
/** The deck themes a card hits, strongest first (cached per deck version and card). */
function themeHits(card: Card, dt: DeckThemes): Hit[] {
  let m = hitCache.get(dt);
  if (!m) hitCache.set(dt, (m = new WeakMap()));
  const v = cardStamp(card);
  const hit = m.get(card);
  if (hit && hit.v === v) return hit.hits;
  const hits: Hit[] = [];
  for (const [k, feats] of dt.keys) {
    let x = themeMatch(card, k, feats);
    const e = x.v < Q().fit.enabler ? enablerMatch(card, k) : undefined;
    if (e && e.v > x.v) x = e;
    if (x.v > 0) hits.push({ k, ...x });
  }
  hits.sort((a, b) => b.v - a.v);
  m.set(card, { v, hits });
  return hits;
}

/** Fit 0-1 with the theme it fits best, or undefined when the deck has no themes yet. */
export function fitOf(card: Card, deck: Deck, signals: Sig = {}): { v?: number; key?: string; level: FitLevel; matched: string[]; themeKey?: string; themeLevel?: FitLevel } {
  const F = Q().fit;
  const dt = deckThemes(deck);
  const hits = themeHits(card, dt);
  let v = hits.length ? Math.min(1, hits[0].v + F.secondHit * (hits.length - 1)) : 0;
  let level: FitLevel = hits[0]?.level ?? 'none';
  let key: string | undefined = hits[0]?.k;
  const other: [number, FitLevel][] = [
    [(signals.lookingFor ?? 0) >= tuning.lookingFor.minToShow ? signals.lookingFor! : 0, 'similar'],
    [signals.concept ?? 0, 'concept'],
    [(signals['edhrec.theme'] ?? 0) > 0 ? F.themePage + (signals['edhrec.theme'] ?? 0) : 0, 'page'],
    [(signals['edhrec.synergy'] ?? 0) >= F.synergyFrom ? F.synergyBase + (signals['edhrec.synergy'] ?? 0) : 0, 'synergy'],
  ];
  for (const [x, l] of other) if (x > v + 1e-9) { v = clamp01(x); level = l; key = undefined; }
  const known = dt.keys.size > 0 || other.some(([x]) => x > 0);
  return { v: known ? v : undefined, key, level, matched: hits.map((h) => h.k), themeKey: hits[0]?.k, themeLevel: hits[0]?.level };
}

/* ---------- Grades ---------- */

export const spiceBar = (deck: Deck) => Q().barBySpice[Math.min(5, Math.max(1, deck.spice ?? tuning.spice.unsetDefault))] ?? 4;

/** The learned bar change for a card's themes: the biggest you've taught it (could be negative if you accept weaker cards). */
export function learnedBar(deck: Deck, keys: string[]): number {
  const bars = deck.qualityBars;
  if (!bars) return 0;
  const vals = keys.map((k) => bars[k]).filter((x): x is number => typeof x === 'number');
  return vals.length ? Math.max(...vals) : 0;
}

const pickedCache = new WeakMap<Deck, number>();
/** Different main-deck cards so far. */
function picked(deck: Deck): number {
  let n = pickedCache.get(deck);
  if (n === undefined) pickedCache.set(deck, (n = deck.cards.reduce((a, c) => a + (c.board === 'main' ? 1 : 0), 0)));
  return n;
}

/** Both grades for a card in this deck. `peers` (the ranked pool) enables the same-job comparison. */
export function gradeCard(card: Card, cand: Candidate | undefined, deck: Deck, signals: Sig = cand?.signals || {}, peers?: PeerIndex): Grades {
  const C = Q();
  const sig = signals === cand?.signals || !cand ? signals : { ...cand.signals, ...signals };
  if (card.isLand) return { quality: 5, bar: 0, qGate: 1, fGate: 1, pop: 0.5, popWhy: 'none', fitLevel: 'none', themeKeys: [] };
  const p = popularity(card, sig);
  const strength = strengthIn(card, deck);
  const m = meritOf(card, p.v, p.why !== 'none', strength);
  const fit = fitOf(card, deck, sig);
  let rel: number | undefined, peerJob: string | undefined;
  if (peers) {
    const jobs = [...new Set([...jobsOf(card), ...ownCreatureTypes(card).filter((f) => fit.matched.includes(f))])];
    const onTheme = jobs.filter((j) => fit.matched.includes(themeKey(j)));
    for (const j of onTheme.length ? onTheme : jobs) {
      const x = percentile(peers, j, card.mv, m);
      if (x !== undefined && (rel === undefined || x > rel)) { rel = x; peerJob = j; }
    }
  }
  let quality = 10 * ((1 - C.relativeShare) * m + C.relativeShare * (rel ?? m));
  if (card.gameChanger) quality = Math.max(quality, C.gameChangerMin);
  const themeKeys = fit.matched.slice();
  for (const j of jobsOf(card)) if (j.startsWith('theme:') && !themeKeys.includes(j.slice(6))) themeKeys.push(j.slice(6));
  const bar = spiceBar(deck) + learnedBar(deck, themeKeys);
  const qGate = C.gateFloor + (1 - C.gateFloor) * sigmoid((quality - bar) / C.gateWidth);
  const F = C.fit;
  const fv = fit.v === undefined ? undefined : 10 * fit.v;
  const fGate = fv === undefined ? 1 : F.gateFloor + (1 - F.gateFloor) * sigmoid((fv - F.bar) / F.gateWidth);
  const T = F.taste, tFloor = T.early + (T.late - T.early) * Math.min(1, picked(deck) / T.by);
  const tGate = fv === undefined ? 1 : tFloor + (1 - tFloor) * sigmoid((fv - F.bar) / F.gateWidth);
  return { quality, fit: fv, bar, qGate, fGate, tGate, pop: p.v, popWhy: p.why, strength, inclusion: p.inclusion, rel, peerJob, fitKey: fit.key, fitLevel: fit.level, themeFitKey: fit.themeKey, themeFitLevel: fit.themeLevel, themeKeys };
}

/* ---------- Learning: blame the weaker grade ---------- */

export type Blame = 'quality' | 'soft' | 'fit';

/** Why you probably said no: the card wasn't good enough (quality), it's good and on theme (soft), or it's off theme (fit). */
export function blameFor(g: Pick<Grades, 'quality' | 'fit'>): Blame {
  const L = Q().learning;
  const fit = g.fit;
  if (g.quality >= L.goodQuality && (fit === undefined || fit >= L.onTheme)) return 'soft';
  if (fit === undefined) return g.quality < L.goodQuality ? 'quality' : 'fit';
  return g.quality < fit ? 'quality' : 'fit';
}

/** Share of a normal no that pushes the card's themes down, by blame. */
export const themeShare = (b: Blame | undefined) => (b === 'quality' ? Q().learning.qualityNoThemeShare : b === 'soft' ? Q().learning.softNoThemeShare : 1);

/** The deck's learned Quality bars after a swipe. Returns undefined when nothing changes. */
export function nextBars(deck: Deck, g: Grades, dir: 'left' | 'right' | 'up', strong: boolean, blame?: Blame): Record<string, number> | undefined {
  const L = Q().learning;
  if (!g.themeKeys.length) return undefined;
  let step = 0;
  if (dir === 'left' && blame === 'quality') step = strong ? L.strongRaise : L.raise;
  else if (dir === 'right' && g.quality < g.bar) step = -L.lower;
  if (!step) return undefined;
  const bars = { ...(deck.qualityBars || {}) };
  for (const k of g.themeKeys) bars[k] = Math.max(-L.maxLower, Math.min(L.maxRaise, (bars[k] || 0) + step));
  return bars;
}

/* ---------- Words for "Why this card" ---------- */

const jobLabel = (job?: string) => {
  if (!job) return '';
  const [kind, v] = job.split(':');
  if (kind === 'theme') return themeLabel(v);
  if (kind === 'role') return tuning.roles.find((r) => r.key === v)?.label.replace(/s$/, '') ?? v;
  if (kind === 'sub') return v.charAt(0).toUpperCase() + v.slice(1);
  return v;
};
export const keyLabel = (k?: string) => {
  if (!k) return '';
  if (isThemeKey(k)) return themeLabel(k);
  const [kind, v] = k.split(':');
  if (kind === 'sub') return v.charAt(0).toUpperCase() + v.slice(1);
  return (v || k).replace(/^synergy-/, '').replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

/** One plain sentence per grade. */
export function gradeWords(card: Card, g: Grades): { quality: string; fit: string } {
  const pct = (x?: number) => `${Math.round((x ?? 0) * 100)}%`;
  const does = g.strength ? strengthWords(card, g.strength) + '. ' : '';
  let q = g.popWhy === 'commander' ? `In ${pct(g.inclusion)} of this commander's decks`
    : g.popWhy === 'theme' ? `In ${pct(g.inclusion)} of decks built on this theme`
      : g.popWhy === 'favorites' ? `In ${pct(g.inclusion)} of your favorite decks`
        : card.edhrecRank ? (card.edhrecRank <= 1000 ? `Widely played (EDHREC #${card.edhrecRank.toLocaleString('en-US')})` : card.edhrecRank <= 6000 ? `Fairly well played (EDHREC #${card.edhrecRank.toLocaleString('en-US')})` : `Rarely played (EDHREC #${card.edhrecRank.toLocaleString('en-US')})`)
          : 'Too new to have play data';
  if (g.rel !== undefined && g.peerJob) {
    const mv = Math.round(card.mv);
    const job = jobLabel(g.peerJob);
    if (g.rel >= 0.8) q += `. One of the best ${mv}-mana ${job} cards here`;
    else if (g.rel <= 0.25) q += `. Weaker than most ${mv}-mana ${job} cards here`;
  }
  if (card.gameChanger) q += ' (Game Changer)';
  q = does + q;
  const themeWords = (lvl: FitLevel | undefined, t: string) =>
    lvl === 'payoff' ? `A real ${t} card`
      : lvl === 'enabler' ? `Helps your ${t} cards happen`
        : lvl === 'leans' ? `Built around ${t}`
          : lvl === 'touches' ? `Touches on ${t}, but it's not what the card is about`
            : lvl === 'once' ? `Only a passing nod to ${t}`
              : lvl === 'tribe' ? `Cares about ${t}s`
                : lvl === 'body' ? `Is a ${t}, but doesn't care about ${t}s`
                  : lvl === 'tag' ? `Shares ${t} with your vision`
                    : undefined;
  let f: string;
  if (g.fit === undefined) f = 'No themes picked yet';
  else {
    const own = themeWords(g.fitLevel, keyLabel(g.fitKey));
    if (own) f = own;
    else {
      // Fit came from outside your themes: say where, then how it sits with your themes.
      f = g.fitLevel === 'page' ? 'Popular in builds on your theme'
        : g.fitLevel === 'synergy' ? 'High synergy with your commander'
          : g.fitLevel === 'similar' ? (g.similarTo ? `Like your 🎯 ${g.similarTo}` : 'Like your 🎯 card')
            : g.fitLevel === 'concept' ? 'Fits your concept'
              : 'Off your themes';
      if (g.fitLevel !== 'none') {
        const side = g.themeFitKey ? themeWords(g.themeFitLevel, keyLabel(g.themeFitKey)) : undefined;
        f += side ? `. ${side}` : ", but it isn't on any of your themes";
      }
    }
  }
  return { quality: q, fit: f };
}
