import { describe, expect, it } from 'vitest';
import { readModReports, readNames, reasonsFor, reportSummary, safetyError } from '../src/engine/safety';
import { readMeta, readMyShare, readProfile } from '../src/engine/publicDecks';

const WHO = '00000000-0000-0000-0000-000000000002';

describe('reporting and blocking', () => {
  it('shows nothing until the server says it takes reports', () => {
    expect(readMeta({ listed: true, by: 'rat_king' })).toMatchObject({ safety: false, blocked: false, mod: false, down: false });
    expect(readProfile({ username: 'rat_king' })).toMatchObject({ safety: false, blocked: false });
    expect(readMyShare({ id: 'abcDEF12', listed: false })?.down).toBe(false);
    expect(readMeta({ listed: true, safety: true, blocked: true, mod: true, down: true })).toMatchObject({ safety: true, blocked: true, mod: true, down: true });
  });

  it('reads the report list field by field', () => {
    expect(readModReports(null)).toBeUndefined();
    const m = readModReports({
      decks: [{ id: 'abcDEF12', who: WHO, commanders: ['Krenko'], by: 'NOT ok', down: true, reports: [{ reason: 'spam', note: ' hi ', at: 5 }, { reason: 'toString', at: 'x' }] }, { id: 'bad', who: WHO }, { id: 'abcDEF12', who: 'x' }, null],
      builders: [{ who: WHO, by: 'rat_king', avatar: 'https://evil.example/x.png', reports: 'x' }],
      removed: [{ id: 'abcDEF12', name: 'Rats' }], suspended: [{ who: WHO }, 3],
    })!;
    expect(m.decks).toEqual([{ id: 'abcDEF12', who: WHO, name: 'Krenko', primer: undefined, by: undefined, down: true, reports: [{ reason: 'spam', note: 'hi', at: 5 }, { reason: 'other', note: undefined, at: 0 }] }]);
    expect(m.builders).toEqual([{ who: WHO, by: 'rat_king', avatar: undefined, reports: [] }]);
    expect(m.removed).toHaveLength(1);
    expect(m.suspended).toHaveLength(1);
    expect(readNames(['ok_name', 'No Way', 4])).toEqual(['ok_name']);
  });

  it('sums up reports and explains failures', () => {
    expect(reportSummary([{ reason: 'spam', at: 1 }, { reason: 'spam', at: 2 }, { reason: 'offensive', at: 3 }])).toBe('3 reports · Spam, Offensive');
    expect(safetyError(new Error('too many reports'))).toMatch(/tomorrow/);
    expect(safetyError(new Error('Failed to fetch'))).toMatch(/reach the server/);
    expect(reasonsFor('deck').map(([k]) => k)).toEqual(reasonsFor('builder').map(([k]) => k));
  });
});
