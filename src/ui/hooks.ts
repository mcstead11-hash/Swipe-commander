import { useEffect, useMemo, useRef } from 'react';
import { useStore, useDeck } from '../state/store';
import { deckStats, bracketStatus, bracketFlags, type DeckStats } from '../engine/stats';
import { rank, pickFeed, spiceOf, deckFeatureCounts, excluded, scoreCard, type Scored } from '../engine/score';
import { cached, isBasic } from '../data/cards';
import type { Card, Deck } from '../data/types';
import { rolesOf } from '../engine/roles';
import { tuning } from '../config/tuning';
import { staplePhase } from '../engine/phase';
import { feedStaplesCapped } from '../engine/finish';
import { comboPieces, comboBadge } from '../engine/combos';
import { momentum, sideTheme, promptAllowed } from '../engine/steer';
import { biggestGap } from '../engine/balance';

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
    if (a.kind === 'swipe' || a.kind === 'add') out.push(a.features);
  }
  return out;
}

export type FeedFilter = { kind: 'main' } | { kind: 'role'; role: string } | { kind: 'lands' };

/**
 * Keeps the card on screen fixed until it's acted on. Background loads and
 * re-ranking only change what comes after it. A stack so undo brings back
 * the card you just swiped.
 */
interface Pin { key: string; stack: string[]; len: number }
export function pinCurrent(pin: Pin, key: string, histLen: number, ranked: Scored[], pick: () => Scored | undefined, saved?: string): Scored | undefined {
  if (pin.key !== key) { pin.key = key; pin.stack = saved ? [saved] : []; pin.len = histLen; }
  const byName = new Map(ranked.map((r) => [r.card.name, r]));
  if (histLen < pin.len && pin.stack.length > 1 && byName.has(pin.stack[pin.stack.length - 2])) pin.stack.pop(); // undo
  pin.len = histLen;
  const top = pin.stack[pin.stack.length - 1];
  if (top && byName.has(top)) return byName.get(top);
  const next = pick();
  if (next) pin.stack = [...pin.stack.slice(-49), next.card.name];
  return next;
}

function useFeedInner(filter: FeedFilter) {
  const pin = useRef<Pin>({ key: '', stack: [], len: 0 });
  const { deck, stats } = useStats();
  const { pool, poolCards, landCards, poolVersion, baseline, settings, identity, combos } = useStore();
  return useMemo(() => {
    if (!deck || !stats) return { ranked: [] as Scored[], current: undefined, next: [] as Scored[], status: null, flagsFor: () => [] as string[], comboFor: () => '', side: undefined };
    const usePhase = filter.kind === 'main' || (filter.kind === 'role' && tuning.phasing.applyInRoleFeeds);
    const ctx = { deck, stats, baseline, settings, phase: usePhase ? staplePhase(deck, pool) : undefined, deckFeatures: deckFeatureCounts(deck, cached), recent: recentFeatures(deck), comboMap: comboPieces(combos.almost, deck) };
    let cards: Card[] = filter.kind === 'lands' ? landCards : poolCards;
    if (filter.kind === 'role') cards = cards.filter((c) => rolesOf(c).includes(filter.role));
    // Main feed: past the spice share of off-theme staples, they drop in priority (same cap as Finish).
    const capped = filter.kind === 'main' && feedStaplesCapped(ctx, pool);
    const ctxM = { ...ctx, stapleCapped: capped, momentum: momentum(deck, cards) ?? null };
    let ranked = rank(cards, pool, ctxM, identity);
    // Resume on the saved undecided card even if this batch of candidates doesn't include it yet.
    const savedName = deck.pinned?.[filter.kind + ':' + ((filter as { role?: string }).role || '')];
    const savedCard = savedName ? cached(savedName) : undefined;
    if (savedCard && !ranked.some((r) => r.card.name === savedName) && !excluded(savedCard, deck, stats, identity)) ranked = [scoreCard(savedCard, pool.get(savedName!), ctxM), ...ranked];
    const status = bracketStatus(deck, stats, combos.included);
    const sp = spiceOf(deck);
    // Once staples are phasing in, every few cards fills the role you're furthest behind on.
    const gapRole = filter.kind === 'main' && (ctx.phase ?? 0) > 0 ? biggestGap(stats, baseline, identity, deck)?.role : undefined;
    const feedKey = filter.kind + ':' + ((filter as { role?: string }).role || '');
    const pinKey = deck.id + ':' + feedKey;
    const saved = deck.pinned?.[feedKey];
    const current = filter.kind === 'lands'
      ? pinCurrent(pin.current, pinKey, deck.history.length, ranked.filter((r) => !isBasic(r.card.name)), () => ranked.find((r) => !isBasic(r.card.name)), saved)
      : pinCurrent(pin.current, pinKey, deck.history.length, ranked, () => pickFeed(ranked, deck, ctxM.momentum, seeded(deck.history.length * 7919 + poolVersion), sp.explore, sp.exploreDepth, gapRole), saved);
    const rest = ranked.filter((r) => r !== current).slice(0, 3);
    const flagsFor = (c: Card) => bracketFlags(c, deck, stats, status, combos.almost);
    const comboFor = (c: Card) => comboBadge(c.name, ctx.comboMap.get(c.name));
    const cand = filter.kind === 'main' ? sideTheme(deck, ctxM.momentum, tuning.steering.suggestAt, true) : undefined;
    const side = cand && promptAllowed(deck, cand.feature) ? cand : undefined;
    return { ranked, current, next: rest, status, flagsFor, comboFor, feedKey, side };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, stats, pool, poolCards, landCards, poolVersion, baseline, settings, identity, combos, filter.kind, (filter as { role?: string }).role]);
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
