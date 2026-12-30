import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { groupCards, groupOf } from '../src/engine/deckPage';
import { card } from './fixtures';
import type { DeckCard } from '../src/data/types';

seedCards([
  card('Grizzly Bears', { typeLine: 'Creature — Bear', mv: 2 }),
  card('Artifact Creature Guy', { typeLine: 'Artifact Creature — Golem', mv: 5 }),
  card('Big Spell', { typeLine: 'Sorcery', mv: 9 }),
  card('Lightning Bolt', { typeLine: 'Instant', mv: 1, oracle: 'Lightning Bolt deals 3 damage to any target.' }),
  card('Forest', { typeLine: 'Basic Land — Forest', mv: 0, isLand: true }),
  card('Darksteel Citadel', { typeLine: 'Artifact Land', mv: 0, isLand: true }),
  card('Dryad Arbor', { typeLine: 'Land Creature — Forest Dryad', mv: 0, isLand: true }),
  card('Urza\'s Saga', { typeLine: 'Enchantment Land — Urza\'s Saga', mv: 0, isLand: true }),
  card('Bala Ged Recovery // Bala Ged Sanctuary', { typeLine: 'Sorcery // Land', mv: 3 }),
]);
const dc = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main' } as DeckCard);

describe('Deck tab grouping', () => {
  it('groups by front-face type in deck-site order, with counts that include copies', () => {
    const g = groupCards([dc('Forest', 10), dc('Big Spell'), dc('Grizzly Bears'), dc('Artifact Creature Guy'), dc('Bala Ged Recovery // Bala Ged Sanctuary')], 'type', 'mv');
    expect(g.map((x) => x.key)).toEqual(['Creatures', 'Sorceries', 'Lands']);
    expect(g[0].cards.map((c) => c.name)).toEqual(['Grizzly Bears', 'Artifact Creature Guy']);
    expect(g[1].count).toBe(2); // the MDFC counts as its spell face
    expect(g[2].count).toBe(10);
  });
  it('puts every card with a land front face under Lands (artifact lands, Dryad Arbor, enchantment lands)', () => {
    for (const n of ['Darksteel Citadel', 'Dryad Arbor', "Urza's Saga"]) {
      const g = groupCards([dc(n)], 'type', 'mv');
      expect(g.map((x) => x.key)).toEqual(['Lands']);
    }
  });
  it('groups by mana value with lands last and 7+ together', () => {
    expect(groupOf(undefined, 'mv').key).toBe('Other');
    const g = groupCards([dc('Forest'), dc('Big Spell'), dc('Lightning Bolt')], 'mv', 'name');
    expect(g.map((x) => x.key)).toEqual(['Mana Value 1', 'Mana Value 7+', 'Lands']);
  });
  it('sorts by name when asked', () => {
    const g = groupCards([dc('Lightning Bolt'), dc('Big Spell')], 'type', 'name');
    expect(g.flatMap((x) => x.cards.map((c) => c.name))).toEqual(['Lightning Bolt', 'Big Spell']);
    expect(groupCards([dc('Grizzly Bears'), dc('Artifact Creature Guy')], 'type', 'name')[0].cards[0].name).toBe('Artifact Creature Guy');
  });
});

describe('Deck tab commanders', () => {
  it('leaves commanders out of the card groups (the art header shows them)', async () => {
    const { deckGroups } = await import('../src/engine/deckPage');
    const g = deckGroups([dc('Grizzly Bears'), dc('Artifact Creature Guy'), { ...dc('Big Spell'), board: 'maybe' } as DeckCard], ['Artifact Creature Guy'], 'type', 'mv');
    expect(g.map((x) => x.key)).toEqual(['Creatures']);
    expect(g[0].cards.map((c) => c.name)).toEqual(['Grizzly Bears']);
    expect(g.some((x) => x.key.startsWith('Commander'))).toBe(false);
  });
  it('opens the commander under the tap; partners split the header in halves', async () => {
    const { heroPick } = await import('../src/ui/DeckView');
    const rect = { left: 10, width: 200 };
    expect(heroPick(['Solo'], 190, rect)).toBe('Solo');
    expect(heroPick(['Left', 'Right'], 50, rect)).toBe('Left');
    expect(heroPick(['Left', 'Right'], 150, rect)).toBe('Right');
    expect(heroPick(['Left', 'Right'], 999, rect)).toBe('Right');
    expect(heroPick(['Left', 'Right'], 0, rect)).toBe('Left');
  });
});
