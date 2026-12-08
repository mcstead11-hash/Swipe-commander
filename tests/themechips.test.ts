import { describe, it, expect } from 'vitest';
import { themeOptions, defaultThemesOn, visionThemeGroups, setThemeOn } from '../src/engine/direction';
import { chipLabel, chipKey, rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { card, deck, settings, baseline } from './fixtures';

// The screenshot that started this: eight chips, all on, with near-duplicates.
const GOAL = ['otag:sacrifice-outlet', 'otag:blink', 'theme:etb', 'otag:death-trigger', 'otag:flicker-creature', 'theme:sacrifice', 'theme:attack', 'theme:lifegain'];

describe('theme chips', () => {
  it('reads ETB in capitals', () => {
    expect(chipLabel('theme:etb')).toBe('ETB');
  });
  it('merges Blink with Flicker Creature and Sacrifice with Sacrifice Outlet', () => {
    expect(chipKey('otag:flicker-creature')).toBe(chipKey('otag:blink'));
    expect(chipKey('otag:sacrifice-outlet')).toBe(chipKey('theme:sacrifice'));
    const opts = themeOptions(GOAL, [], []);
    const labels = opts.map((o) => o.label);
    expect(labels).toContain('Blink');
    expect(labels).not.toContain('Flicker Creature');
    expect(labels).toContain('Sacrifice');
    expect(labels).not.toContain('Sacrifice Outlet');
    expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(labels.length);
    // A merged chip keeps every mechanic behind it, so steering loses nothing.
    expect(opts.find((o) => o.label === 'Blink')!.features).toEqual(expect.arrayContaining(['otag:blink', 'otag:flicker-creature']));
  });
  it('starts with only two or three of the strongest on', () => {
    const opts = themeOptions(GOAL, [], []);
    const on = defaultThemesOn(opts);
    expect(on.size).toBeGreaterThanOrEqual(2);
    expect(on.size).toBeLessThanOrEqual(3);
    expect(on.has(opts[0].key) && on.has(opts[1].key)).toBe(true);
    expect(opts.length).toBeGreaterThan(on.size); // the rest are offered, greyed out
  });
  it('a theme your picks keep showing beats a goal afterthought', () => {
    const sac = (n: number) => card('Sac ' + n, { oracle: 'Sacrifice a creature: Scry 1.' });
    const opts = themeOptions(['theme:lifegain', 'otag:blink', 'theme:attack'], [sac(1), sac(2), sac(3)], []);
    const on = defaultThemesOn(opts);
    const sacKey = chipKey('theme:sacrifice');
    expect(on.has(sacKey)).toBe(true);
    expect(on.has(chipKey('theme:attack'))).toBe(false);
  });
});

describe('off themes', () => {
  const sacA = card('Sac A', { identity: ['B'], oracle: 'Sacrifice a creature: Draw a card.' });
  const lifeB = card('Life B', { identity: ['B'], oracle: 'Whenever you gain life, put a +1/+1 counter on target creature.' });
  seedCards([sacA, lifeB]);
  const v = { picks: [], features: ['theme:sacrifice', 'theme:lifegain'], goalFeatures: ['theme:sacrifice', 'theme:lifegain'] };
  it('turning a theme off stops it steering but never hides its cards', () => {
    const off = setThemeOn(v, ['theme:lifegain'], false);
    expect(off.features).not.toContain('theme:lifegain');
    expect(off.goalFeatures).not.toContain('theme:lifegain');
    expect(off.offThemes).toContain('theme:lifegain');
    const d = deck({ vision: off });
    const r = rank([lifeB, sacA], new Map(), { deck: d, stats: deckStats(d), baseline, settings }, ['B']);
    expect(r.map((x) => x.card.name)).toEqual(['Sac A', 'Life B']); // still there, just not first
    const g = visionThemeGroups(off);
    expect(g.find((x) => x.key === chipKey('theme:lifegain'))!.on).toBe(false);
    expect(setThemeOn(off, ['theme:lifegain'], true).features).toContain('theme:lifegain');
  });
});

describe('singular and plural chips', () => {
  it('reads Aura and Auras as one chip (Halfway screenshot showed both)', () => {
    expect(chipKey('sub:aura')).toBe(chipKey('theme:auras'));
    expect(chipKey('otag:aura')).toBe(chipKey('theme:auras'));
    expect(chipLabel('sub:aura')).toBe('Auras');
  });
});
