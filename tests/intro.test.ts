import { describe, it, expect } from 'vitest';
import { introTiles, shouldShowIntro } from '../src/engine/intro';

describe('intro tiles', () => {
  it('shows once, only to people with no decks yet', () => {
    expect(shouldShowIntro({}, 0)).toBe(true);
    expect(shouldShowIntro({ introSeen: 1 }, 0)).toBe(false);
    expect(shouldShowIntro({}, 3)).toBe(false);
  });
  it('adds the Home Screen tip only on iOS when not installed', () => {
    const base = ['welcome', 'swipe', 'strong', 'spice'];
    expect(introTiles({ ios: false, installed: false })).toEqual(base);
    expect(introTiles({ ios: true, installed: true })).toEqual(base);
    expect(introTiles({ ios: true, installed: false })).toEqual([...base, 'install']);
  });
});
