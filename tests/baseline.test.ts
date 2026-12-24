import { describe, it, expect, vi, beforeAll } from 'vitest';
import { card } from './fixtures';
import type { Card } from '../src/data/types';

const db: Card[] = [
  card('Plains', { typeLine: 'Basic Land — Plains', isLand: true }),
  card('Pentarch Ward', { typeLine: 'Enchantment — Aura', oracle: 'Enchant creature\nWhen this Aura enters, draw a card.\nEnchanted creature has protection from the color of your choice.' }),
  card('Mesa Enchantress', { typeLine: 'Creature — Human Druid', oracle: 'Whenever you cast an enchantment spell, you may draw a card.' }),
  card('Harmonize', { typeLine: 'Sorcery', oracle: 'Draw three cards.' }),
  card('Rampant Growth', { typeLine: 'Sorcery', oracle: 'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.' }),
  card('Idyllic Tutor', { typeLine: 'Sorcery', oracle: 'Search your library for an enchantment card, reveal it, put it into your hand, then shuffle.' }),
  card('Spikefield Hazard', { typeLine: 'Instant // Land', oracle: 'Spikefield Hazard deals 1 damage to any target.\n//\nAs this enters, you may pay 3 life.', isMdfcLand: true }),
];
vi.mock('../src/data/cards', async (orig) => {
  const real: any = await orig();
  return {
    ...real,
    getCards: async (names: string[]) => new Map(db.filter((c) => names.map(real.norm).includes(real.norm(c.name))).map((c) => [real.norm(c.name), c])),
    search: vi.fn(async () => []),
  };
});

import { computeBaseline } from '../src/engine/baseline';
import { heuristicRoles, loadRoleIndex } from '../src/engine/roles';
import { search } from '../src/data/cards';

describe('favorite deck baseline', () => {
  let b: Awaited<ReturnType<typeof computeBaseline>>;
  beforeAll(async () => {
    b = await computeBaseline([
      { id: 'a', name: 'A', source: 'import', commanders: ['Cmdr'], cards: [{ name: 'Plains', qty: 36 }, { name: 'Harmonize', qty: 1 }, { name: 'Mesa Enchantress', qty: 1 }, { name: 'Pentarch Ward', qty: 1 }, { name: 'Spikefield Hazard', qty: 1 }] },
      { id: 'b', name: 'B', source: 'import', commanders: ['Cmdr'], cards: [{ name: 'Plains', qty: 34 }, { name: 'Harmonize', qty: 1 }, { name: 'Rampant Growth', qty: 1 }, { name: 'Idyllic Tutor', qty: 1 }] },
    ] as any);
  });
  it('averages per deck instead of summing', () => {
    expect(b.deckCount).toBe(2);
    expect(b.roles.draw).toBe(Math.round(3 / 2)); // Harmonize x2 + Mesa; Pentarch Ward is a cantrip
  });
  it('counts real lands plus each MDFC land', () => {
    expect(b.lands).toBe(Math.round((36 + 1 + 34) / 2));
  });
  it('does not count land tutors as tutors', () => {
    expect(b.roles.tutor).toBe(Math.round(1 / 2));
    expect(heuristicRoles(db.find((c) => c.name === 'Rampant Growth')!)).toEqual(['ramp']);
  });
});

describe('role tagging', () => {
  const t = (oracle: string) => heuristicRoles(card('X', { typeLine: 'Enchantment — Aura', oracle }));
  it('skips one-shot cantrips but keeps repeatable draw', () => {
    expect(t('When enchanted creature dies, draw a card.')).not.toContain('draw');
    expect(t('Whenever enchanted creature attacks, draw a card.')).toContain('draw');
    expect(t('{2}, {T}: Draw a card.')).toContain('draw');
    expect(t('When this enters, draw two cards.')).toContain('draw');
    expect(t('Draw a card for each creature you control.')).toContain('draw');
  });
  it('gives the role cards again when a deck in the same colors is opened again', async () => {
    const wipe = card('Big Wipe', { typeLine: 'Sorcery', oracle: 'Everyone goes home.' });
    const was = (search as any).getMockImplementation();
    (search as any).mockImplementation(async (q: string) => (q.includes('otag:board-wipe') && !q.includes('-otag:board-wipe') ? [wipe] : []));
    const first = await loadRoleIndex(['W']);
    const again = await loadRoleIndex(['W']);
    (search as any).mockImplementation(was);
    expect(first.map((c) => c.name)).toEqual(['Big Wipe']);
    expect(again).toEqual(first);
  });
  it('excludes land tutors, cantrips and sweepers from the otag role searches', async () => {
    await loadRoleIndex(['G']);
    const qs = (search as any).mock.calls.map((c: any[]) => c[0] as string);
    expect(qs.find((q: string) => q.includes('otag:tutor'))).toContain('-otag:tutor-land');
    expect(qs.find((q: string) => q.includes('otag:draw'))).toContain('-otag:cantrip');
    expect(qs.find((q: string) => q.includes('otag:spot-removal'))).toContain('-otag:sweeper');
    expect(qs.join(' ')).not.toContain('card-advantage');
  });
});
