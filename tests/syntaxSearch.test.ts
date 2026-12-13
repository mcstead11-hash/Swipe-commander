import { describe, it, expect } from 'vitest';
import { isSyntaxQuery } from '../src/data/cards';

describe('Add Card: name or Scryfall search', () => {
  it('spots Scryfall syntax', () => {
    for (const q of ['t:creature', 'mv<=2', 'o:"draw a card"', '-is:reprint t:elf', 'otag:ramp usd<1', '!"Sol Ring"', '(t:elf or t:goblin)', 'pow>=4'])
      expect(isSyntaxQuery(q)).toBe(true);
  });
  it('leaves plain card names to the name search', () => {
    for (const q of ['Sol Ring', 'Circle of Protection: Red', 'Ach! Hans, Run!', 'jotun grunt', 'Borrowing 100,000 Arrows', 'gorilla'])
      expect(isSyntaxQuery(q)).toBe(false);
  });
});
