import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { upgradePairs } from '../src/engine/upgrade';
import { goalVision } from '../src/engine/goal';
import { deckStats } from '../src/engine/stats';
import type { Card } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck, settings, baseline } from './fixtures';

const B = { identity: ['B'] as Card['identity'], manaCost: '{1}{B}' };
const cmdr = card('Up Cmdr', { typeLine: 'Legendary Creature — Zombie', ...B, mv: 3 });
const theme = Array.from({ length: 50 }, (_, i) => card('Shambler ' + i, { ...B, typeLine: 'Creature — Zombie', oracle: 'Other Zombies you control get +1/+1.', mv: (i % 5) + 1 }));
const removal = Array.from({ length: 12 }, (_, i) => card('Snuff ' + i, { ...B, typeLine: 'Instant', oracle: 'Destroy target creature.', mv: 2 }));
seedCards([cmdr, ...theme, ...removal]);
// Shambler 0-9 are the weakest (no EDHREC signal); the rest are well played.
const pool = new Map<string, Candidate>([...removal, ...theme].map((c, i) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Shambler') && i - 12 < 10 ? 0 : 0.5 }, reasons: [] }]));
const base = deck({ commanders: ['Up Cmdr'], cards: [...theme].reverse().map((c) => ({ name: c.name, qty: 1, board: 'main' as const, addedBy: 'import' as const })) });

describe('upgrade mode', () => {
  it('"more removal" adds removal in place of the weakest off-goal cards', () => {
    const d = { ...base, vision: { picks: [], features: [], ...goalVision('more removal', [...theme, ...removal]) } };
    const pairs = upgradePairs('custom', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set(), 5);
    expect(pairs.length).toBe(5);
    expect(pairs.every((p) => p.add.card.name.startsWith('Snuff'))).toBe(true);
    const cut = pairs.map((p) => Number(p.cut.card.name.split(' ')[1]));
    expect(cut.every((n) => n < 10)).toBe(true);
  });

  it('never offers to cut a 🎯 card', () => {
    const d = { ...base, vision: { picks: [], features: [], perfect: ['Shambler 3'] } };
    const pairs = upgradePairs('powerUp', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set(), 30);
    expect(pairs.some((p) => p.cut.card.name === 'Shambler 3' || p.alts.some((a) => a.card.name === 'Shambler 3'))).toBe(false);
  });

  it('power up only offers clear upgrades', () => {
    const d = { ...base };
    const pairs = upgradePairs('powerUp', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set(), 30);
    expect(pairs.length).toBeGreaterThan(0);
    expect(pairs.every((p) => p.add.score >= p.cut.score + 1)).toBe(true);
  });

  it('Best Swaps fixes a light role first: removal in for the weakest no-job cards', () => {
    const d = { ...base }; // 50 Zombies, no removal at all
    const pairs = upgradePairs('best', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set(), 5);
    expect(pairs.length).toBe(5);
    expect(pairs.every((p) => p.add.card.name.startsWith('Snuff'))).toBe(true);
    expect(pairs[0].note).toMatch(/^Light on removal \(0 of \d+\)$/);
    expect(new Set(pairs.map((p) => p.cut.card.name)).size).toBe(5);
  });

  it('Best Swaps: keeping your card passes on that add, not just that cut', () => {
    const d = { ...base };
    const first = upgradePairs('best', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set(), 1)[0];
    const next = upgradePairs('best', pool, removal, { deck: d, stats: deckStats(d), baseline, settings }, ['B'], new Set([first.cut.card.name + '>' + first.add.card.name]), 5);
    expect(next.some((p) => p.add.card.name === first.add.card.name)).toBe(false);
  });
});

describe('reading Pauper from an imported list', async () => {
  const { looksPauper } = await import('../src/engine/pauper');
  const common = (n: string) => card(n, { ...B, rarity: 'common', legalPauper: true });
  it('all commons = Pauper, one rare = not, too many unknown names = not', () => {
    const list = Array.from({ length: 10 }, (_, i) => common('C ' + i));
    expect(looksPauper(list, 10)).toBe(true);
    expect(looksPauper([...list, card('Rare', { ...B, rarity: 'rare', legalPauper: false })], 11)).toBe(false);
    expect(looksPauper(list.slice(0, 5), 10)).toBe(false);
  });
});

describe('cut, then refill', async () => {
  const { maybeCandidates } = await import('../src/engine/maybeFeed');
  it('a card you cut to the Maybe pile is not offered straight back', () => {
    const d = { ...base, cards: [...base.cards.slice(1), { name: 'Shambler 49', qty: 1, board: 'maybe' as const, addedBy: 'import' as const }],
      history: [{ kind: 'cut' as const, name: 'Shambler 49', before: base.cards[0], toMaybe: true }] };
    expect(maybeCandidates(d, deckStats(d), ['B']).map((c) => c.name)).not.toContain('Shambler 49');
  });
});
