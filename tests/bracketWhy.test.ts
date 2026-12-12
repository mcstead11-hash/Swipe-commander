import { describe, it, expect } from 'vitest';
import { bracketWhy, taggedBracket } from '../src/engine/bracketWhy';
import type { Combo } from '../src/sources/spellbook';

const none = { gameChangers: [] as string[], massLandDenial: [] as string[], extraTurns: [] as string[], tutors: [] as string[] };
const combo = (a: string, b: string): Combo => ({ cards: [a, b], produces: ['Infinite mana'] } as Combo);

describe('why a deck sits at its bracket', () => {
  it('a plain deck the user put at 3: cards say 2, and a Game Changer would make it 3', () => {
    const w = bracketWhy({ bracket: 3 }, none, []);
    expect(w.picked).toBe(3);
    expect(w.cards).toBe(2);
    expect(w.factors.map((f) => f.key)).toEqual(['gameChangers']);
    expect(w.up).toBe('Any Game Changer makes it 3. A 2nd extra-turn card, a two-card combo or mass land denial makes it 4.');
    expect(w.down).toBeUndefined();
  });

  it('Game Changers are what put it at 3, and cutting them drops it to 2', () => {
    const w = bracketWhy({ bracket: 3 }, { ...none, gameChangers: ['Rhystic Study', 'Smothering Tithe'] }, []);
    expect(w.cards).toBe(3);
    const gc = w.factors.find((f) => f.key === 'gameChangers')!;
    expect(gc.deciding).toBe(true);
    expect(gc.cards).toEqual(['Rhystic Study', 'Smothering Tithe']);
    expect(w.down).toBe('Cut every Game Changer to drop to 2.');
    expect(w.up).toBe('A 4th Game Changer, a 2nd extra-turn card, a two-card combo or mass land denial makes it 4.');
  });

  it('a 4th Game Changer or a two-card combo makes the cards say 4', () => {
    const gc4 = bracketWhy({ bracket: 3 }, { ...none, gameChangers: ['A', 'B', 'C', 'D'] }, []);
    expect(gc4.cards).toBe(4);
    expect(gc4.down).toBe('Cut 1 Game Changer to drop to 3.');
    const w = bracketWhy({ bracket: 4 }, none, [combo('Thassa\'s Oracle', 'Demonic Consultation')]);
    expect(w.cards).toBe(4);
    const c = w.factors.find((f) => f.key === 'twoCardCombos')!;
    expect(c.cards).toEqual(["Thassa's Oracle + Demonic Consultation"]);
    expect(c.deciding).toBe(true);
    expect(w.down).toBe('Cut a piece of the combo to drop to 3.');
  });

  it('mass land denial and extra-turn chains are 4; one extra-turn card is fine at 2', () => {
    expect(bracketWhy({ bracket: 2 }, { ...none, extraTurns: ['Time Warp'] }, []).cards).toBe(2);
    expect(bracketWhy({ bracket: 2 }, { ...none, extraTurns: ['Time Warp', 'Temporal Manipulation'] }, []).cards).toBe(4);
    const mld = bracketWhy({ bracket: 3 }, { ...none, massLandDenial: ['Armageddon'] }, []);
    expect(mld.cards).toBe(4);
    expect(mld.down).toBe('Cut Armageddon to drop to 3.');
  });

  it('bracket 1 stays 1 when the cards fit; too many tutors say 2', () => {
    expect(bracketWhy({ bracket: 1 }, { ...none, tutors: ['A'] }, []).cards).toBe(1);
    const w = bracketWhy({ bracket: 1 }, { ...none, tutors: ['A', 'B', 'C'] }, []);
    expect(w.cards).toBe(2);
    expect(bracketWhy({ bracket: 1 }, none, []).up).toMatch(/^A 3rd tutor or an extra-turn card makes it 2\. Any Game Changer makes it 3\./);
  });

  it('cards never say 5: that one is intent', () => {
    const w = bracketWhy({ bracket: 5 }, { ...none, gameChangers: ['A', 'B', 'C', 'D', 'E'] }, []);
    expect(w.cards).toBe(4);
    expect(w.up).toMatch(/4 from 5/);
  });
});

describe('the bracket a deck is tagged with', () => {
  it('a finished deck shows what its cards fit, not the pick', () => {
    expect(taggedBracket(3, 2, 100)).toBe(2); // no Game Changers or combos: a 2
    expect(taggedBracket(2, 4, 100)).toBe(4);
    expect(taggedBracket(3, 3, 100)).toBe(3);
  });
  it('while building, the target shows unless the cards are already above it', () => {
    expect(taggedBracket(3, 2, 7)).toBe(3);
    expect(taggedBracket(3, 4, 40)).toBe(4);
  });
  it('a picked 1 or 5 stays: those are about intent', () => {
    expect(taggedBracket(1, 2, 100)).toBe(1);
    expect(taggedBracket(5, 4, 100)).toBe(5);
  });
});
