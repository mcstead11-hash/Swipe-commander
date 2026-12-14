import { describe, it, expect } from 'vitest';
import { fill, place, labelLines } from '../src/ui/Wheel';
import { tuning } from '../src/config/tuning';

const lower = (xs: string[]) => xs.map((x) => x.trim().toLowerCase());
const unique = (xs: string[]) => new Set(lower(xs)).size === xs.length;

describe('challenge wheel slices', () => {
  it('fills with unique slices, deduping labels loosely', () => {
    expect(unique(fill(tuning.challenge.themes, 'Dragons'))).toBe(true);
    expect(unique(fill(['A', 'a ', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'], 'B'))).toBe(true);
    // Commander decoy pools of any size (14 used to repeat with stride 7).
    for (let n = 11; n < 45; n++) {
      const pool = Array.from({ length: n }, (_, i) => `Cmdr ${i}`);
      expect(unique(fill(pool, 'Pick'))).toBe(true);
    }
  });
  it('landing a value already on the wheel never shows it twice', () => {
    let items = fill(tuning.challenge.themes, 'Spellslinger');
    for (const v of ['Dragons', 'Dragons', 'Mill', 'dragons', 'Spellslinger', 'Voltron']) {
      for (let k = 0; k < items.length; k++) {
        items = place(items, k, v, tuning.challenge.themes);
        expect(unique(items)).toBe(true);
        expect(items[k]).toBe(v);
      }
    }
  });
  it('a value from outside the decoy list still lands once', () => {
    const items = place(fill(tuning.challenge.themes, 'Dragons'), 6, 'Cascade', tuning.challenge.themes);
    expect(unique(items)).toBe(true);
  });
  it('a tiny pool (Partner with) still fills every slice', () => {
    expect(fill([], 'Pir')).toEqual(Array(12).fill('Pir'));
  });
});

describe('wheel labels', () => {
  it('keeps short labels on one line', () => {
    expect(labelLines('Dragons', 16)).toEqual(['Dragons']);
  });
  it('breaks a long name at a space instead of cutting it short', () => {
    expect(labelLines('Hakoda, Selfless Commander', 18)).toEqual(['Hakoda, Selfless', 'Commander']);
  });
  it('only shortens what does not fit on two lines', () => {
    const lines = labelLines('Ishai, Ojutai Dragonspeaker of the Long Silent Mountain', 16);
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.length <= 16)).toBe(true);
    expect(lines[1].endsWith('…')).toBe(true);
  });
  it('shortens one very long word', () => {
    expect(labelLines('Supercalifragilistic', 8)).toEqual(['Superca…']);
  });
});
