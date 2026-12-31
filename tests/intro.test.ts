import { describe, it, expect } from 'vitest';
import { introTiles, shouldShowIntro } from '../src/engine/intro';

describe('intro tiles', () => {
  it('shows once, only to people with no decks yet', () => {
    expect(shouldShowIntro({}, 0)).toBe(true);
    expect(shouldShowIntro({ introSeen: 1 }, 0)).toBe(false);
    expect(shouldShowIntro({}, 3)).toBe(false);
  });
  it('shows a new visitor only the moves', () => {
    expect(introTiles({ ios: true, installed: false })).toEqual(['swipe', 'strong']);
  });
  it('replays every tile, with the Home Screen tip only on iOS when not installed', () => {
    const base = ['welcome', 'swipe', 'strong', 'spice'];
    expect(introTiles({ ios: false, installed: false }, true)).toEqual(base);
    expect(introTiles({ ios: true, installed: true }, true)).toEqual(base);
    expect(introTiles({ ios: true, installed: false }, true)).toEqual([...base, 'install']);
  });
});

/**
 * Keeps the intro honest. If one of these fails, a gesture, stamp label or spice default changed:
 * update COPY / MOVES in src/ui/Intro.tsx to match the app, then update these checks.
 * The action bar order (Skip, Undo, Maybe, Add) is pinned below too.
 */
describe('intro copy matches the app', () => {
  it('teaches the current swipe gestures', async () => {
    const { dragIntent, buttonAction } = await import('../src/ui/SwipeStack');
    const { MOVES } = await import('../src/ui/Intro');
    const main = { up: true, down: true };
    expect(dragIntent(200, 0, main)).toBe('right'); // right = add
    expect(dragIntent(-200, 0, main)).toBe('left'); // left = skip
    expect(dragIntent(0, -200, main)).toBe('up'); // up = Love It
    expect(dragIntent(0, 200, main)).toBe('down'); // down = Maybe
    expect(buttonAction({ dir: 'right', strong: true })).toEqual({ dir: 'right', strong: true }); // hold Add
    expect(buttonAction({ dir: 'left', strong: true })).toEqual({ dir: 'left', strong: true }); // hold Skip
    const how = Object.fromEntries(MOVES.map((m) => [m.mark, m.how]));
    expect(how.yes).toMatch(/swipe up/i);
    expect(how.yes).toMatch(/hold add/i);
    expect(how.maybe).toMatch(/swipe down/i);
    expect(how.no).toMatch(/hold skip/i);
    const { COPY } = await import('../src/ui/Intro');
    expect(COPY.strong.body).toMatch(/hold it to save it to a list/i); // hold the card (ui/HoldMenu.tsx)
  });
  it('uses the same stamp names as the swipe screen', async () => {
    const { MARKS } = await import('../src/ui/SwipeStack');
    const { MOVES } = await import('../src/ui/Intro');
    expect(MOVES.map((m) => m.mark).sort()).toEqual(Object.keys(MARKS).sort());
  });
  it('names the spice level new decks start at', async () => {
    const { tuning } = await import('../src/config/tuning');
    const { COPY } = await import('../src/ui/Intro');
    expect(COPY.spice.body).toContain(`start at ${tuning.spice.levels[tuning.spice.default].label}`);
    expect(COPY.swipe.title).toMatch(/right to add, left to skip/i);
  });
});

describe('action bar order', () => {
  it('reads Skip, Undo, Maybe, Add so the sides match the swipe directions', async () => {
    const { readFileSync } = await import('node:fs');
    const caps = (f: string) => [...readFileSync(`src/ui/${f}.tsx`, 'utf8').matchAll(/<Cap label="([^"]+)">/g)].map((m) => m[1]);
    expect(caps('SwipeView')).toEqual(['Skip', 'Undo', 'Maybe', 'Add']);
    expect(readFileSync('src/ui/SwipeView.tsx', 'utf8')).toMatch(/label="Maybe".*\n.*<ForkButton.*\n.*label="Add"/); // Branch Off sits between them
    expect(caps('LandsView')).toEqual(['Skip', 'Undo', 'Maybe', 'Add']);
    expect(caps('UpgradeView')).toEqual(['Keep', 'Undo', 'Add only', 'Swap']);
    expect(caps('CutView')).toEqual(['Cut', 'Undo', 'Keep']);
  });
});

describe('Get Started on Home', () => {
  it('only for someone who has never made a deck', async () => {
    const { showGetStarted } = await import('../src/engine/intro');
    expect(showGetStarted({}, 0)).toBe(true);
    expect(showGetStarted({}, 2)).toBe(false); // older saves with decks (hydrate also marks them started)
    expect(showGetStarted({ startedAt: 1 }, 0)).toBe(false); // deleted or finished everything: normal Home
  });
});
