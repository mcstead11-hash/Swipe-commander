import { describe, it, expect } from 'vitest';
import { bracketWhy, taggedBracket, bracketAim, deckTag, migrateBracket } from '../src/engine/bracketWhy';
import type { Combo } from '../src/sources/spellbook';

const none = { gameChangers: [] as string[], fastManaGameChangers: [] as string[], massLandDenial: [] as string[], extraTurns: [] as string[] };
const combo = (a: string, b: string): Combo => ({ cards: [a, b], produces: ['Infinite mana'] } as Combo);

describe('why a deck sits at its bracket (2026-12-14 rules)', () => {
  it('a plain deck the user put at 3: cards say 2, and a Game Changer would make it 3', () => {
    const w = bracketWhy({ bracket: 3 }, none, []);
    expect(w.picked).toBe(3);
    expect(w.cards).toBe(2);
    expect(w.factors.map((f) => f.key)).toEqual(['gameChangers']);
    expect(w.up).toBe('Any Game Changer makes it 3. A 2nd extra-turn card or a two-card combo makes it 4. Mass land denial makes it 5.');
    expect(w.down).toBeUndefined();
  });

  it('Game Changers are what put it at 3, and cutting them drops it to 2', () => {
    const w = bracketWhy({ bracket: 3 }, { ...none, gameChangers: ['Rhystic Study', 'Smothering Tithe'] }, []);
    expect(w.cards).toBe(3);
    const gc = w.factors.find((f) => f.key === 'gameChangers')!;
    expect(gc.deciding).toBe(true);
    expect(w.down).toBe('Cut every Game Changer to drop to 2.');
    expect(w.up).toBe('A 4th Game Changer, a fast-mana Game Changer, a 2nd extra-turn card or a two-card combo makes it 4. Mass land denial makes it 5.');
  });

  it('a 4th Game Changer, any fast-mana Game Changer or a two-card combo makes the cards say 4 (High-Power)', () => {
    const gc4 = bracketWhy({ bracket: 3 }, { ...none, gameChangers: ['A', 'B', 'C', 'D'] }, []);
    expect(gc4.cards).toBe(4);
    expect(gc4.down).toBe('Cut 1 Game Changer to drop to 3.');
    const fast = bracketWhy({ bracket: 3 }, { ...none, gameChangers: ['Mox Opal'], fastManaGameChangers: ['Mox Opal'] }, []);
    expect(fast.cards).toBe(4);
    expect(fast.factors.find((f) => f.key === 'fastManaGameChangers')!.deciding).toBe(true);
    expect(fast.down).toBe('Cut Mox Opal to drop to 3.');
    const w = bracketWhy({ bracket: 4 }, none, [combo('Thassa\'s Oracle', 'Demonic Consultation')]);
    expect(w.cards).toBe(4);
    expect(w.down).toBe('Cut a piece of the combo to drop to 3.');
    expect(w.up).toBe('A 7th Game Changer, a 4th fast-mana Game Changer or mass land denial makes it 5.');
  });

  it('extra-turn chains are 4; one extra-turn card is fine at 1-3', () => {
    expect(bracketWhy({ bracket: 2 }, { ...none, extraTurns: ['Time Warp'] }, []).cards).toBe(2);
    expect(bracketWhy({ bracket: 1 }, { ...none, extraTurns: ['Time Warp'] }, []).cards).toBe(1);
    expect(bracketWhy({ bracket: 2 }, { ...none, extraTurns: ['Time Warp', 'Temporal Manipulation'] }, []).cards).toBe(4);
  });

  it('mass land denial, 7+ Game Changers or 4+ fast-mana ones say 5 (Unlimited)', () => {
    const mld = bracketWhy({ bracket: 3 }, { ...none, massLandDenial: ['Armageddon'] }, []);
    expect(mld.cards).toBe(5);
    expect(mld.down).toBe('Cut Armageddon to drop to 4.');
    expect(mld.up).toBeUndefined();
    expect(bracketWhy({ bracket: 4 }, { ...none, gameChangers: 'ABCDEFG'.split('') }, []).cards).toBe(5);
    const fast = ['Mox Opal', 'Mox Diamond', 'Chrome Mox', 'Mana Vault'];
    const w = bracketWhy({ bracket: 5 }, { ...none, gameChangers: fast, fastManaGameChangers: fast }, []);
    expect(w.cards).toBe(5);
    expect(w.down).toBe('Cut 1 fast-mana Game Changer to drop to 4.');
  });

  it('tutors no longer set a bracket on their own', () => {
    expect(bracketWhy({ bracket: 1 }, { ...none, tutors: ['A', 'B', 'C'] } as typeof none, []).cards).toBe(1);
  });
});

describe('the bracket a deck is tagged with', () => {
  it('a finished deck shows what its cards fit, not the pick', () => {
    expect(taggedBracket(3, 2, 100)).toBe(2);
    expect(taggedBracket(2, 4, 100)).toBe(4);
    expect(taggedBracket(5, 4, 100)).toBe(4); // cards can tell High-Power from Unlimited now
  });
  it('while building, the target shows unless the cards are already above it', () => {
    expect(taggedBracket(3, 2, 7)).toBe(3);
    expect(taggedBracket(3, 4, 40)).toBe(4);
    expect(taggedBracket(5, 3, 40)).toBe(5);
  });
  it('a picked 1 stays: it is about the idea', () => {
    expect(taggedBracket(1, 2, 100)).toBe(1);
  });
});

describe('decks made before the 2026-12-14 update', () => {
  it('old 4s move to 5 only when their cards say 5; everything else keeps its number', () => {
    expect(migrateBracket(4, 5)).toBe(5);
    expect(migrateBracket(4, 4)).toBe(4);
    expect(migrateBracket(4, 2)).toBe(4);
    expect(migrateBracket(3, 5)).toBe(3);
    expect(migrateBracket(5, 3)).toBe(5);
  });
});

describe('the one bracket shown everywhere', () => {
  const d = (n: number, cardBracket?: number) => ({ bracket: 3, cardBracket, commanders: ['A'], cards: [{ name: 'Forest', qty: n, board: 'main' as const, addedBy: 'lands' as const }, { name: 'B', qty: 5, board: 'maybe' as const, addedBy: 'swipe' as const }] });
  it('follows the cards on a finished deck and never reads low on an early one', () => {
    expect(deckTag(d(99, 4))).toBe(4);
    expect(deckTag(d(99, 2))).toBe(2);
    expect(deckTag(d(40, 2))).toBe(3);
    expect(deckTag(d(99))).toBe(3);
  });
  it('says why when a finished deck lands off the picked bracket, and nothing otherwise', () => {
    expect(bracketAim(d(99, 2))).toBe('You aimed for 3. Your cards play at 2.');
    expect(bracketAim(d(99, 4))).toBe('You aimed for 3. Your cards play at 4.');
    expect(bracketAim(d(99, 3))).toBe('');
    expect(bracketAim(d(40, 2))).toBe('');
    expect(bracketAim({ ...d(99, 2), bracket: 1 })).toBe('');
    expect(bracketAim({ ...d(99, 2), format: 'pauper' })).toBe('');
  });
});
