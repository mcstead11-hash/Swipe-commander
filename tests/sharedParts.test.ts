import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { IDEA_CARDS } from '../src/config/ideaCards';
import { LIST_IDEAS } from '../src/config/listIdeas';
import { FREE_EXAMPLES } from '../src/ui/FreeSwipe';

// The app's shared look (CLAUDE.md, "Shared parts"): a few text sizes, a few corner sizes, one top bar.
const ui = new URL('../src/ui/', import.meta.url);
const css = readFileSync(new URL('styles.css', ui), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('shared parts', () => {
  it('uses only the text sizes in the scale', () => {
    const scale = [11, 12, 13, 14, 15, 16, 18, 20, 24, 32];
    const used = [...css.matchAll(/font(?:-size)?: ?(?:\d00 )?([\d.]+)px/g)].map((m) => +m[1]);
    // Under 8px and over 100px are drawings (letters on tiny cards, the swipe stamp), not text to read.
    expect([...new Set(used.filter((n) => n > 8 && n < 100 && !scale.includes(n)))]).toEqual([]);
  });

  it('uses only the corner sizes in the scale', () => {
    const used = [...css.matchAll(/border-radius: ?([^;}]+)/g)].filter((m) => !m[1].includes('%')).flatMap((m) => [...m[1].matchAll(/([\d.]+)px/g)].map((x) => +x[1]));
    expect([...new Set(used.filter((n) => n > 2 && n < 99 && ![4, 8, 12, 16].includes(n)))]).toEqual([]);
  });

  it('builds page headers with PageBar, never by hand', () => {
    const byHand = readdirSync(ui).filter((f) => f.endsWith('.tsx') && !['PageBar.tsx', 'App.tsx', 'FreeSwipe.tsx'].includes(f)
      && readFileSync(new URL(f, ui), 'utf8').includes('home-btn'));
    expect(byHand).toEqual([]);
  });

  it('has cards to picture on every idea tile', () => {
    for (const n of [...LIST_IDEAS.map((i) => i.name), ...FREE_EXAMPLES]) expect(IDEA_CARDS[n]?.length, n).toBeGreaterThanOrEqual(3);
  });
});
