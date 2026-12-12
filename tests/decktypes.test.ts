import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { analyze, deckTypeCounts } from '../src/engine/analytics';
import { card, deck, baseline } from './fixtures';

seedCards([
  card('Cmdr', { typeLine: 'Legendary Creature — Elf', mv: 3 }),
  card('Grizzly Bears', { typeLine: 'Creature — Bear', mv: 2 }),
  card('Golem', { typeLine: 'Artifact Creature — Golem', mv: 5 }),
  card('Bolt', { typeLine: 'Instant', mv: 1 }),
  card('Forest', { typeLine: 'Basic Land — Forest', mv: 0, isLand: true }),
  card('Bala Ged Recovery // Bala Ged Sanctuary', { typeLine: 'Sorcery // Land', mv: 3 }),
]);

describe('Deck tab type chips', () => {
  it('match the Stats card type counts (front face, no lands, no commanders, copies counted)', () => {
    const d = deck({
      commanders: ['Cmdr'],
      cards: [
        { name: 'Cmdr', qty: 1, board: 'main' },
        { name: 'Grizzly Bears', qty: 2, board: 'main' },
        { name: 'Golem', qty: 1, board: 'main' },
        { name: 'Bolt', qty: 1, board: 'maybe' },
        { name: 'Forest', qty: 30, board: 'main' },
        { name: 'Bala Ged Recovery // Bala Ged Sanctuary', qty: 1, board: 'main' },
      ] as never,
    });
    const chips = deckTypeCounts(d);
    expect(chips).toEqual(analyze(d, baseline, ['G']).types);
    expect(chips.map((x) => [x.label, x.count])).toEqual([['Creature', 3], ['Sorcery', 1], ['Artifact', 1]]);
  });
});
