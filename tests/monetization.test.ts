import { describe, it, expect } from 'vitest';
import { monetization } from '../src/config/monetization';
import { buyLinks, buyUrl, enabled, entitlement, hasPerk, missingCards } from '../src/engine/monetization';

const on = (partner = '') => ({
  ...monetization,
  flags: { ...monetization.flags, buyLinks: true, supporter: true },
  stores: { ...monetization.stores, tcgplayer: { ...monetization.stores.tcgplayer, partnerId: partner } },
});

const deck = {
  commanders: ['Atraxa, Praetors\' Voice'],
  cards: [
    { name: 'Atraxa, Praetors\' Voice', qty: 1, board: 'main' as const, addedBy: 'swipe' as const },
    { name: 'Sol Ring', qty: 1, board: 'main' as const, addedBy: 'swipe' as const },
    { name: 'Forest', qty: 8, board: 'main' as const, addedBy: 'swipe' as const },
    { name: 'Doubling Season', qty: 1, board: 'main' as const, addedBy: 'swipe' as const },
    { name: 'Maybe Card', qty: 1, board: 'maybe' as const, addedBy: 'swipe' as const },
  ],
};

describe('monetization framework (all off by default)', () => {
  it('ships with every flag off and empty partner ids', () => {
    expect(Object.values(monetization.flags).every((f) => f === false)).toBe(true);
    expect(Object.values(monetization.stores).every((s) => s.partnerId === '')).toBe(true);
    expect(enabled('buyLinks')).toBe(false);
  });

  it('builds no links while off', () => {
    const lines = missingCards(deck);
    expect(buyUrl('tcgplayer', lines)).toBeNull();
    expect(buyLinks(lines)).toEqual([]);
  });

  it('missing cards: commanders once, no basics, no Maybe Deck, owned left out (case-insensitive)', () => {
    expect(missingCards(deck, ['sol ring'])).toEqual([
      { name: 'Atraxa, Praetors\' Voice', qty: 1 },
      { name: 'Doubling Season', qty: 1 },
    ]);
  });

  it('builds encoded store links and adds the partner id only when set', () => {
    const lines = [{ name: 'Sol Ring', qty: 1 }, { name: 'Doubling Season', qty: 1 }];
    const plain = buyUrl('tcgplayer', lines, on())!;
    expect(plain).toContain(encodeURIComponent('1 Sol Ring||1 Doubling Season'));
    expect(plain).not.toContain('partner=');
    expect(buyUrl('tcgplayer', lines, on('swipeforge'))).toMatch(/&partner=swipeforge$/);
    expect(buyUrl('tcgplayer', [], on())).toBeNull();
  });

  it('orders stores by currency', () => {
    const lines = [{ name: 'Sol Ring', qty: 1 }];
    expect(buyLinks(lines, 'usd', on())[0].key).toBe('tcgplayer');
    expect(buyLinks(lines, 'eur', on())[0].key).toBe('cardmarket');
  });

  it('supporter perks stay locked: free tier for everyone, and off flag locks even supporters', () => {
    expect(entitlement()).toBe('free');
    expect(hasPerk('cosmetics')).toBe(false);
    expect(hasPerk('cosmetics', on())).toBe(false); // flag on but still free tier
    expect(hasPerk('cosmetics', on(), 'supporter')).toBe(true);
    expect(hasPerk('cosmetics', monetization, 'supporter')).toBe(false);
  });
});
