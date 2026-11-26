import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { biggestGap } from '../src/engine/balance';
import { scoreCard } from '../src/engine/score';
import { card, deck, baseline, settings } from './fixtures';

const control = { picks: [], features: [], goalFeatures: ['role:counter'] };

const U = { identity: ['U'] as const, manaCost: '{1}{U}' };
seedCards([
  card('Blue Cmdr', { typeLine: 'Legendary Creature — Merfolk', identity: ['U'] }),
  card('Red Cmdr', { typeLine: 'Legendary Creature — Goblin', identity: ['R'] }),
  ...Array.from({ length: 6 }, (_, i) => card('Nope ' + i, { ...U, identity: ['U'], typeLine: 'Instant', oracle: 'Counter target spell.' })),
  ...Array.from({ length: 4 }, (_, i) => card('Zap ' + i, { typeLine: 'Instant', oracle: 'Destroy target creature.' })),
]);
const main = (names: string[]) => names.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));
const list = [...Array.from({ length: 6 }, (_, i) => 'Nope ' + i), ...Array.from({ length: 4 }, (_, i) => 'Zap ' + i)];

describe('counterspells count toward removal in blue control decks', () => {
  it('each counterspell past the first 2 counts as half a removal', () => {
    const s = deckStats(deck({ commanders: ['Blue Cmdr'], vision: control, cards: main(list) }));
    expect(s.roles.counter).toBe(6);
    expect(s.removalFromCounters).toBe(2);
    expect(s.roles.removal).toBe(6);
  });
  it('is capped, and only applies to blue decks that are explicitly control', () => {
    seedCards(Array.from({ length: 14 }, (_, i) => card('More Nope ' + i, { identity: ['U'], typeLine: 'Instant', oracle: 'Counter target spell.' })));
    const s = deckStats(deck({ commanders: ['Blue Cmdr'], vision: control, cards: main(Array.from({ length: 14 }, (_, i) => 'More Nope ' + i)) }));
    expect(s.removalFromCounters).toBe(4);
    expect(deckStats(deck({ commanders: ['Red Cmdr'], vision: control, cards: main(list) })).removalFromCounters).toBe(0);
    const plain = deckStats(deck({ commanders: ['Blue Cmdr'], cards: main(list) }));
    expect(plain.removalFromCounters).toBe(0);
    expect(plain.roles.removal).toBe(4);
  });
  it('a counter-heavy control deck is no longer chased for removal as hard', () => {
    const d = deck({ commanders: ['Blue Cmdr'], vision: control, cards: main(list) });
    const blue = biggestGap(deckStats(d), baseline, ['U'], d);
    expect(blue?.role === 'removal' ? blue.have : 99).toBeGreaterThanOrEqual(6);
  });

  it('an ordinary blue deck leans toward removal over more counterspells', () => {
    const d = deck({ commanders: ['Blue Cmdr'], cards: main(list) });
    const st = deckStats(d);
    const extra = card('Extra Nope', { identity: ['U'], typeLine: 'Instant', oracle: 'Counter target spell.' });
    const kill = card('Extra Zap', { typeLine: 'Instant', oracle: 'Destroy target creature.' });
    seedCards([extra, kill]);
    expect(scoreCard(extra, undefined, { deck: d, stats: st, baseline, settings }).signals.extraCounter).toBe(1);
    const c = deck({ commanders: ['Blue Cmdr'], vision: control, cards: main(list) });
    expect(scoreCard(extra, undefined, { deck: c, stats: deckStats(c), baseline, settings }).signals.extraCounter).toBeUndefined();
  });
});
