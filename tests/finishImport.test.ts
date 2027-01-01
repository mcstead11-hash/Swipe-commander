import { describe, it, expect } from 'vitest';
import { importedCount, isUnfinishedImport, parseText, siteFor } from '../src/engine/importExport';
import { inferBracket } from '../src/engine/power';
import { card } from './fixtures';

// Matt 2026-12-12: an imported list under 100 cards is a deck to finish and goes straight to swiping.
describe('importing a deck to finish', () => {
  it('counts commanders once and treats under 100 as unfinished', () => {
    const d = parseText('Commander\n1 Errant, Street Artist\nDeck\n1 Sol Ring\n10 Island\n');
    expect(importedCount(d)).toBe(12);
    expect(isUnfinishedImport(d)).toBe(true);
    const listed = { ...d, cards: [...d.cards, { name: 'Errant, Street Artist', qty: 1 }] };
    expect(importedCount(listed)).toBe(12);
    const full = parseText('Commander\n1 Errant, Street Artist\nDeck\n99 Island\n');
    expect(isUnfinishedImport(full)).toBe(false);
  });

  it('sends a deck back to the site it came from, unless you picked one', () => {
    expect(siteFor(undefined, 'archidekt:12')).toBe('archidekt');
    expect(siteFor(undefined, 'moxfield:abc')).toBe('moxfield');
    expect(siteFor(undefined)).toBe('moxfield');
    expect(siteFor('moxfield', 'archidekt:12')).toBe('moxfield');
  });

  it('guesses bracket 4 only past bracket 3 Game Changer limit', () => {
    const gc = (n: string) => card(n, { gameChanger: true });
    expect(inferBracket([card('Island'), gc('A'), gc('B'), gc('C')])).toBe(3);
    expect(inferBracket([gc('A'), gc('B'), gc('C'), gc('D')])).toBe(4);
  });
});
