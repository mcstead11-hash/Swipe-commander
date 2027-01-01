import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { notePoint, ownership, valueChange, owns, ownedSet } from '../src/engine/collection';
import { addRow, priceMove } from '../src/data/priceHistory';
import { card } from './fixtures';
import type { DeckCard } from '../src/data/types';

seedCards([
  card('Sol Ring', { typeLine: 'Artifact', priceUsd: 1.5 }),
  card('Rhystic Study', { typeLine: 'Enchantment', priceUsd: 30 }),
  card('Opt', { typeLine: 'Instant', priceUsd: 0.25 }),
  card('Island', { typeLine: 'Basic Land — Island', isLand: true, priceUsd: 0.1 }),
]);
const dc = (name: string, qty = 1, board: DeckCard['board'] = 'main'): DeckCard => ({ name, qty, board, addedBy: 'search' });

describe('Collection: owned vs missing', () => {
  const deck = { commanders: ['Talrand'], cards: [dc('Sol Ring'), dc('Rhystic Study'), dc('Opt'), dc('Island', 30), dc('Opt', 1, 'side')] };
  it('counts the 100 (no basics, no Sideboard), missing priciest first', () => {
    const o = ownership(deck, ['sol ring', 'Talrand'], 'usd');
    expect(o.total).toBe(4);
    expect(o.owned).toBe(2);
    expect(o.missing.map((l) => l.name)).toEqual(['Rhystic Study', 'Opt']);
    expect(o.missingCost).toBeCloseTo(30.25);
    expect(owns(ownedSet(['Sol Ring']), 'Island')).toBe(true);
  });
});

describe('Deck value over time', () => {
  const day = (d: number) => Date.UTC(2026, 11, d, 12);
  it('keeps one point a day and folds flat runs', () => {
    let log = notePoint(undefined, 100, 'usd', day(1));
    log = notePoint(log, 101, 'usd', day(1));
    expect(log).toEqual([{ d: '2026-12-01', v: 101, c: 'usd' }]);
    log = notePoint(log, 101, 'usd', day(2));
    log = notePoint(log, 101, 'usd', day(3));
    expect(log!.map((p) => p.d)).toEqual(['2026-12-01', '2026-12-03']);
    log = notePoint(log, 120, 'usd', day(4));
    expect(valueChange(log, 'usd')).toMatchObject({ diff: 19 });
    expect(valueChange(log, 'eur')).toBeNull();
    expect(notePoint(log, 120, 'usd', day(4))).toBe(log);
  });
});

describe('Card price history', () => {
  it('adds a row when the price moves and reports where it came from', () => {
    let rows = addRow(undefined, ['2026-12-01', 2, 1.8]);
    rows = addRow(rows, ['2026-12-08', 2, 1.8]);
    expect(rows).toHaveLength(1);
    rows = addRow(rows, ['2026-12-15', 3, 2.5]);
    expect(priceMove(rows, 'usd', 3)).toEqual({ was: 2, day: '2026-12-01', now: 3 });
    expect(priceMove([['2026-12-01', 2, null]], 'usd', 2)).toBeNull();
    expect(priceMove(rows, 'usd', null)).toBeNull(); // no price now: nothing to compare
  });
});
