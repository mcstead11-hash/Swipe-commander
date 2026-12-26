import { describe, it, expect, beforeEach } from 'vitest';
import { createBack, LEVEL } from '../src/ui/back';

/** A stand-in browser: entries, a position, moves that land later, and timers run by hand. */
function browser() {
  let entries = [0], at = 0;
  let timers: { fn: () => void; ms: number }[] = [], moves: number[] = [];
  const log: string[] = [];
  const back = createBack({
    depth: () => entries[at],
    push: (d) => { entries = [...entries.slice(0, at + 1), d]; at++; },
    go: (n) => { moves.push(n); },
    later: (fn, ms) => { timers.push({ fn, ms }); },
    landed: () => { log.push('landed'); },
  });
  const land = () => { const m = moves; moves = []; for (const n of m) { at += n; back.popped(); } };
  /** Run due timers (not the give-up ones) and let history moves land. */
  const settle = () => { for (let i = 0; i < 10 && (timers.some((t) => t.ms < 500) || moves.length); i++) { const t = timers.filter((x) => x.ms < 500); timers = timers.filter((x) => x.ms >= 500); t.forEach((x) => x.fn()); land(); } };
  const tick = () => { const t = timers.filter((x) => x.ms < 500); timers = timers.filter((x) => x.ms >= 500); t.forEach((x) => x.fn()); };
  return { back, log, settle, tick, depth: () => entries[at], press: () => { if (!at) return false; at--; back.popped(); return true; }, forward: () => { if (at < entries.length - 1) { at++; back.popped(); } }, moves: () => moves.length };
}

describe('Back', () => {
  let b: ReturnType<typeof browser>;
  beforeEach(() => { b = browser(); });

  it('closes the newest thing first, then the screen, then leaves', () => {
    const did: string[] = [];
    const screen = b.back.add(LEVEL.screen, 1, () => { did.push('home'); screen.remove(); });
    b.settle();
    const sheet = b.back.add(LEVEL.over, 1, () => { did.push('sheet'); sheet.remove(); });
    b.settle();
    expect(b.depth()).toBe(2);
    b.press(); b.settle();
    expect(did).toEqual(['sheet']);
    b.press(); b.settle();
    expect(did).toEqual(['sheet', 'home']);
    expect(b.press()).toBe(false); // nothing left: the browser leaves
  });

  it('a sheet mounted before its screen registers still closes first', () => {
    const did: string[] = [];
    const sheet = b.back.add(LEVEL.over, 1, () => { did.push('sheet'); sheet.remove(); });
    b.back.add(LEVEL.screen, 1, () => { did.push('home'); });
    b.settle(); b.press();
    expect(did).toEqual(['sheet']);
  });

  it('closing with the ✕ leaves no dead press behind', () => {
    let home = 0;
    const screen = b.back.add(LEVEL.screen, 1, () => { home++; screen.remove(); });
    const sheet = b.back.add(LEVEL.over, 1, () => undefined);
    b.settle();
    sheet.remove(); b.settle();
    expect(b.depth()).toBe(1);
    b.press();
    expect(home).toBe(1);
  });

  it('swapping one sheet for another in a tap leaves the history alone', () => {
    const a = b.back.add(LEVEL.over, 1, () => undefined);
    b.settle();
    a.remove(); b.back.add(LEVEL.over, 1, () => undefined);
    b.settle();
    expect(b.depth()).toBe(1);
  });

  it('a sheet opened while the last one is still being tidied away stays open', () => {
    let closed = 0;
    const a = b.back.add(LEVEL.over, 1, () => undefined);
    b.settle();
    a.remove(); b.tick();
    expect(b.moves()).toBe(1); // the tidy-up is on its way
    b.back.add(LEVEL.over, 1, () => { closed++; });
    b.settle();
    expect(closed).toBe(0);
    expect(b.depth()).toBe(1);
  });

  it('a screen can count several steps', () => {
    let round = 3;
    const l = b.back.add(LEVEL.step, round, () => { l.set(--round); });
    b.settle();
    expect(b.depth()).toBe(3);
    b.press(); b.settle(); b.press(); b.settle();
    expect([round, b.depth()]).toEqual([1, 1]);
  });

  it('Forward does nothing and does not pile up', () => {
    const l = b.back.add(LEVEL.over, 1, () => l.remove());
    b.settle(); b.press(); b.settle();
    b.forward(); b.settle();
    expect(b.depth()).toBe(0);
  });
});
