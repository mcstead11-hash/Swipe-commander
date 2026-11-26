import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { planFinish, applyAdds } from '../src/engine/finish';
import { biggestGap } from '../src/engine/balance';
import { deckStats } from '../src/engine/stats';
import { rank, pickFeed } from '../src/engine/score';
import type { Card } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const B = { identity: ['B'] as Card['identity'], manaCost: '{1}{B}' };
const cmdr = card('Bal Cmdr', { typeLine: 'Legendary Creature — Zombie', ...B, mv: 3 });
const theme = Array.from({ length: 70 }, (_, i) => card('Zombie ' + i, { ...B, typeLine: 'Creature — Zombie', oracle: 'Other Zombies you control get +1/+1.', mv: (i % 5) + 1 }));
const removal = Array.from({ length: 12 }, (_, i) => card('Kill ' + i, { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', mv: 2 }));
const swamp = card('Swamp', { typeLine: 'Basic Land — Swamp', isLand: true, producedMana: ['B'], mv: 0, manaCost: '' });
seedCards([cmdr, ...theme, ...removal, swamp]);
const main = (names: string[]) => names.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }));

describe('balance while swiping', () => {
  it('finds the role you are furthest behind on, scaled to progress', () => {
    const d = deck({ commanders: ['Bal Cmdr'], cards: main(theme.slice(0, 40).map((c) => c.name)) });
    expect(biggestGap(deckStats(d), baseline, ['B'])?.role).toBe('removal');
    const early = deck({ commanders: ['Bal Cmdr'], cards: main(theme.slice(0, 3).map((c) => c.name)) });
    expect(biggestGap(deckStats(early), baseline, ['B'])).toBeUndefined();
  });

  it('every 5th card in the feed is a gap filler', () => {
    const d = deck({ commanders: ['Bal Cmdr'], swipeCount: 4, cards: main(theme.slice(0, 40).map((c) => c.name)) });
    const stats = deckStats(d);
    const ranked = rank([...theme, ...removal], new Map(), { deck: d, stats, baseline, settings }, ['B']);
    expect(pickFeed(ranked, d, null, () => 0.99, 0, 1, 'removal')!.roles).toContain('removal');
    const other = { ...d, swipeCount: 5 };
    expect(pickFeed(ranked, other, null, () => 0.99, 0, 1, 'removal')).toBe(pickFeed(ranked, other, null, () => 0.99, 0, 1));
  });
});

describe('finish offers balance swaps', () => {
  it('a full deck with no removal gets optional swaps that never cut vision picks', () => {
    const cards = [...main(theme.slice(0, 63).map((c) => c.name)), { name: 'Swamp', qty: 36, board: 'main' as const, addedBy: 'lands' as const }];
    const d = deck({ commanders: ['Bal Cmdr'], cards, vision: { picks: ['Zombie 0'], features: [] } });
    const plan = planFinish({ deck: d, baseline, settings, pool: new Map(), poolCards: [...theme, ...removal], landCards: [swamp], identity: ['B'], combos: { included: [], almost: [] } });
    expect(plan.adds).toEqual([]);
    expect(plan.swaps.length).toBeGreaterThan(0);
    expect(plan.swaps.every((s) => s.add.startsWith('Kill') && s.cut !== 'Zombie 0')).toBe(true);
    const after = applyAdds(d.cards, plan.swaps.map((s) => ({ name: s.add, qty: 1 })), plan.swaps.map((s) => s.cut));
    expect(deckStats({ ...d, cards: after }).size).toBe(100);
  });
});

describe('finish always reaches 100', () => {
  it('fills to 100 when the last spell it adds is a spell // land card', () => {
    const mdfcs = Array.from({ length: 6 }, (_, i) => card('Flip ' + i + ' // Flip Land ' + i, { ...B, typeLine: 'Instant // Land', isMdfcLand: true, producedMana: ['B'], oracle: 'Destroy target creature.', mv: 2 }));
    seedCards(mdfcs);
    const cards = [...main(theme.slice(0, 58).map((c) => c.name)), ...main(mdfcs.slice(0, 3).map((c) => c.name))];
    const d = deck({ commanders: ['Bal Cmdr'], cards });
    const plan = planFinish({ deck: d, baseline, settings, pool: new Map(), poolCards: mdfcs.slice(3), landCards: [swamp], identity: ['B'], combos: { included: [], almost: [] } });
    expect(plan.adds.some((a) => a.name.startsWith('Flip'))).toBe(true);
    expect(deckStats({ ...d, cards: applyAdds(d.cards, plan.adds) }).size).toBe(100);
  });
});
