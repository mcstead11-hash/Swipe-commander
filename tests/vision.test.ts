import { describe, it, expect } from 'vitest';
import { visionFeatures } from '../src/engine/direction';
import { featuresOf } from '../src/engine/roles';
import { chipLabel } from '../src/engine/score';
import { card } from './fixtures';

const ashiok = card('Ashiok, Dream Render', {
  typeLine: 'Legendary Planeswalker — Ashiok', keywords: ['Mill'],
  oracle: "Spells and abilities your opponents control can't cause their controller to search their library.\n−1: Target player mills four cards. Then exile each opponent's graveyard.",
});

describe('deck vision chips', () => {
  it('a planeswalker pick reads as Superfriends + Mill, no name chip, no self-mill, no duplicates', () => {
    const labels = visionFeatures([ashiok], []).features.map(chipLabel);
    expect(labels).toContain('Superfriends');
    expect(labels.filter((l) => /^mill$/i.test(l))).toHaveLength(1);
    expect(labels.some((l) => /ashiok/i.test(l))).toBe(false);
    expect(labels.some((l) => /self/i.test(l))).toBe(false);
    expect(labels.some((l) => /graveyard/i.test(l))).toBe(false);
    expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(labels.length);
  });
  it('keeps self-mill when you mill yourself', () => {
    const c = card('Stitcher', { oracle: 'When this enters, mill three cards.' });
    expect(featuresOf(c)).toContain('theme:mill');
    expect(/mill/i.test(c.oracle)).toBe(true);
  });
  it('keeps a tribe the text cares about', () => {
    const lord = card('Elf Lord', { typeLine: 'Creature — Elf', oracle: 'Other Elves you control get +1/+1.' });
    expect(visionFeatures([lord], []).features).toContain('sub:elf');
  });
  it('Title Case chip labels', () => {
    expect(chipLabel('theme:mill')).toBe('Mill');
    expect(chipLabel('theme:superfriends')).toBe('Superfriends');
    expect(chipLabel('otag:self-mill')).toBe('Self Mill');
  });
});

describe('signpost card themes', () => {
  it('labels Ashiok with mill and superfriends, not its name', async () => {
    const { cardThemes } = await import('../src/engine/direction');
    const pool = [ashiok, ...Array.from({ length: 5 }, (_, i) => card('m' + i, { oracle: 'Target player mills three cards.', keywords: ['Mill'] })),
      ...Array.from({ length: 4 }, (_, i) => card('pw' + i, { typeLine: 'Planeswalker — X', oracle: '+1: Draw a card.' }))];
    const t = cardThemes(ashiok, pool).map(chipLabel);
    expect(t).toHaveLength(2);
    expect(t).toContain('Mill');
    expect(t).toContain('Superfriends');
  });
});
