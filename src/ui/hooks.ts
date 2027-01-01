import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useStore, useDeck } from '../state/store';
import { deckStats, bracketStatus, bracketFlags, type DeckStats } from '../engine/stats';
import { rankSteps, finish, pickFeed, spiceOf, spiceLevel, deckFeatureCounts, excluded, scoreCard, type Scored, type PickWhy } from '../engine/score';
import { cached, isBasic } from '../data/cards';
import type { Card, Deck, Baseline, Settings } from '../data/types';
import type { Candidate } from '../sources/types';
import type { Combo } from '../sources/spellbook';
import { rolesOf, featuresOf } from '../engine/roles';
import { hasType } from '../engine/analytics';
import { peerIndex } from '../engine/quality';
import { tuning } from '../config/tuning';
import { staplePhase } from '../engine/phase';
import { feedStaplesCapped } from '../engine/finish';
import { comboPieces, comboBadge } from '../engine/combos';
import { featureRarity, momentum, sideTheme, promptAllowed } from '../engine/steer';
import { biggestGap } from '../engine/balance';
import { landShare, pickLandSlot, onThemeLand, varietyLand } from '../engine/landFeed';
import { maybeShare, maybeCandidates } from '../engine/maybeFeed';
import { listedCards, listTurn, startedFrom } from '../engine/listFeed';
import { resurfaceAllowed } from '../engine/resurface';
import type { Color } from '../data/types';
import { Reranker } from './rerank';

export function useStats(): { deck: Deck | undefined; stats: DeckStats | null } {
  const deck = useDeck();
  const poolVersion = useStore((s) => s.poolVersion);
  const stats = useMemo(() => (deck ? deckStats(deck) : null), [deck, poolVersion]);
  return { deck, stats };
}

function seeded(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}

/** Features of the last few cards you were shown (swiped either way or added). */
function recentFeatures(deck: Deck): string[][] {
  const out: string[][] = [];
  for (let i = deck.history.length - 1; i >= 0 && out.length < tuning.feed.recentWindow; i--) {
    const a = deck.history[i];
    if (a.kind === 'swipe' || (a.kind === 'add' && !a.quiet)) out.push(a.features);
  }
  return out;
}

/** type = the main feed's spells narrowed to one card type (Stats > Card Types). */
export type FeedFilter = { kind: 'main' } | { kind: 'role'; role: string } | { kind: 'type'; type: string } | { kind: 'lands' };

/**
 * Keeps the card on screen fixed until it's acted on, with a small buffer of
 * cards locked in behind it (tuning.feed.buffer), so the next card is ready
 * the moment you swipe, whatever you chose. Background loads and re-ranking
 * only change what comes after the buffer. A stack so undo brings back the
 * card you just swiped.
 *
 * Buffer cards picked from an up-to-date ranking stay locked. One picked
 * from a ranking that hadn't caught up with your last swipe yet is re-picked
 * once the fresh ranking lands, so steering is felt one card later at most.
 */
export interface QueueEntry { name: string; fresh: boolean }
export interface Pin { key: string; stack: string[]; len: number; queue: QueueEntry[]; last?: unknown }
export const newPin = (): Pin => ({ key: '', stack: [], len: 0, queue: [] });

export interface QueueArgs {
  key: string;
  histLen: number;
  /** Still eligible for this feed given the deck as it is now (not in the deck, not skipped...). */
  valid: (name: string) => boolean;
  /** The feed's pick, avoiding `taken`. `offset`: how many cards ahead of the one on screen.
   *  `before`: the cards lined up ahead of this spot (on screen, then the buffer), oldest first. */
  pick: (taken: Set<string>, offset: number, before: string[]) => string | undefined;
  /** The ranking reflects every swipe so far. */
  fresh: boolean;
  buffer: number;
  saved?: string;
  /** The deck's newest history entry and the card it acted on. When a new entry acts on the card on screen, the
   *  feed moves on even if that card is still "valid" (a card you just sent to the Maybe pile is valid again as a
   *  Maybe card near the end). The entry itself is compared, since history is capped and its length stops growing. */
  acted?: { entry: unknown; name?: string };
}

/** Returns the name on screen and the buffered names after it. Mutates `pin`. */
/** The deck's newest history entry and the card it acted on, if any. */
function actedOn(deck: Deck): QueueArgs['acted'] {
  const last = deck.history[deck.history.length - 1] as { name?: string; inName?: string } | undefined;
  return last ? { entry: last, name: last.name ?? last.inName } : undefined;
}

export function feedQueue(pin: Pin, a: QueueArgs): { current?: string; queue: string[] } {
  if (pin.key !== a.key) { pin.key = a.key; pin.stack = a.saved ? [a.saved] : []; pin.len = a.histLen; pin.queue = []; pin.last = a.acted?.entry; }
  // Undo: the card you just swiped comes back, and the one that was showing goes back to the front of the buffer.
  if (a.histLen < pin.len && pin.stack.length > 1 && a.valid(pin.stack[pin.stack.length - 2])) {
    const was = pin.stack.pop()!;
    if (a.valid(was)) pin.queue = [{ name: was, fresh: true }, ...pin.queue.filter((q) => q.name !== was)];
  }
  const newEntry = !!a.acted && a.acted.entry !== pin.last && a.histLen >= pin.len;
  if (a.acted) pin.last = a.acted.entry;
  pin.len = a.histLen;
  const top = pin.stack[pin.stack.length - 1];
  const actedOn = newEntry && !!top && top === a.acted!.name;
  pin.queue = pin.queue.filter((q) => a.valid(q.name)).slice(0, Math.max(a.buffer, 1));
  if (!top || actedOn || !a.valid(top)) {
    // Acted on (or nothing yet): the buffered card steps up, no re-rank needed.
    const taken = new Set([...pin.stack, ...pin.queue.map((q) => q.name)]);
    const next = pin.queue.shift()?.name ?? a.pick(taken, 0, []);
    if (next) pin.stack = [...pin.stack.slice(-49), next];
  }
  // Fresh ranking: re-pick buffer cards that were chosen before it caught up.
  if (a.fresh) pin.queue = pin.queue.filter((q) => q.fresh);
  while (pin.queue.length < a.buffer) {
    const taken = new Set([...pin.stack, ...pin.queue.map((q) => q.name)]);
    const cur = pin.stack[pin.stack.length - 1];
    const name = a.pick(taken, pin.queue.length + 1, [...(cur ? [cur] : []), ...pin.queue.map((q) => q.name)]);
    if (!name || !a.valid(name)) break;
    pin.queue.push({ name, fresh: a.fresh });
  }
  const current = pin.stack[pin.stack.length - 1];
  return { current: current && a.valid(current) ? current : undefined, queue: pin.queue.map((q) => q.name) };
}

interface RankInputs {
  filter: FeedFilter; deck: Deck; stats: DeckStats; pool: Map<string, Candidate>; poolCards: Card[]; landCards: Card[];
  baseline: Baseline; settings: Settings; identity: string[]; combos: { almost: Combo[] };
}
/** The heavy part: scores the whole pool. Runs off the swipe path, in slices (see useFeedInner). */
export function* computeRank({ filter, deck, stats, pool, poolCards, landCards, baseline, settings, identity, combos }: RankInputs, sliceMs = Infinity) {
  // New cards in the pool need their features worked out once (the slow part); do that in slices too.
  if (sliceMs < Infinity) {
    let t = performance.now();
    const all = filter.kind === 'lands' ? landCards : poolCards;
    for (let i = 0; i < all.length; i++) {
      featuresOf(all[i]);
      if ((i & 15) === 15 && performance.now() - t > sliceMs) { yield; t = performance.now(); }
    }
  }
  // A card-type feed is ranked just like the main one, only with the other types left out.
  const mainLike = filter.kind === 'main' || filter.kind === 'type';
  const usePhase = mainLike || (filter.kind === 'role' && tuning.phasing.applyInRoleFeeds);
  const ctx = { deck, stats, baseline, settings, phase: usePhase ? staplePhase(deck, pool) : undefined, deckFeatures: deckFeatureCounts(deck, cached), recent: recentFeatures(deck), comboMap: comboPieces(combos.almost, deck) };
  let cards: Card[] = filter.kind === 'lands' ? landCards : poolCards;
  if (filter.kind === 'role') cards = cards.filter((c) => rolesOf(c).includes(filter.role));
  if (filter.kind === 'type') cards = cards.filter((c) => hasType(c, filter.type));
  // Main and card-type feeds: past the spice share of off-theme staples, they drop in priority (same cap as Finish).
  const capped = mainLike && feedStaplesCapped(ctx, pool);
  // Steering, quality peers and goal rarity compare against the whole pool, so a card scores the same in both feeds.
  const wholePool = filter.kind === 'type' ? {
    peers: peerIndex(poolCards, pool),
    goalRarity: deck.vision?.goalFeatures?.length ? featureRarity(poolCards, tuning.goal.feed.rareShare, tuning.goal.feed.commonFloor) : undefined,
  } : {};
  const ctxM = { ...ctx, ...wholePool, stapleCapped: capped, momentum: momentum(deck, filter.kind === 'type' ? poolCards : cards) ?? null };
  let ranked: Scored[] = yield* rankSteps(cards, pool, ctxM, identity, sliceMs);
  // Resume on the saved undecided card even if this batch of candidates doesn't include it yet.
  const savedName = deck.pinned?.[feedKeyOf(filter)];
  const savedCard = savedName ? cached(savedName) : undefined;
  if (savedCard && !ranked.some((r) => r.card.name === savedName) && !excluded(savedCard, deck, stats, identity)) ranked = [scoreCard(savedCard, pool.get(savedName!), ctxM), ...ranked];
  // Once staples are phasing in, every few cards fills the role you're furthest behind on.
  const gapRole = mainLike && (ctx.phase ?? 0) > 0 ? biggestGap(stats, baseline, identity, deck)?.role : undefined;
  // Past ~45 cards the main feed mixes in nonbasic lands and MDFCs, more as the deck fills (tuning.landFeed).
  // Until spells are full, only on-theme lands (generic ones wait for the Lands tab).
  const land = filter.kind === 'main' ? landShare(deck, stats, identity) : { share: 0, nonbasicRoom: false, onThemeOnly: true };
  const lands: Scored[] = land.share > 0 && land.nonbasicRoom
    ? yield* rankSteps(landCards.filter((c) => !isBasic(c.name)), pool, { ...ctxM, momentum: null }, identity, sliceMs) : [];
  // Lands tab: spell // land cards come up now and then too (tuning.lands.mdfcTabShare), best-ranked first.
  const mdfcs: Scored[] = filter.kind === 'lands' && tuning.lands.mdfcTabShare > 0
    ? yield* rankSteps(poolCards.filter((c) => c.isMdfcLand), pool, ctxM, identity, sliceMs) : [];
  const byName = new Map(ranked.map((r) => [r.card.name, r]));
  for (const r of [...lands, ...mdfcs]) if (!byName.has(r.card.name)) byName.set(r.card.name, r);
  return { ranked, ctxM, gapRole, land, lands, mdfcs, byName };
}
type Ranking = ReturnType<typeof computeRank> extends Generator<void, infer R> ? R : never;

const feedKeyOf = (filter: FeedFilter) => filter.kind + ':' + (filter.kind === 'role' ? filter.role : filter.kind === 'type' ? filter.type : '');
/** Remembering which card is on screen (deck.pinned) doesn't change the ranking, so it doesn't count as a change. */
const IGNORE = new Set(['pinned', 'updatedAt', 'learnNotes']);
function sameDeck(a: Deck, b: Deck) {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Deck>;
  for (const k of keys) if (!IGNORE.has(k) && a[k] !== b[k]) return false;
  return true;
}
const sameDeps = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i] || (i === 0 && !!x && !!b[i] && sameDeck(x as Deck, b[i] as Deck)));

function useFeedInner(filter: FeedFilter) {
  const pin = useRef<Pin>(newPin());
  // Which rule picked each card (admin steering log only).
  const pickWhy = useRef(new Map<string, PickWhy>());
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, poolVersion, baseline, settings, identity, combos, packages } = useStore();
  const narrowedTo = filter.kind === 'role' ? filter.role : filter.kind === 'type' ? filter.type : undefined;
  const feedKey = feedKeyOf(filter);
  const key = deck ? deck.id + ':' + feedKey : '';
  const deps: unknown[] = [deck, pool, poolCards, landCards, poolVersion, baseline, settings, identity, combos, filter.kind, narrowedTo];
  const inputs = deck && stats ? { filter, deck, stats, pool, poolCards, landCards, baseline, settings, identity, combos } : undefined;

  // Ranking the pool takes a noticeable moment on a phone. Opening a deck or feed ranks right away; after that,
  // a swipe shows the buffered card at once and the re-rank runs just after, in the background.
  const ranking = useRef<{ key: string; deps: unknown[]; r: Ranking } | null>(null);
  // Rank right away when the feed opens, and when it has nothing ranked yet but cards have come in: there's no
  // card on screen to keep smooth, and waiting would show "Nothing left in this feed" on a deck that has cards.
  const haveCards = (filter.kind === 'lands' ? landCards : poolCards).length > 0;
  if (inputs && (ranking.current?.key !== key || (!ranking.current.r.ranked.length && haveCards && !sameDeps(ranking.current.deps, deps)))) {
    ranking.current = { key, deps, r: finish(computeRank(inputs)) };
  }
  const upToDate = !!ranking.current && sameDeps(ranking.current.deps, deps);
  const [, rerendered] = useReducer((n: number) => n + 1, 0);
  const latestKey = useRef(key);
  latestKey.current = key;
  const reranker = useRef<Reranker<Ranking, { key: string; deps: unknown[] }>>();
  reranker.current ??= new Reranker({ delayMs: tuning.feed.rerankDelayMs, patienceMs: tuning.feed.rerankPatienceMs }, (r, tag) => {
    if (tag.key !== latestKey.current) return; // ranked for another deck or feed
    ranking.current = { key: tag.key, deps: tag.deps, r };
    rerendered();
  });
  useEffect(() => () => reranker.current?.cancel(), []);
  useEffect(() => {
    if (!inputs) return;
    if (upToDate) { ranking.current!.deps = deps; reranker.current!.cancel(); return; }
    // A few milliseconds at a time, so a drag that starts meanwhile stays smooth. A newer change restarts the run,
    // unless the ranking has been out of date too long (then this run finishes first: ui/rerank.ts).
    reranker.current!.request(() => computeRank(inputs, tuning.feed.rerankSliceMs), { key, deps });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return useMemo(() => {
    if (!deck || !stats || !ranking.current) return { ranked: [] as Scored[], current: undefined, next: [] as Scored[], status: null, flagsFor: () => [] as string[], comboFor: () => '', combosFor: () => [] as Combo[], side: undefined, momentum: undefined, fromMaybe: false, whyPicked: (_: string) => undefined as PickWhy | undefined };
    const { ranked, ctxM, gapRole, land, lands: rankedLands, mdfcs, byName } = ranking.current.r;
    const status = bracketStatus(deck, stats, combos.included);
    const sp = spiceOf(deck);
    // Steering as of the latest ranking (momentum scans the whole pool, so it's left to the background re-rank).
    const m = ctxM.momentum;
    const lands = filter.kind === 'lands';
    // Near the end, cards from the Maybe pile come back for a decision (tuning.maybeFeed), best-scoring first.
    const mShare = filter.kind === 'main' ? maybeShare(deck, stats) : 0;
    const maybes = mShare > 0
      ? maybeCandidates(deck, stats, identity).map((c) => scoreCard(c, pool.get(c.name), ctxM, false)).sort((a, b) => b.score - a.score).map((s) => s.card.name)
      : [];
    const maybeSet = new Set(maybes);
    // The commander came from one of your lists: that list's other cards get a turn now and then, best-scoring first.
    const fromList = filter.kind === 'main' || lands ? startedFrom(deck, packages) : undefined;
    const listed = fromList
      ? listedCards(deck, packages, stats, identity, lands).map((c) => scoreCard(c, pool.get(c.name), ctxM, false)).sort((a, b) => b.score - a.score).map((s) => s.card.name)
      : [];
    const ok = new Map<string, boolean>();
    const valid = (n: string) => {
      if (maybeSet.has(n)) return true;
      let v = ok.get(n);
      if (v === undefined) {
        const c = byName.get(n)?.card ?? cached(n);
        v = !!c && !(lands && isBasic(n)) && !excluded(c, deck, stats, identity);
        ok.set(n, v);
      }
      return v;
    };
    const n0 = deck.swipeCount ?? 0;
    // Cards coming back (skipped before, or passed signposts) are spread out, never in a clump (tuning.feed.resurfaceEvery):
    // too soon after the last one, they sit this spot out (unless nothing else is left).
    const pick = (taken: Set<string>, offset: number, before: string[]) => {
      if (resurfaceAllowed(deck, before)) return pickAt(taken, offset);
      const fresh = new Set(taken);
      for (const n of deck.skipped) fresh.add(n);
      for (const n of deck.vision?.passed ?? []) fresh.add(n);
      return pickAt(fresh, offset) ?? pickAt(taken, offset);
    };
    const pickAt = (taken: Set<string>, offset: number) => {
      const got = (n: string | undefined, w: PickWhy) => { if (n) pickWhy.current.set(n, w); return n; };
      const avail = ranked.filter((r) => !taken.has(r.card.name));
      // List slot: its own roll per deck and swipe position.
      if (listed.length && listTurn(deck, n0 + offset)) {
        const li = listed.find((n) => !taken.has(n));
        if (li) return got(li, { reason: 'list', detail: fromList!.name });
      }
      if (lands) {
        // Now and then a spell // land card (its own roll per swipe position, so undo lands on the same answer).
        if (mdfcs.length && seeded((n0 + offset + 1) * 31337 + 7)() < tuning.lands.mdfcTabShare) {
          const md = mdfcs.find((r) => !taken.has(r.card.name) && valid(r.card.name));
          if (md) return got(md.card.name, { reason: 'mdfcSlot' });
        }
        // Best land first; at higher spice some picks come from a little deeper in the list (variety, not worse lands).
        const ok: Scored[] = [];
        for (const r of avail) {
          if (!isBasic(r.card.name) && valid(r.card.name)) ok.push(r);
          if (ok.length >= tuning.lands.varietyDepth) break;
        }
        const odd = varietyLand(ok, spiceLevel(deck), seeded((n0 + offset + 1) * 15485863 + 29), 3);
        return got((odd ?? ok[0])?.card.name, { reason: odd ? 'wildcard' : 'top' });
      }
      const d = offset ? { ...deck, swipeCount: n0 + offset } : deck;
      // Maybe slot: its own roll per swipe position, like the land slot.
      if (maybes.length && seeded((n0 + offset + 1) * 7727 + 41)() < mShare) {
        const mb = maybes.find((n) => !taken.has(n));
        if (mb) return got(mb, { reason: 'maybe' });
      }
      // Land slot: its own roll per swipe position, so undo and re-ranks land on the same answer.
      if (land.share > 0) {
        const roll = seeded((n0 + offset + 1) * 104729 + 17);
        if (roll() < land.share) {
          const onTheme = land.onThemeOnly ? (r: Scored) => onThemeLand(r.card, deck, r.signals) : undefined;
          const ls = pickLandSlot(avail, rankedLands.filter((r) => !taken.has(r.card.name)), stats, identity as Color[], land.nonbasicRoom, roll, valid, onTheme, spiceLevel(deck), deck);
          if (ls) return got(ls.card.name, { reason: ls.card.isLand ? 'landSlot' : 'mdfcSlot' });
        }
      }
      for (let tries = 0; tries < 4; tries++) {
        const why: PickWhy = {};
        const p = pickFeed(avail, d, m, seeded((deck.history.length + offset) * 7919 + poolVersion + tries), sp.explore, sp.exploreDepth, gapRole, offset, why)?.card.name;
        if (!p || valid(p)) return got(p, why);
        taken.add(p);
        const i = avail.findIndex((r) => r.card.name === p);
        if (i >= 0) avail.splice(i, 1);
      }
      return got(avail.find((r) => valid(r.card.name))?.card.name, { reason: 'fallback' });
    };
    const q = feedQueue(pin.current, { key, histLen: deck.history.length, valid, pick, fresh: upToDate, buffer: Math.min(2, Math.max(1, tuning.feed.buffer)), saved: deck.pinned?.[feedKey], acted: actedOn(deck) });
    const scored = (n: string): Scored | undefined => {
      const r = byName.get(n);
      // Cards from far down the ranking were scored without their "why" text (tuning.feed.reasonsTop).
      const s = (r?.reasons.length ? r : undefined) ?? (cached(n) ? scoreCard(cached(n)!, pool.get(n), ctxM) : undefined);
      return s && fromList?.cards.includes(n) ? { ...s, reasons: [`On your list: ${fromList.name}`, ...s.reasons] } : s;
    };
    const current = q.current ? scored(q.current) : undefined;
    const next = q.queue.map(scored).filter((s): s is Scored => !!s);
    const flagsFor = (c: Card) => bracketFlags(c, deck, stats, status, combos.almost);
    const comboFor = (c: Card) => comboBadge(c.name, ctxM.comboMap.get(c.name));
    const combosFor = (c: Card) => ctxM.comboMap.get(c.name) ?? [];
    const cand = filter.kind === 'main' ? sideTheme(deck, m, tuning.steering.suggestAt, true) : undefined;
    const side = cand && promptAllowed(deck, cand.feature) ? cand : undefined;
    const fromMaybe = !!current && maybeSet.has(current.card.name);
    const whyPicked = (n: string) => pickWhy.current.get(n);
    return { ranked, current, next, status, flagsFor, comboFor, combosFor, feedKey, side, fromMaybe, whyPicked, momentum: m };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, stats, ranking.current, upToDate, key, combos, identity, packages]);
}

export function useFeed(filter: FeedFilter) {
  const feed = useFeedInner(filter);
  useRememberPinned((feed as { feedKey?: string }).feedKey, feed.current?.card.name);
  return feed;
}

/** Remember the undecided card per feed on the deck, so reopening the app resumes on it. */
function useRememberPinned(feedKey: string | undefined, name: string | undefined) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  useEffect(() => {
    if (!deck || !feedKey || !name || deck.pinned?.[feedKey] === name) return;
    updateDeck({ pinned: { ...deck.pinned, [feedKey]: name } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedKey, name]);
}


/** Long-press helper for touch and mouse. */
export function longPress(onLong: () => void, onTap?: () => void, ms = 450) {
  let t: ReturnType<typeof setTimeout> | undefined;
  let fired = false;
  let moved = false;
  let start = { x: 0, y: 0 };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired = false;
      moved = false;
      start = { x: e.clientX, y: e.clientY };
      t = setTimeout(() => { fired = true; onLong(); }, ms);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 10) { moved = true; clearTimeout(t); }
    },
    onPointerUp: () => { clearTimeout(t); if (!fired && !moved) onTap?.(); },
    onPointerCancel: () => { moved = true; clearTimeout(t); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** Whether the browser thinks it's online; updates on the online/offline events. */
export function useOnline(): boolean {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener('online', bump);
    window.addEventListener('offline', bump);
    return () => { window.removeEventListener('online', bump); window.removeEventListener('offline', bump); };
  }, []);
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
