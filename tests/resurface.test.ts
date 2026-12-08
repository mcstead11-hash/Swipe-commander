import { describe, it, expect } from 'vitest';
import { feedQueue, newPin } from '../src/ui/hooks';
import { resurfaceAllowed, isResurfaced } from '../src/engine/resurface';
import { tuning } from '../src/config/tuning';
import type { Deck, DeckAction } from '../src/data/types';
import { deck as mkDeck } from './fixtures';

const swipe = (name: string, prevSkip?: { n: number; at: number }): DeckAction => ({ kind: 'swipe', name, dir: 'right', features: [], ...(prevSkip ? { prevSkip } : {}) });

describe('cards coming back are spread out', () => {
  it('one coming-back card at most in any run of resurfaceEvery cards, even when many come back at once', () => {
    const every = tuning.feed.resurfaceEvery;
    expect(every).toBe(10);
    // 15 old skips all rested, ranked above everything else (the clump Matt saw), plus plenty of fresh cards.
    const old = Array.from({ length: 15 }, (_, i) => 'Old' + i);
    const fresh = Array.from({ length: 200 }, (_, i) => 'New' + i);
    let d: Deck = mkDeck({ skipped: [...old], skips: Object.fromEntries(old.map((n) => [n, { n: 1, at: 0 }])), swipeCount: 200, history: [] });
    const order = [...old, ...fresh];
    const pin = newPin();
    const shown: string[] = [];
    for (let i = 0; i < 120; i++) {
      const gone = new Set(d.history.map((a) => (a as { name: string }).name));
      const pickAt = (taken: Set<string>) => order.find((n) => !taken.has(n) && !gone.has(n));
      const q = feedQueue(pin, {
        key: 'd', histLen: d.history.length, fresh: true, buffer: 2,
        valid: (n) => !gone.has(n),
        pick: (taken, _o, before) => {
          if (resurfaceAllowed(d, before)) return pickAt(taken);
          return pickAt(new Set([...taken, ...d.skipped])) ?? pickAt(taken);
        },
        acted: d.history.length ? { entry: d.history[d.history.length - 1], name: (d.history[d.history.length - 1] as { name: string }).name } : undefined,
      });
      const cur = q.current!;
      shown.push(cur);
      const a = swipe(cur, d.skipped.includes(cur) ? { n: 1, at: 0 } : undefined);
      d = { ...d, history: [...d.history, a], swipeCount: (d.swipeCount ?? 0) + 1 };
    }
    const back = shown.map((n, i) => (isResurfaced(d, n) ? i : -1)).filter((i) => i >= 0);
    expect(back.length).toBeGreaterThanOrEqual(10); // they still come back...
    for (let k = 1; k < back.length; k++) expect(back[k] - back[k - 1]).toBeGreaterThanOrEqual(every); // ...but spread out
    expect(back[0]).toBe(0); // nothing came back yet, so the first may go right away
  });

  it('counts passed signposts and past swipes in the history', () => {
    const d = mkDeck({ skipped: ['S'], vision: { passed: ['P'] } as Deck['vision'], history: [swipe('P'), swipe('X'), swipe('Y')] });
    expect(resurfaceAllowed(d)).toBe(false);
    expect(resurfaceAllowed({ ...d, history: [...d.history, ...Array.from({ length: 9 }, (_, i) => swipe('F' + i))] })).toBe(true);
    expect(resurfaceAllowed({ ...d, history: [swipe('A', { n: 1, at: 0 })] })).toBe(false);
    expect(resurfaceAllowed({ ...d, history: [] }, ['Q', 'S'])).toBe(false);
  });
});
