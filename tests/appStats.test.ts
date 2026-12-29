import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { count, dayLabel, fillDays, isHere, readAppStats, readVisitors, share, since, sourceLabel, visitorLine } from '../src/engine/appStats';
import { SETUP_STEPS } from '../src/engine/events';
import { sources } from '../src/config/sources';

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

  it('says what each new visitor has done', () => {
    expect(readVisitors(null)).toBeUndefined();
    const now = 1_800_000_000_000, min = 60_000;
    const d = readVisitors({ now, people: 3, today: 'x', list: [
      { first: now - 40 * min, last: now - min, swipes: 138, decks: 1, size: 47, src: 'direct' },
      { first: now - 3000 * min, last: now - 2900 * min, step: 'goal', src: 'toString', member: true }, { swipes: 'lots', step: 'constructor' },
    ] })!;
    expect([d.people, d.today, d.idle]).toEqual([3, 0, 0]);
    expect(d.list.map(visitorLine)).toEqual(['138 swipes · 1 deck · 47 of 100 cards', 'Set a goal', 'Just looked around']);
    expect(d.list.map((v) => isHere(v, now))).toEqual([true, false, false]);
    expect(d.list.slice(0, 2).map((v) => since(v.last, now))).toEqual(['1 min ago', '2 days ago']);
    expect([since(now, now), since(now - 61 * min, now)]).toEqual(['just now', '1 hour ago']);
    expect(d.list.map((v) => sourceLabel(v.src))).toEqual(['From a direct link', '', '']);
  });

  it('has a label for every source and setup step, and guards the visitor list in the database', () => {
    for (const s of [...sources.tags, ...sources.sites.map(([, id]) => id), 'direct', 'shared-deck']) expect(sourceLabel(s), s).not.toBe('');
    for (const step of SETUP_STEPS) expect(visitorLine({ first: 0, last: 0, swipes: 0, decks: 0, finished: 0, size: 0, member: false, src: '', step }), step).not.toBe('Just looked around');
    const sql = readFileSync('supabase/migrations/20261229_app_visitors.sql', 'utf8');
    expect(sql).toMatch(/if not public\.can_see_stats\(\) then return null/);
    expect(sql).toMatch(/revoke all on function public\.app_visitors\(int, text\) from public, anon/);
  });
});
