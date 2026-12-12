import { describe, it, expect } from 'vitest';
import { autoFillBasics } from '../src/engine/basicFill';

const pips = (p: Partial<Record<string, number>>) => ({ W: 0, U: 0, B: 0, R: 0, G: 0, ...p });
const sum = (r: Record<string, number>) => Object.values(r).reduce((s, n) => s + n, 0);

describe('Auto-Fill Basics', () => {
  it('never takes the deck past 100 when spell // land cards leave the land count half short', () => {
    // Matt's mono-blue deck: 100 cards, 4 MDFCs (2 lands), lands at 37.5 of 38.
    const fill = autoFillBasics(['Island'], ['U'], { lands: 37.5, pips: pips({ U: 85 }), size: 100 }, 38, { Island: 21 });
    expect(fill.Island).toBe(21);
  });

  it('caps basics by the open slots when the land target asks for more', () => {
    // 95 cards, 30 lands: target wants 8 more basics, only 5 slots are open.
    const fill = autoFillBasics(['Swamp', 'Forest'], ['B', 'G'], { lands: 30, pips: pips({ B: 10, G: 10 }), size: 95 }, 38, { Swamp: 10, Forest: 10 });
    expect(sum(fill)).toBe(25);
  });

  it('fills to the land target when there is room, rounding a half land up', () => {
    const fill = autoFillBasics(['Island'], ['U'], { lands: 37.5, pips: pips({ U: 40 }), size: 99 }, 38, { Island: 20 });
    expect(fill.Island).toBe(21);
    const split = autoFillBasics(['Swamp', 'Forest'], ['B', 'G'], { lands: 18, pips: pips({ B: 30, G: 10 }), size: 70 }, 38, {});
    expect(split).toEqual({ Swamp: 15, Forest: 5 });
  });

  it('does not cut basics just because the deck is already over 100', () => {
    const fill = autoFillBasics(['Island'], ['U'], { lands: 38, pips: pips({ U: 85 }), size: 101 }, 38, { Island: 22 });
    expect(fill.Island).toBe(22);
  });
});
