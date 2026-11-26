import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { biggestGap } from '../src/engine/balance';
import { card, deck, baseline } from './fixtures';

const U = { identity: ['U'] as const, manaCost: '{1}{U}' };
seedCards([
  card('Blue Cmdr', { typeLine: 'Legendary Creature — Merfolk', identity: ['U'] }),
  card('Red Cmdr', { typeLine: 'Legendary Creature — Goblin', identity: ['R'] }),
  ...Array.from({ length: 6 }, (_, i) => card('Nope ' + i, { ...U, identity: ['U'], typeLine: 'Instant', oracle: 'Counter target spell.' })),
  ...Array.from({ length: 4 }, (_, i) => card('Zap ' + i, { typeLine: 'Instant', oracle: 'Destroy target creature.' })),
]);
const main = (names: string[]) => names.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));
const list = [...Array.from({ length: 6 }, (_, i) => 'Nope ' + i), ...Array.from({ length: 4 }, (_, i) => 'Zap ' + i)];

describe('counterspells count toward removal in blue', () => {
  it('each counterspell past the first 2 counts as half a removal', () => {
    const s = deckStats(deck({ commanders: ['Blue Cmdr'], cards: main(list) }));
    expect(s.roles.counter).toBe(6);
    expect(s.removalFromCounters).toBe(2);
    expect(s.roles.removal).toBe(6);
  });
  it('is capped and only applies to blue decks', () => {
    seedCards(Array.from({ length: 14 }, (_, i) => card('More Nope ' + i, { identity: ['U'], typeLine: 'Instant', oracle: 'Counter target spell.' })));
    const s = deckStats(deck({ commanders: ['Blue Cmdr'], cards: main(Array.from({ length: 14 }, (_, i) => 'More Nope ' + i)) }));
    expect(s.removalFromCounters).toBe(4);
    expect(deckStats(deck({ commanders: ['Red Cmdr'], cards: main(list) })).removalFromCounters).toBe(0);
  });
  it('a counter-heavy blue deck is no longer chased for removal as hard', () => {
    const blue = biggestGap(deckStats(deck({ commanders: ['Blue Cmdr'], cards: main(list) })), baseline, ['U']);
    expect(blue?.role === 'removal' ? blue.have : 99).toBeGreaterThanOrEqual(6);
  });
});
