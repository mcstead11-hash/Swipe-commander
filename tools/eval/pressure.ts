/**
 * Pressure test (runs in a browser on the live app's origin, like collect.ts):
 * end-to-end builds for many commanders with the app's real sources and engine.
 * For each config: gather the pool exactly like openDeck, run 3 signpost rounds
 * with a goal-following player, swipe the main feed with a simple player model,
 * then Finish my deck. Measures legality, roles, curve, goal fit, overlap with
 * the EDHREC average deck, bracket status and speed.
 */
import { sources } from '../../src/sources';
import { getCards, search, identityQuery, cached, norm, fitsIdentity, isBasic } from '../../src/data/cards';
import { tagPool, membersOf } from '../../src/engine/otags';
import { bumpOtagVersion, momentum } from '../../src/engine/steer';
import { rank, pickFeed, deckFeatureCounts, spiceOf } from '../../src/engine/score';
import { staplePhase } from '../../src/engine/phase';
import { swipeDeck } from '../../src/engine/swipe';
import { deckStats, targets, bracketStatus, bracketFlags, deckNotes } from '../../src/engine/stats';
import { planFinish, applyAdds } from '../../src/engine/finish';
import { findCombos, type Combo } from '../../src/sources/spellbook';
import { relevantCombos, comboPieces } from '../../src/engine/combos';
import { nextRound, rejectedFeatures, themeOptions, defaultThemesOn, hitsGoal, type DirectionRound } from '../../src/engine/direction';
import { goalVision } from '../../src/engine/goal';
import { rolesOf, otagsOf } from '../../src/engine/roles';
import { analyze } from '../../src/engine/analytics';
import { companionBlock } from '../../src/engine/companion';
import { edhrecSlug } from '../../src/sources/edhrec';
import { tuning } from '../../src/config/tuning';
import { biggestGap } from '../../src/engine/balance';
import type { Baseline, Card, Color, Deck, Settings } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';

export interface Config { commanders: string[]; goal?: string; noneOfThese?: boolean; bracket?: number; spice?: number; companion?: string; budgetCard?: number; budgetDeck?: number; comboMode?: 'off' | 'flag' | 'seek' }

const baseline: Baseline = { deckCount: 0, roles: {}, curve: [...tuning.defaults.curve], lands: tuning.defaults.lands, cardFrequency: {} };
const settings0: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}
const now = () => performance.now();

interface World { deck: Deck; pool: Map<string, Candidate>; poolCards: Card[]; landCards: Card[]; identity: Color[]; commanders: Card[]; avg: string[]; gatherMs: number; tagMs: number; errors: string[] }

async function mergeInto(w: World, cands: Candidate[]) {
  for (const c of cands) {
    const prev = w.pool.get(c.name);
    if (!prev) { w.pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] }); continue; }
    for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
  }
  const db = await getCards(cands.map((c) => c.name));
  const have = new Set(w.poolCards.map((c) => c.name)), haveL = new Set(w.landCards.map((c) => c.name));
  for (const c of db.values()) {
    if (!c.identity.every((x) => w.identity.includes(x))) continue;
    if (c.isLand) { if (!haveL.has(c.name)) { haveL.add(c.name); w.landCards.push(c); } }
    else if (!have.has(c.name)) { have.add(c.name); w.poolCards.push(c); }
  }
}

/** EDHREC average deck for the commander(s), as card names (empty if missing). */
async function averageDeck(names: string[]): Promise<string[]> {
  try {
    const r = await fetch(`https://json.edhrec.com/pages/average-decks/${edhrecSlug(names)}.json`);
    if (!r.ok) return [];
    const j = await r.json();
    if (Array.isArray(j.deck)) return j.deck.map((l: string) => l.replace(/^\d+\s+/, '').trim());
    const lists = j.container?.json_dict?.cardlists || [];
    return lists.flatMap((l: { cardviews?: { name: string }[] }) => (l.cardviews || []).map((c) => c.name));
  } catch { return []; }
}

export async function openWorld(cfg: Config): Promise<World> {
  const errors: string[] = [];
  const t0 = now();
  const db = await getCards([...cfg.commanders, ...(cfg.companion ? [cfg.companion] : [])]);
  const commanders = cfg.commanders.map((n) => db.get(norm(n))).filter((c): c is Card => !!c);
  if (commanders.length !== cfg.commanders.length) errors.push('commander not found');
  const identity = [...new Set(commanders.flatMap((c) => c.identity))] as Color[];
  const deck: Deck = {
    id: 'p-' + cfg.commanders.join('+'), name: 'pressure', commanders: commanders.map((c) => c.name), companion: cfg.companion, bracket: cfg.bracket ?? 3,
    spice: cfg.spice, comboMode: cfg.comboMode, budgetCard: cfg.budgetCard, budgetDeck: cfg.budgetDeck, theme: '', cards: [], skipped: [], history: [], affinity: {},
    mode: 'build', createdAt: 0, updatedAt: 0, vision: { picks: [], features: [], goal: cfg.goal, goalFeatures: [] },
  };
  const w: World = { deck, pool: new Map(), poolCards: [], landCards: [], identity, commanders, avg: [], gatherMs: 0, tagMs: 0, errors };
  const ctx = () => ({ deck: w.deck, commanders, identity, baseline, settings: settings0, favorites: [] });
  const results = await Promise.all(sources.map(async (s) => { try { return await s.gather(ctx()); } catch (e) { errors.push('source ' + s.id + ': ' + e); return []; } }));
  await mergeInto(w, results.flat());
  const lands = await search(`t:land -t:basic id<=${identityQuery(identity)} f:commander`, 2).catch(() => []);
  await mergeInto(w, lands.map((c) => ({ name: c.name, signals: { 'scryfall.popularity': c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0 }, reasons: [] })));
  await getCards(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes']);
  w.gatherMs = now() - t0;
  const t1 = now();
  await tagPool(identityQuery(identity));
  bumpOtagVersion();
  w.tagMs = now() - t1;
  w.avg = await averageDeck(w.deck.commanders);
  if (w.avg.length) await getCards(w.avg);
  return w;
}

/** Signposts: 3 rounds; the player ticks every option that hits the goal, else "None of these" (no goal: picks the top option). */
function signposts(w: World, r: () => number, noneOfThese = false) {
  const gv = goalVision(w.deck.vision?.goal || '', w.poolCards);
  const seed = gv.goalFeatures;
  const shown = new Set<string>();
  const picks: Card[] = [];
  const log: DirectionRound[] = [];
  let goalInR1 = false, goalShown = 0;
  for (let i = 0; i < tuning.direction.rounds; i++) {
    const opts = nextRound(w.poolCards, w.pool, picks, shown, w.deck, new Set(), r, seed, rejectedFeatures(log));
    opts.forEach((c) => shown.add(c.name));
    const hits = noneOfThese ? [] : seed.length ? opts.filter((c) => hitsGoal(c, seed)) : opts.slice(0, 1);
    if (seed.length && hits.length) { goalShown += hits.length; if (i === 0) goalInR1 = true; }
    picks.push(...hits);
    log.push({ shown: opts, picks: hits });
  }
  const opts = themeOptions(seed, picks, w.commanders);
  const on = defaultThemesOn(opts);
  const off = new Set(opts.filter((o) => !on.has(o.key)).flatMap((o) => o.features));
  w.deck = { ...w.deck, vision: {
    picks: picks.map((p) => p.name), features: opts.filter((o) => on.has(o.key)).flatMap((o) => o.features), perfect: [], starred: opts.filter((o) => on.has(o.key) && o.starred).flatMap((o) => o.features),
    ...gv, goalFeatures: gv.goalFeatures.filter((f) => !off.has(f)), offThemes: off.size ? [...off] : undefined,
    passed: [...shown].filter((n) => !picks.some((p) => p.name === n)), passedAt: 0,
  } };
  return { goalFeatures: gv.goalFeatures, goalInR1, goalShown, chips: opts.filter((o) => on.has(o.key)).map((o) => o.label), roundsShown: log.map((l) => l.shown.length) };
}

function recent(deck: Deck): string[][] {
  const out: string[][] = [];
  for (let i = deck.history.length - 1; i >= 0 && out.length < tuning.feed.recentWindow; i--) {
    const a = deck.history[i];
    if (a.kind === 'swipe' || a.kind === 'add') out.push(a.features);
  }
  return out;
}

export interface SwipeLog { name: string; liked: boolean; goal: boolean; vision: boolean; incl: number; syn: number; flagged: boolean; inAvg: boolean; rankMs: number; poolSize: number; staple: boolean }

/**
 * The player: takes on-goal cards (90%), strong EDHREC cards (60%), decent ones (25%),
 * anything else 8%. Skips cards the app flags as bracket-breaking.
 */
function swipeUntil(w: World, r: () => number, maxSwipes: number, wantSpells: number, combos: { included: Combo[]; almost: Combo[] }) {
  const log: SwipeLog[] = [];
  const goal = w.deck.vision?.goalFeatures || [];
  const visionF = w.deck.vision?.features || [];
  const avg = new Set(w.avg);
  const pulled = new Set<string>();
  let settings = settings0;
  for (let i = 0; i < maxSwipes; i++) {
    const deck = w.deck;
    const stats = deckStats(deck);
    if (stats.nonland.length >= wantSpells) break;
    const t = now();
    const ctx = { deck, stats, baseline, settings, phase: staplePhase(deck, w.pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent(deck), comboMap: comboPieces(combos.almost, deck) };
    const m = momentum(deck, w.poolCards) ?? null;
    const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: m }, w.identity);
    const sp = spiceOf(deck);
    const gapRole = (ctx.phase ?? 0) > 0 ? biggestGap(stats, baseline, w.identity, deck)?.role : undefined;
    const next = pickFeed(ranked, deck, m, r, sp.explore, sp.exploreDepth, gapRole);
    const rankMs = now() - t;
    if (!next) break;
    const c = next.card;
    const sig = w.pool.get(c.name)?.signals || {};
    const incl = sig['edhrec.inclusion'] ?? 0, syn = sig['edhrec.synergy'] ?? 0;
    const g = goal.length > 0 && hitsGoal(c, goal);
    const v = !goal.length && visionF.length > 0 && hitsGoal(c, visionF); // no goal: the player wants the themes they picked in signposts
    const status = bracketStatus(deck, stats, combos.included);
    const flagged = bracketFlags(c, deck, stats, status, combos.almost).length > 0;
    const p = flagged ? 0 : g || v ? 0.9 : incl >= 0.3 || syn >= 0.25 ? 0.6 : incl >= 0.12 ? 0.25 : 0.08;
    const liked = r() < p;
    log.push({ name: c.name, liked, goal: g, vision: v, incl, syn, flagged, inAvg: avg.has(c.name), rankMs, poolSize: w.poolCards.length, staple: !!next.signals.staple });
    w.deck = swipeDeck(deck, settings, c.name, liked ? 'right' : 'left').deck;
    if (liked) {
      const extra = otagsOf(c).filter((t2) => !pulled.has(t2) && (pulled.add(t2), true)).flatMap(membersOf);
      if (extra.length) {
        for (const n of extra) if (!w.pool.has(n)) w.pool.set(n, { name: n, signals: {}, reasons: [] });
        for (const n of extra) { const cc = cached(n); if (cc && !cc.isLand && cc.identity.every((x) => w.identity.includes(x)) && !w.poolCards.includes(cc)) w.poolCards.push(cc); }
      }
    }
  }
  return log;
}

/** Everything we check on a finished deck. */
function evaluate(w: World, deck: Deck, combos: Combo[]) {
  const stats = deckStats(deck);
  const main = deck.cards.filter((c) => c.board === 'main');
  const dupes = main.filter((c) => c.qty > 1 && !isBasic(c.name)).map((c) => c.name);
  const names = main.map((c) => c.name);
  const dupNames = names.filter((n, i) => names.indexOf(n) !== i);
  const offColor = main.filter((c) => { const k = cached(c.name); return k && !fitsIdentity(k, w.identity); }).map((c) => c.name);
  const illegal = main.filter((c) => { const k = cached(c.name); return k && !k.legalCommander; }).map((c) => c.name);
  const missing = main.filter((c) => !cached(c.name)).map((c) => c.name);
  const companionBreaks = deck.companion ? main.filter((c) => { const k = cached(c.name); return k && companionBlock(k, deck.companion, []); }).map((c) => c.name) : [];
  const budgetBreaks = deck.budgetCard ? main.filter((c) => (cached(c.name)?.priceUsd ?? 0) > deck.budgetCard!).map((c) => c.name) : [];
  const status = bracketStatus(deck, stats, combos);
  const t = targets(baseline);
  const goal = deck.vision?.goalFeatures || [];
  const spells = stats.nonland.filter((c) => !deck.commanders.includes(c.name));
  const goalShare = goal.length ? spells.filter((c) => hitsGoal(c, goal)).length / Math.max(1, spells.length) : null;
  const avgSet = new Set(w.avg);
  const nonbasic = main.filter((c) => !isBasic(c.name));
  const overlap = w.avg.length ? nonbasic.filter((c) => avgSet.has(c.name)).length / Math.max(1, nonbasic.length) : null;
  const a = analyze(deck, baseline, w.identity, stats);
  const notes = deckNotes(stats, baseline);
  const basics = main.filter((c) => isBasic(c.name)).reduce((s, c) => s + c.qty, 0);
  return {
    size: stats.size, dupes: [...dupes, ...dupNames], offColor, illegal, missing, companionBreaks, budgetBreaks,
    bracketOk: status.within, bracketProblems: status.problems,
    lands: +stats.lands.toFixed(1), realLands: stats.realLands, basics, mdfcs: stats.mdfcs, avgMv: +stats.avgMv.toFixed(2), curve: stats.curve,
    roles: stats.roles, roleTargets: t.roles,
    lightRoles: a.roles.filter((r) => r.level === 'light').map((r) => r.key), heavyRoles: a.roles.filter((r) => r.level === 'heavy').map((r) => r.key),
    notes, lowColors: a.colors.filter((c) => c.low).map((c) => c.color),
    goalShare, overlap, price: Math.round(stats.price), gameChangers: stats.gameChangers.length, tutors: stats.tutors.length,
    themes: a.themes.slice(0, 4).map((t2) => `${t2.label} ${t2.count}`),
  };
}

/** The EDHREC average deck, judged with the app's own analysis (for comparison). */
function evaluateAvg(w: World) {
  if (!w.avg.length) return null;
  const counts = new Map<string, number>();
  for (const n of w.avg) counts.set(n, (counts.get(n) || 0) + 1);
  const deck: Deck = { ...w.deck, cards: [...counts].filter(([n]) => !w.deck.commanders.includes(n)).map(([name, qty]) => ({ name, qty, board: 'main', addedBy: 'import' })) };
  const e = evaluate(w, deck, []);
  return { size: e.size, lands: e.lands, avgMv: e.avgMv, roles: e.roles, goalShare: e.goalShare, price: e.price, gameChangers: e.gameChangers, lightRoles: e.lightRoles, missing: e.missing.length };
}

async function finish(w: World, deck: Deck) {
  const combos = await findCombos(deck.commanders, deck.cards.filter((c) => c.board === 'main').map((c) => c.name)).catch(() => ({ included: [], almost: [] }));
  const t = now();
  const plan = planFinish({ deck, baseline, settings: settings0, pool: w.pool, poolCards: w.poolCards, landCards: w.landCards, identity: w.identity, combos });
  const ms = now() - t;
  const done = { ...deck, cards: applyAdds(deck.cards, plan.adds) };
  const after = await findCombos(done.commanders, done.cards.filter((c) => c.board === 'main').map((c) => c.name)).catch(() => ({ included: [], almost: [] }));
  const infinite2 = relevantCombos(after.included).filter((c) => c.cards.length === 2).map((c) => c.cards.join(' + '));
  return { deck: done, ms, spellsWanted: plan.spellsWanted, landsWanted: plan.landsWanted, added: plan.adds.reduce((s, a) => s + a.qty, 0), eval: evaluate(w, done, after.included), combosIncluded: relevantCombos(after.included).length, infinite2 };
}

export async function pressure(cfg: Config, seed = 1) {
  const r = rng(seed);
  const w = await openWorld(cfg);
  if (!w.commanders.length) return { cfg, errors: w.errors };
  const sign = signposts(w, r, cfg.noneOfThese);
  const afterSign = w.deck;
  const poolAtStart = { spells: w.poolCards.length, lands: w.landCards.length, candidates: w.pool.size };
  // A: Finish straight after signposts (zero swipes).
  const instant = await finish(w, afterSign);
  // B: swipe until ~63 spells (or 260 swipes), then finish.
  const combos0 = { included: [] as Combo[], almost: [] as Combo[] };
  const wantSpells = 100 - Math.ceil(tuning.defaults.lands) - w.deck.commanders.length;
  const log = swipeUntil(w, r, 260, wantSpells, combos0);
  const built = await finish(w, w.deck);
  const accepted = log.filter((x) => x.liked);
  const at = (n: number) => { let k = 0; for (let i = 0; i < log.length; i++) if (log[i].liked && ++k >= n) return i + 1; return null; };
  const first = log.slice(0, 50);
  const share = (xs: SwipeLog[], f: (x: SwipeLog) => boolean) => +(xs.filter(f).length / Math.max(1, xs.length)).toFixed(2);
  const defensible = (x: SwipeLog) => x.goal || x.vision || x.incl >= 0.1 || x.syn >= 0.15 || x.inAvg;
  const ms = log.map((x) => x.rankMs).sort((a, b) => a - b);
  return {
    cfg, errors: w.errors, gatherMs: Math.round(w.gatherMs), tagMs: Math.round(w.tagMs), avgDeckCards: w.avg.length, poolAtStart, poolAtEnd: w.poolCards.length,
    signposts: sign,
    swipes: {
      total: log.length, accepted: accepted.length, acceptRate: share(log, (x) => x.liked),
      to20: at(20), to40: at(40), toFull: at(wantSpells),
      first50: { goal: share(first, (x) => x.goal), vision: share(first, (x) => x.vision), edhrec: share(first, (x) => x.incl >= 0.1 || x.syn >= 0.15 || x.inAvg), defensible: share(first, defensible), inAvg: share(first, (x) => x.inAvg), flagged: share(first, (x) => x.flagged), lowSignal: share(first, (x) => !defensible(x)) },
      all: { goal: share(log, (x) => x.goal), defensible: share(log, defensible), inAvg: share(log, (x) => x.inAvg) },
      rankMsMedian: +(ms[Math.floor(ms.length / 2)] || 0).toFixed(1), rankMsP95: +(ms[Math.floor(ms.length * 0.95)] || 0).toFixed(1),
      firstTen: log.slice(0, 10).map((x) => x.name),
    },
    instant: { ms: Math.round(instant.ms), added: instant.added, ...instant.eval, combos: instant.combosIncluded, infinite2: instant.infinite2 },
    built: { ms: Math.round(built.ms), added: built.added, ...built.eval, combos: built.combosIncluded, infinite2: built.infinite2 },
    avg: evaluateAvg(w),
  };
}

export const CONFIGS: Config[] = [
  { commanders: ['Tatyova, Benthic Druid'], goal: 'landfall, bounce my lands back to hand' },
  { commanders: ['Teysa Karlov'], goal: 'aristocrats: sacrifice tokens and drain everyone' },
  { commanders: ['Zedruu the Greathearted'], goal: 'give my opponents bad permanents', bracket: 2 },
  { commanders: ["Atraxa, Praetors' Voice"], goal: 'proliferate superfriends', bracket: 4 },
  { commanders: ['Krenko, Mob Boss'], goal: 'goblins go wide' },
  { commanders: ['Talrand, Sky Summoner'], goal: 'spellslinger, cast lots of instants and sorceries' },
  { commanders: ["K'rrik, Son of Yawgmoth"], goal: 'pay life for value, black devotion' },
  { commanders: ["Light-Paws, Emperor's Voice"], goal: 'auras voltron' },
  { commanders: ['Ezuri, Renegade Leader'], goal: 'elf tribal' },
  { commanders: ['Kenrith, the Returned King'] },
  { commanders: ['Karn, Legacy Reforged'], goal: 'big artifacts' },
  { commanders: ['Thrasios, Triton Hero', 'Tymna the Weaver'], bracket: 4 },
  { commanders: ['Rograkh, Son of Rohgahh', 'Silas Renn, Seeker Adept'], goal: 'artifacts recursion' },
  { commanders: ['Wilson, Refined Grizzly', 'Raised by Giants'], goal: 'voltron one big creature' },
  { commanders: ["Abdel Adrian, Gorion's Ward", 'Candlekeep Sage'], goal: 'blink creatures for ETB value' },
  { commanders: ['The Thirteenth Doctor', 'Yasmin Khan'], goal: 'time counters, suspend' },
  { commanders: ['Edgar Markov'], goal: 'vampires', companion: 'Lurrus of the Dream-Den' },
  { commanders: ['Rhys the Redeemed'], goal: 'tokens', companion: 'Kaheera, the Orphanguard' },
  { commanders: ["Sythis, Harvest's Hand"], goal: 'enchantress', bracket: 2 },
  { commanders: ['Meren of Clan Nel Toth'], goal: 'sacrifice creatures and reanimate them' },
  { commanders: ['Muldrotha, the Gravetide'], goal: 'self mill and play from graveyard' },
  { commanders: ['Lathril, Blade of the Elves'], goal: 'elves tokens drain' },
  { commanders: ['The Ur-Dragon'], goal: 'dragons', bracket: 4 },
  { commanders: ["Yuriko, the Tiger's Shadow"], goal: 'ninjas' },
  { commanders: ['Prosper, Tome-Bound'], goal: 'exile cards and play them, treasure' },
  { commanders: ['Niv-Mizzet, Parun'], goal: 'draw cards to ping opponents, wheels' },
  { commanders: ["Gishath, Sun's Avatar"], goal: 'dinosaurs' },
  { commanders: ['Ghave, Guru of Spores'], goal: '+1/+1 counters and tokens' },
  { commanders: ['Kinnan, Bonder Prodigy'], goal: 'infinite mana combo', bracket: 5, comboMode: 'seek', spice: 1 },
  { commanders: ['Edric, Spymaster of Trest'], goal: 'evasive creatures draw', bracket: 2, budgetCard: 2 },
  { commanders: ['Chulane, Teller of Tales'], budgetDeck: 150 },
  { commanders: ['Lord Windgrace'], goal: 'lands in graveyard', spice: 4 },
  { commanders: ['Sliver Gravemother'], goal: 'slivers' },
  { commanders: ['Kozilek, the Great Distortion'], goal: 'eldrazi ramp', spice: 5 },
];

/** Run every config in sequence; results land on window.__pressure as they finish. */
export async function runAll(cfgs: Config[] = CONFIGS, from = 0) {
  const g = globalThis as unknown as { __pressure: { done: number; total: number; results: unknown[]; current?: string; error?: string } };
  g.__pressure ??= { done: 0, total: cfgs.length, results: [] };
  g.__pressure.total = cfgs.length;
  for (let i = from; i < cfgs.length; i++) {
    g.__pressure.current = cfgs[i].commanders.join(' + ');
    try { g.__pressure.results[i] = await pressure(cfgs[i], i + 1); } catch (e) { g.__pressure.results[i] = { cfg: cfgs[i], crash: String(e), stack: (e as Error)?.stack?.slice(0, 600) }; }
    g.__pressure.done = i + 1;
  }
  g.__pressure.current = undefined;
  return g.__pressure;
}
export { tuning };

/** Upgrade mode on the EDHREC average deck (as if imported): pairs per goal, legality, role match, savings. */
import { upgradePairs } from '../../src/engine/upgrade';
export async function upgradeCheck(cfg: Config) {
  const w = await openWorld(cfg);
  if (!w.avg.length) return { cfg, error: 'no average deck' };
  const counts = new Map<string, number>();
  for (const n of w.avg) if (!w.deck.commanders.includes(n)) counts.set(n, (counts.get(n) || 0) + 1);
  const deck: Deck = { ...w.deck, mode: 'upgrade', cards: [...counts].map(([name, qty]) => ({ name, qty, board: 'main', addedBy: 'import' })) };
  const out: Record<string, unknown> = { cfg: cfg.commanders.join(' + '), deckSize: deckStats(deck).size };
  for (const goal of ['powerUp', 'powerDown', 'budget', 'custom']) {
    const d = goal === 'custom' ? { ...deck, vision: { ...deck.vision!, ...goalVision(cfg.goal || 'more removal', w.poolCards) } } : deck;
    const stats = deckStats(d);
    const ctx = { deck: d, stats, baseline, settings: settings0, deckFeatures: deckFeatureCounts(d, cached) };
    const t = now();
    const pairs = upgradePairs(goal, w.pool, w.poolCards, ctx, w.identity, new Set());
    const ms = now() - t;
    const bad = pairs.filter((p) => !fitsIdentity(p.add.card, w.identity) || d.cards.some((c) => c.name === p.add.card.name));
    const roleMatch = pairs.filter((p) => { const r = rolesOf(p.cut.card); return !r.length || p.add.roles.some((x) => r.includes(x)); }).length;
    const saved = pairs.reduce((s, p) => s + ((p.cut.card.priceUsd ?? 0) - (p.add.card.priceUsd ?? 0)), 0);
    const gcIn = pairs.filter((p) => p.add.card.gameChanger).length, gcOut = pairs.filter((p) => p.cut.card.gameChanger).length;
    out[goal] = { pairs: pairs.length, ms: Math.round(ms), bad: bad.length, roleMatch, saved: Math.round(saved), gcIn, gcOut, sample: pairs.slice(0, 4).map((p) => `${p.cut.card.name} -> ${p.add.card.name}`) };
  }
  return out;
}

/** Speed and storage: a long session (every card taken until 99, then keep skipping) on one commander. */
export async function perfProbe(cfg: Config, swipes = 300) {
  const w = await openWorld(cfg);
  const r = rng(7);
  const samples: { i: number; pool: number; ms: number }[] = [];
  let settings = settings0;
  const pulled = new Set<string>();
  for (let i = 0; i < swipes; i++) {
    const deck = w.deck;
    const t = now();
    const stats = deckStats(deck);
    const ctx = { deck, stats, baseline, settings, phase: staplePhase(deck, w.pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent(deck) };
    const m = momentum(deck, w.poolCards) ?? null;
    const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: m }, w.identity);
    const next = pickFeed(ranked, deck, m, r);
    const ms = now() - t;
    if (i % 20 === 0) samples.push({ i, pool: w.poolCards.length, ms: Math.round(ms) });
    if (!next) break;
    const like = stats.size < 64 && r() < 0.7;
    ({ deck: w.deck, settings } = swipeDeck(deck, settings, next.card.name, like ? 'right' : 'left'));
    if (like) for (const n of otagsOf(next.card).filter((t2) => !pulled.has(t2) && (pulled.add(t2), true)).flatMap(membersOf)) {
      const cc = cached(n); if (cc && !cc.isLand && cc.identity.every((x) => w.identity.includes(x)) && !w.pool.has(n)) { w.pool.set(n, { name: n, signals: {}, reasons: [] }); w.poolCards.push(cc); }
    }
  }
  const json = JSON.stringify(w.deck);
  const t = now(); for (let k = 0; k < 20; k++) JSON.stringify(Array(1).fill(w.deck)); const ser = (now() - t) / 20;
  return { cfg: cfg.commanders.join(' + '), samples, deckBytes: json.length, historyLen: w.deck.history.length, skipped: w.deck.skipped.length, serializeMs: +ser.toFixed(2) };
}

/** No-goal diagnosis: open, signposts, then the first `n` feed cards with their signals and source signals. */
export async function feedProbe(cfg: Config, n = 30, seed = 1) {
  const r = rng(seed);
  const w = await openWorld(cfg);
  const sign = signposts(w, r, cfg.noneOfThese);
  const combos0 = { included: [] as Combo[], almost: [] as Combo[] };
  const log = swipeUntil(w, r, n, 999, combos0);
  const withEdh = w.poolCards.filter((c) => (w.pool.get(c.name)?.signals['edhrec.inclusion'] ?? 0) > 0).length;
  const stats = deckStats(w.deck);
  const ctx = { deck: w.deck, stats, baseline, settings: settings0, phase: staplePhase(w.deck, w.pool), deckFeatures: deckFeatureCounts(w.deck, cached), recent: recent(w.deck), comboMap: new Map() };
  const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: momentum(w.deck, w.poolCards) ?? null }, w.identity);
  const top = ranked.slice(0, 15).map((x) => ({ name: x.card.name, score: +x.score.toFixed(2), sig: Object.fromEntries(Object.entries(x.signals).map(([k, v]) => [k, +(+v).toFixed(2)])), src: w.pool.get(x.card.name)?.signals }));
  return { sign, vision: w.deck.vision?.features, pool: w.poolCards.length, withEdh, avg: w.avg.length, log: log.map((x) => `${x.liked ? '+' : '-'} ${x.name} i${x.incl.toFixed(2)} s${x.syn.toFixed(2)}${x.inAvg ? ' AVG' : ''}`), top };
}
