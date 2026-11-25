import { describe, it, expect } from 'vitest';
import { commanderQuery, pickLeastPlayed, rollTheme } from '../src/engine/challenge';
import { tuning } from '../src/config/tuning';
import { card } from './fixtures';

describe('challenge', () => {
  it('builds commander queries from filters', () => {
    expect(commanderQuery({ colors: [], exactColors: false })).toBe('is:commander legal:commander -t:background');
    expect(commanderQuery({ colors: ['B', 'G'], exactColors: true, maxPrice: 5 })).toBe('is:commander legal:commander -t:background id=bg usd<=5');
    expect(commanderQuery({ colors: ['U'], exactColors: false })).toContain('id<=u');
  });
  it('keeps the least played roll', () => {
    const a = card('A', { edhrecRank: 100 });
    const b = card('B', { edhrecRank: 9000 });
    const c = card('C', { edhrecRank: null });
    expect(pickLeastPlayed([a, b])?.name).toBe('B');
    expect(pickLeastPlayed([a, c, b])?.name).toBe('C');
    expect(pickLeastPlayed([])).toBeUndefined();
  });
  it('rolls a theme from the list and avoids repeating', () => {
    const first = tuning.challenge.themes[0];
    expect(rollTheme(undefined, () => 0)).toBe(first);
    expect(rollTheme(undefined, () => 0, first)).not.toBe(first);
  });
  it('can draw the theme from the commander', () => {
    const cmdr = card('Mill Lord', { typeLine: 'Legendary Creature', oracle: 'Whenever you attack, each opponent mills three cards.' });
    const t = rollTheme(cmdr, () => 0);
    expect(typeof t).toBe('string');
    expect(t.length).toBeGreaterThan(0);
  });
});
