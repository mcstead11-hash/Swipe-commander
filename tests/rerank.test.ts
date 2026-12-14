import { describe, it, expect, vi, afterEach } from 'vitest';
import { Reranker } from '../src/ui/rerank';

// A sliced run like the feed's re-rank: `slices` steps, then the result.
function* run(label: string, slices: number): Generator<void, string> {
  for (let i = 0; i < slices; i++) yield;
  return label;
}

afterEach(() => vi.useRealTimers());

describe('feed re-rank scheduling (empty feed on reopen, 2026-12-14)', () => {
  it('a steady stream of changes (prices, tags arriving) no longer keeps the feed on its old ranking forever', () => {
    vi.useFakeTimers();
    const shown: string[] = [];
    const r = new Reranker<string, string>({ delayMs: 60, patienceMs: 1500, now: () => Date.now() }, (res) => shown.push(res));
    // A change every 50 ms for 10 seconds; each run needs ~200 slices (more than 50 ms).
    for (let i = 0; i < 200; i++) {
      r.request(() => run('v' + i, 200), 'v' + i);
      vi.advanceTimersByTime(50);
    }
    // Before the fix every change restarted the run and nothing was ever shown.
    expect(shown.length).toBeGreaterThan(0);
    // Once changes stop, the newest inputs get ranked and shown.
    vi.advanceTimersByTime(5000);
    expect(shown[shown.length - 1]).toBe('v199');
  });

  it('a quick change (a swipe) still restarts the run so the feed ranks from the newest state', () => {
    vi.useFakeTimers();
    const shown: string[] = [];
    const r = new Reranker<string, string>({ delayMs: 60, patienceMs: 1500, now: () => Date.now() }, (res) => shown.push(res));
    r.request(() => run('old', 100), 'old');
    vi.advanceTimersByTime(30);
    r.request(() => run('new', 100), 'new');
    vi.advanceTimersByTime(2000);
    expect(shown).toEqual(['new']);
  });

  it('cancel drops a run in progress', () => {
    vi.useFakeTimers();
    const shown: string[] = [];
    const r = new Reranker<string, string>({ delayMs: 60, patienceMs: 1500 }, (res) => shown.push(res));
    r.request(() => run('x', 10), 'x');
    r.cancel();
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([]);
    expect(r.busy).toBe(false);
  });
});
