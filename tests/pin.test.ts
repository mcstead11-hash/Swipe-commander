import { describe, it, expect } from 'vitest';
import { feedQueue, newPin } from '../src/ui/hooks';
import { card } from './fixtures';

/** A tiny feed: `order` is the ranking, `gone` the cards acted on. */
function feed(order: string[], gone: Set<string>, fresh = true, buffer = 1) {
  return {
    valid: (n: string) => !gone.has(n),
    pick: (taken: Set<string>) => order.find((n) => !taken.has(n) && !gone.has(n)),
    fresh, buffer,
  };
}

describe('swipe card stays put', () => {
  it('keeps the shown card through re-ranks, moves on after a swipe, and undo brings it back', () => {
    const pin = newPin();
    const gone = new Set<string>();
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['A', 'B', 'C'], gone) }).current).toBe('A');
    // background load reorders the feed: same card stays
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['C', 'B', 'A', 'D'], gone) }).current).toBe('A');
    // swipe A: the buffered card steps up
    gone.add('A');
    expect(feedQueue(pin, { key: 'd', histLen: 1, ...feed(['C', 'B', 'D'], gone) }).current).toBe('B');
    // undo: A is eligible again and comes back
    gone.delete('A');
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['C', 'A', 'B', 'D'], gone) }).current).toBe('A');
    // switching deck/feed resets
    expect(feedQueue(pin, { key: 'other', histLen: 0, ...feed(['C', 'A'], gone) }).current).toBe('C');
  });

  it('the next card is locked in ahead, whatever you pick, and swiping never waits on a re-rank', () => {
    const pin = newPin();
    const gone = new Set<string>();
    const a = feedQueue(pin, { key: 'd', histLen: 0, ...feed(['A', 'B', 'C', 'D'], gone) });
    expect(a).toEqual({ current: 'A', queue: ['B'] });
    // A fresh ranking that now prefers D doesn't move the locked buffer card.
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['D', 'C', 'A', 'B'], gone) }).queue).toEqual(['B']);
    // Swipe A with the ranking not yet caught up (stale order still has A first): B steps up at once.
    gone.add('A');
    const b = feedQueue(pin, { key: 'd', histLen: 1, ...feed(['D', 'C', 'A', 'B'], gone, false) });
    expect(b.current).toBe('B');
    expect(b.queue).toEqual(['D']);
    // The fresh ranking lands: the buffer card picked from the stale one is re-picked, so steering shows up next.
    const c = feedQueue(pin, { key: 'd', histLen: 1, ...feed(['C', 'D'], gone, true) });
    expect(c).toEqual({ current: 'B', queue: ['C'] });
    // Undo: A comes back, B goes back to the front of the buffer.
    gone.delete('A');
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['C', 'D', 'A', 'B'], gone) })).toEqual({ current: 'A', queue: ['B'] });
  });

  it('a buffer of 2 keeps two cards ready', () => {
    const pin = newPin();
    expect(feedQueue(pin, { key: 'd', histLen: 0, ...feed(['A', 'B', 'C'], new Set(), true, 2) })).toEqual({ current: 'A', queue: ['B', 'C'] });
  });

  it('a buffered card that leaves the feed (added from search) is replaced', () => {
    const pin = newPin();
    const gone = new Set<string>();
    feedQueue(pin, { key: 'd', histLen: 0, ...feed(['A', 'B', 'C'], gone) });
    gone.add('B');
    expect(feedQueue(pin, { key: 'd', histLen: 1, ...feed(['A', 'B', 'C'], gone) })).toEqual({ current: 'A', queue: ['C'] });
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

  it('moves on after a Maybe even when the card is still valid as a Maybe card (blank card bug)', () => {
    const pin = newPin();
    const gone = new Set<string>();
    const order = ['A', 'B', 'C'];
    const e0 = { kind: 'swipe', name: 'X' };
    expect(feedQueue(pin, { key: 'd', histLen: 1, acted: { entry: e0, name: 'X' }, ...feed(order, gone) }).current).toBe('A');
    // Maybe on A: it's in the pile now, and near the end Maybe cards count as valid feed cards.
    const e1 = { kind: 'swipe', name: 'A' };
    const after = feedQueue(pin, { key: 'd', histLen: 2, acted: { entry: e1, name: 'A' }, ...feed(order, gone) });
    expect(after.current).toBe('B');
    expect(after.queue).not.toContain('A');
    // A re-render with the same history doesn't skip ahead again.
    expect(feedQueue(pin, { key: 'd', histLen: 2, acted: { entry: e1, name: 'A' }, ...feed(order, gone) }).current).toBe('B');
    // History is capped: its length stays put, but a new entry still moves the card on.
    const e2 = { kind: 'swipe', name: 'B' };
    expect(feedQueue(pin, { key: 'd', histLen: 2, acted: { entry: e2, name: 'B' }, ...feed(order, gone) }).current).toBe('C');
    // Undo brings the Maybe'd card back.
    expect(feedQueue(pin, { key: 'd', histLen: 1, acted: { entry: e1, name: 'A' }, ...feed(order, gone) }).current).toBe('B');
  });
});
