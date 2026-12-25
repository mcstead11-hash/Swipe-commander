import { describe, expect, it } from 'vitest';
import { flight, restAt } from '../src/ui/SwipeStack';
import { peerIndex, peerIndexNow, peerSteps } from '../src/engine/quality';
import type { Card } from '../src/data/types';

const view = { w: 390, h: 664 }, box = { w: 358, h: 420 };
const xy = (t: string) => t.match(/translate\((-?\d+)px, (-?\d+)px\)/)!.slice(1).map(Number);
const slope = (t: string) => Number(t.match(/cubic-bezier\(\.25, ([\d.]+)/)![1]) / 0.25;

describe('a released card carries on from the finger', () => {
  it('leaves the side it was thrown to, fully off screen', () => {
    expect(xy(flight('right', { x: 120, y: 10 }, { x: 1, y: 0 }, view, box).transform)[0]).toBeGreaterThan(view.w / 2 + box.w / 2);
    expect(xy(flight('left', { x: -120, y: 10 }, { x: -1, y: 0 }, view, box).transform)[0]).toBeLessThan(-(view.w / 2 + box.w / 2));
    expect(xy(flight('up', { x: 0, y: -120 }, { x: 0, y: -1 }, view, box).transform)[1]).toBeLessThan(-(view.h / 2 + box.h / 2));
    expect(xy(flight('down', { x: 0, y: 120 }, { x: 0, y: 1 }, view, box).transform)[1]).toBeGreaterThan(view.h / 2 + box.h / 2);
  });
  it('starts at the speed of the finger, and a slow release still leaves briskly', () => {
    const start = (v: number) => { const f = flight('right', { x: 100, y: 0 }, { x: v, y: 0 }, view, box); return (slope(f.transition) * (xy(f.transform)[0] - 100)) / f.ms; };
    expect(start(2)).toBeCloseTo(2, 1);
    expect(start(3)).toBeCloseTo(3, 1);
    expect(start(0)).toBeCloseTo(1.6, 1);
    for (const v of [0, 1, 5, 20]) { const { ms } = flight('right', { x: 100, y: 0 }, { x: v, y: 0 }, view, box); expect(ms).toBeGreaterThanOrEqual(180); expect(ms).toBeLessThanOrEqual(260); }
  });
  it('keeps the slant of the throw', () => {
    expect(xy(flight('right', { x: 100, y: 40 }, { x: 2, y: 0.5 }, view, box).transform)[1]).toBeGreaterThan(40);
  });
  it('a stamped card waits where it was let go, pulled in only when far out', () => {
    expect(restAt({ x: 0, y: -120 })).toEqual({ x: 0, y: -120 });
    expect(Math.round(restAt({ x: 0, y: 320 }).y)).toBe(160);
  });
});

describe('peer grades never hold up a swipe', () => {
  const card = (i: number) => ({ name: 'P' + i, mv: i % 6, typeLine: 'Creature — Zombie', oracle: i % 2 ? 'Draw a card.' : 'Destroy target creature.', keywords: [], identity: [], colors: [], manaCost: '{1}', images: [], edhrecRank: 100 + i, isLand: false } as unknown as Card);
  const cards = Array.from({ length: 200 }, (_, i) => card(i));
  it('sliced work gives the same index', () => {
    const g = peerSteps([...cards], undefined, 0);
    let r = g.next(), pauses = 0;
    while (!r.done) { pauses++; r = g.next(); }
    expect(pauses).toBeGreaterThan(0);
    expect(r.value.byJob).toEqual(peerIndex([...cards]).byJob);
  });
  it('a swipe reuses the last index while the pool grows, but not another deck\'s', () => {
    const idx = peerIndex(cards);
    expect(peerIndexNow([...cards, card(999)])).toBe(idx);
    expect(peerIndexNow([card(500), card(501)])).not.toBe(idx);
  });
});
