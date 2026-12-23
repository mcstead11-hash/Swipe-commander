import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { seedCards } from '../src/data/cards';
import { curveByType, TYPES } from '../src/engine/analytics';
import { card, deck } from './fixtures';

seedCards([
  card('CT Cmdr', { typeLine: 'Legendary Creature — Elf', mv: 3 }),
  card('CT Bear', { typeLine: 'Creature — Bear', mv: 2 }),
  card('CT Golem', { typeLine: 'Artifact Creature — Golem', mv: 8 }),
  card('CT Sword', { typeLine: 'Artifact — Equipment', mv: 2 }),
  card('CT Bolt', { typeLine: 'Instant', mv: 1 }),
  card('CT Forest', { typeLine: 'Basic Land — Forest', mv: 0, isLand: true }),
]);
const d = deck({ commanders: ['CT Cmdr'], cards: [
  { name: 'CT Cmdr', qty: 1, board: 'main' }, { name: 'CT Bear', qty: 3, board: 'main' }, { name: 'CT Golem', qty: 1, board: 'main' },
  { name: 'CT Sword', qty: 1, board: 'main' }, { name: 'CT Bolt', qty: 1, board: 'main' }, { name: 'CT Forest', qty: 9, board: 'main' },
] as never });

describe('mana curve by card type', () => {
  it('stacks the picked types, whatever order they were tapped in', () => {
    const c = curveByType(d, ['Instant', 'Creature']);
    expect(c.stacks.map((s) => s.label)).toEqual(['Creature', 'Instant']);
    expect(c.stacks[0].counts).toEqual([0, 0, 3, 0, 0, 0, 1]);
    expect(c.counts).toEqual([0, 1, 3, 0, 0, 0, 1]);
    expect(c.cards[2].map((x) => x.name)).toEqual(['CT Bear']);
    expect(c.avgMv).toBeCloseTo((1 + 6 + 8) / 5);
    expect(c.shared).toEqual([]);
  });

  it('counts an artifact creature once with both on, and as an artifact with only artifacts on', () => {
    const both = curveByType(d, ['Artifact', 'Creature']);
    expect(both.counts).toEqual([0, 0, 4, 0, 0, 0, 1]);
    expect(both.stacks.find((s) => s.label === 'Artifact')!.counts[6]).toBe(0);
    expect(both.shared).toEqual([['Creature', 'Artifact']]);
    expect(curveByType(d, ['Artifact']).counts).toEqual([0, 0, 1, 0, 0, 0, 1]);
  });

  it('every type can be stacked and has a color', () => {
    expect(curveByType(d, TYPES).stacks).toHaveLength(TYPES.length);
    const css = readFileSync('src/ui/styles.css', 'utf8');
    for (const t of TYPES) expect(css).toContain(`--type-${t.toLowerCase()}:`);
  });
});
