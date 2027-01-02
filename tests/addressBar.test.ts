import { describe, it, expect } from 'vitest';
import { addressShare, linksItself } from '../src/engine/share';
import { sourceOf } from '../src/engine/visits';
import { shareRefOf, shortLink, withoutShare } from '../src/engine/share';
import type { DeckCard } from '../src/data/types';

const card = (board: DeckCard['board'] = 'main'): DeckCard => ({ name: 'Sol Ring', qty: 1, board, addedBy: 'swipe' });

describe('the address bar is an open deck\'s link', () => {
  it('any deck with cards gets one by being open', () => {
    expect(linksItself({ cards: [card()] })).toBe(true);
    expect(linksItself({ cards: [] })).toBe(false);
    expect(linksItself({ cards: [card('maybe')] })).toBe(false);
  });
  it('not a Private deck, and not after Stop Sharing', () => {
    expect(linksItself({ cards: [card()], private: true })).toBe(false);
    expect(linksItself({ cards: [card()], linkOff: true })).toBe(false);
  });
  it('a Private deck shared from the Share sheet stays out of the address', () => {
    expect(addressShare({ shareId: 'abcd1234' })).toBe('abcd1234');
    expect(addressShare({ shareId: 'abcd1234', private: true })).toBeUndefined();
    expect(addressShare(undefined)).toBeUndefined();
  });
  it('the copied address opens the deck, with a ?from= tag or not', () => {
    const at = (u: string) => new URL(u);
    const link = shortLink('https://getswipeforge.com/', 'abcd1234');
    expect(shareRefOf(at(link))).toEqual({ id: 'abcd1234' });
    expect(shareRefOf(at(link + '&from=reddit'))).toEqual({ id: 'abcd1234' });
    expect(withoutShare(at(link))).toBe('/');
    expect(sourceOf(at(link), '')).toBe('shared-deck');
  });
});
