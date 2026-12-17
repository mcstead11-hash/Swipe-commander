import { describe, it, expect } from 'vitest';
import { gameChangerFlag, isFastManaGameChanger } from '../src/engine/gameChangers';
import { gameChangerGroups } from '../src/config/gameChangers';
import { inferBracket, bracketPower } from '../src/engine/power';
import { deckStats, bracketFlags, bracketStatus } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { card, deck } from './fixtures';

describe('official Game Changer list (2026-12-14)', () => {
  it('has 59 cards in five groups, 12 of them Permanent Fast Mana', () => {
    expect(Object.values(gameChangerGroups).flat()).toHaveLength(59);
    expect(gameChangerGroups.fastMana).toHaveLength(12);
  });
  it('the list beats a stale Scryfall flag both ways; other cards keep Scryfall\'s', () => {
    expect(gameChangerFlag('Mox Opal', false)).toBe(true);
    expect(gameChangerFlag('Griselbrand', false)).toBe(true);
    expect(gameChangerFlag('Consecrated Sphinx', true)).toBe(false);
    expect(gameChangerFlag('Some Future Card', true)).toBe(true);
    expect(gameChangerFlag('Llanowar Elves', false)).toBe(false);
    expect(isFastManaGameChanger('Ancient Tomb')).toBe(true);
    expect(isFastManaGameChanger('Rhystic Study')).toBe(false);
  });
  it('saved cards pick up the list when loaded', () => {
    seedCards([card('Mox Amber', { gameChanger: false, typeLine: 'Legendary Artifact', oracle: '{T}: Add one mana.', mv: 0 })]);
    const d = deck({ bracket: 3, cards: [{ name: 'Mox Amber', qty: 1, board: 'main', addedBy: 'swipe' }] });
    expect(deckStats(d).gameChangers).toEqual(['Mox Amber']);
    expect(deckStats(d).fastManaGameChangers).toEqual(['Mox Amber']);
  });
});

describe('fast-mana Game Changers by bracket', () => {
  const opal = card('Mox Opal', { gameChanger: true, typeLine: 'Legendary Artifact', oracle: 'Metalcraft — {T}: Add one mana of any color.', mv: 0, identity: [] });
  const rhystic = card('Rhystic Study', { gameChanger: true, typeLine: 'Enchantment', oracle: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', mv: 3 });
  seedCards([opal, rhystic]);
  it('Clash (3) flags fast-mana Game Changers even with Game Changer room; High-Power (4) allows 3', () => {
    const d3 = deck({ bracket: 3 });
    const s3 = deckStats(d3);
    expect(bracketFlags(opal, d3, s3, bracketStatus(d3, s3, []), [])).toEqual(['Fast-mana Game Changer']);
    expect(bracketFlags(rhystic, d3, s3, bracketStatus(d3, s3, []), [])).toEqual([]);
    const d4 = deck({ bracket: 4 });
    const s4 = deckStats(d4);
    expect(bracketFlags(opal, d4, s4, bracketStatus(d4, s4, []), [])).toEqual([]);
  });
  it('no boost for a fast-mana Game Changer without room', () => {
    const d = deck({ bracket: 4 });
    expect(bracketPower(opal, d, { gameChangers: true, tutors: true, fastManaGameChangers: true }).value).toBeGreaterThan(0);
    expect(bracketPower(opal, d, { gameChangers: true, tutors: true, fastManaGameChangers: false }).value).toBeLessThanOrEqual(0);
  });
  it('imports: fast mana or 4+ Game Changers guess 4, past High-Power guesses 5', () => {
    expect(inferBracket([rhystic])).toBe(3);
    expect(inferBracket([opal])).toBe(4);
    const many = Array.from({ length: 7 }, (_, i) => card(`GC ${i}`, { gameChanger: true }));
    expect(inferBracket(many)).toBe(5);
  });
});
