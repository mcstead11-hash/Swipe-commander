import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { count, dayLabel, fillDays, readAppStats, share } from '../src/engine/appStats';

describe('app stats', () => {
  it('is nothing for an account the server refuses', () => {
    expect(readAppStats(null)).toBeUndefined();
  });

  it('reads totals field by field and names where decks stop', () => {
    const s = readAppStats({
      to: '2026-12-25', people: 5, swipers: 4, yes: 3, no: 'x', maybe: -1,
      days: [{ day: '2026-12-23', swipes: 2, people: 1 }, { day: 'soon', swipes: 9 }, null],
      loved: [{ card: ' Sol Ring ', yes: 3, people: 2 }, { card: 7 }, null], skipped: 'x',
      decks: 6, stops: { finished: { decks: 2 }, going: { decks: 1 }, u25: { decks: 3, people: 2 }, surprise: { decks: 9 } },
    })!;
    expect(s).toMatchObject({ people: 5, yes: 3, no: 0, maybe: 0, decks: 6, finished: 2, going: 1, skipped: [] });
    expect(s.loved).toEqual([{ card: 'Sol Ring', land: false, yes: 3, no: 0, maybe: 0, people: 2 }]);
    expect(s.days.map((d) => [d.day, d.swipes])).toEqual([['2026-12-23', 2], ['2026-12-24', 0], ['2026-12-25', 0]]);
    expect(s.stops.map((x) => x.decks)).toEqual([0, 3, 0, 0, 0]);
  });

  it('says numbers in plain words', () => {
    expect(fillDays([], '2026-12-25')).toEqual([]);
    expect(dayLabel('2026-12-22')).toBe('Tue, Dec 22');
    expect(count(1, 'person', 'people')).toBe('1 person');
    expect(share(1, 0)).toBe('0%');
  });

  it('keeps the who-can-see-it check in the database', () => {
    const sql = readFileSync('supabase/migrations/20261225c_app_stats.sql', 'utf8');
    expect(sql).toMatch(/if not public\.can_see_stats\(\) then return null/);
    expect(sql).toMatch(/revoke all on function public\.can_see_stats\(\), public\.app_stats\(int, text, boolean\) from public, anon/);
  });
});
