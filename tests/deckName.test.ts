import { describe, expect, it } from 'vitest';
import { cleanNickname, deckName, nicknameOf, NICKNAME_MAX } from '../src/engine/deckName';

describe('deck nicknames', () => {
  it('falls back to the commanders when no nickname is given', () => {
    expect(deckName('', ['Tymna the Weaver', 'Thrasios, Triton Hero'])).toBe('Tymna the Weaver + Thrasios, Triton Hero');
    expect(deckName('   ', ['Atraxa, Praetors\' Voice'])).toBe('Atraxa, Praetors\' Voice');
  });
  it('uses a tidied nickname', () => {
    expect(deckName('  Spooky   Boats ', ['Admiral Beckett Brass'])).toBe('Spooky Boats');
    expect(cleanNickname('x'.repeat(80))).toHaveLength(NICKNAME_MAX);
  });
  it('reads the nickname back off a deck', () => {
    expect(nicknameOf({ name: 'Spooky Boats', commanders: ['Admiral Beckett Brass'] })).toBe('Spooky Boats');
    expect(nicknameOf({ name: 'Admiral Beckett Brass', commanders: ['Admiral Beckett Brass'] })).toBe('');
  });
});
