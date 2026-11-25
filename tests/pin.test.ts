import { describe, it, expect } from 'vitest';
import { pinCurrent } from '../src/ui/hooks';
import type { Scored } from '../src/engine/score';
import { card } from './fixtures';

const s = (name: string): Scored => ({ card: card(name), score: 0, signals: {}, reasons: [], roles: [] });

describe('swipe card stays put', () => {
  it('keeps the shown card through re-ranks, moves on after a swipe, and undo brings it back', () => {
    const pin = { key: '', stack: [] as string[], len: 0 };
    let picks = 0;
    const pick = (r: Scored[]) => () => { picks++; return r[0]; };
    let ranked = [s('A'), s('B'), s('C')];
    expect(pinCurrent(pin, 'd', 0, ranked, pick(ranked))?.card.name).toBe('A');
    // background load reorders the feed: same card stays
    ranked = [s('C'), s('B'), s('A'), s('D')];
    expect(pinCurrent(pin, 'd', 0, ranked, pick(ranked))?.card.name).toBe('A');
    expect(picks).toBe(1);
    // swipe A: it leaves the ranked list, a new card is picked
    ranked = [s('C'), s('B'), s('D')];
    expect(pinCurrent(pin, 'd', 1, ranked, pick(ranked))?.card.name).toBe('C');
    // undo: A is eligible again and comes back
    ranked = [s('C'), s('A'), s('B'), s('D')];
    expect(pinCurrent(pin, 'd', 0, ranked, pick(ranked))?.card.name).toBe('A');
    // switching deck/feed resets
    expect(pinCurrent(pin, 'other', 0, ranked, pick(ranked))?.card.name).toBe('C');
  });
});

import { skipState, excluded } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { deck } from './fixtures';
import { tuning } from '../src/config/tuning';

describe('skipped cards', () => {
  const R = tuning.feed.resurfaceAfter;
  it('rests for resurfaceAfter swipes, then may show once', () => {
    const d = deck({ skipped: ['X'], skips: { X: { n: 1, at: 10 } }, swipeCount: 10 + R - 1 });
    expect(skipState(d, 'X')).toBe('skipped');
    expect(skipState({ ...d, swipeCount: 10 + R }, 'X')).toBeNull();
  });
  it('a second skip blacklists it for good', () => {
    const d = deck({ skipped: ['X'], skips: { X: { n: 2, at: 0 } }, swipeCount: 10_000 });
    expect(skipState(d, 'X')).toBe('blacklisted');
    expect(excluded(card('X', { identity: [] }), d, deckStats(d), ['G'])).toBe('blacklisted');
  });
  it('older decks without skip data treat skips as one skip at the start', () => {
    expect(skipState(deck({ skipped: ['X'] }), 'X')).toBe('skipped');
    expect(skipState(deck({ skipped: ['X'], swipeCount: R }), 'X')).toBeNull();
  });
});
