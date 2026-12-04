import { describe, it, expect } from 'vitest';
import { definingThemes, themeLabel } from '../src/engine/themes';
import { lookingForSummary } from '../src/engine/lookingForSummary';
import { card } from './fixtures';

const canker = card('Cankerbloom', { typeLine: 'Creature — Phyrexian Fungus', keywords: ['Proliferate'], manaCost: '{1}{G}', mv: 2,
  oracle: '{1}, Sacrifice Cankerbloom: Choose one —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)' });

describe('card details show real themes, not just roles', () => {
  it('Cankerbloom reads as Proliferate', () => {
    expect(definingThemes(canker).map(themeLabel)).toContain('Proliferate');
  });
  it('the 🎯 footnote names each theme once, no raw phrases', () => {
    const s = lookingForSummary(canker, ['removal']);
    expect(s.themes).toEqual(['Proliferate']);
    expect(s.tags).toEqual(['Removal']);
  });
  it('tags already named as a theme are not repeated', () => {
    const s = lookingForSummary(canker, ['removal', 'synergy-proliferate']);
    expect(s.themes).toEqual(['Proliferate']);
    expect(s.tags).toEqual(['Removal']);
  });
});
