import { describe, expect, it } from 'vitest';
import { cleanUsername, usernameProblem, USERNAME_RE } from '../src/engine/username';

describe('usernames', () => {
  it('cleans what people type', () => {
    expect(cleanUsername('  @Matt_S ')).toBe('matt_s');
    expect(cleanUsername('Deck Wizard')).toBe('deck_wizard');
  });
  it('matches the database rule', () => {
    expect(usernameProblem('ab')).toBe('At least 3 characters.');
    expect(usernameProblem('a'.repeat(21))).toBe('20 characters at most.');
    expect(usernameProblem('matt.s')).toBe('Letters, numbers and _ only.');
    expect(usernameProblem('')).toBe('Pick a username.');
    expect(usernameProblem('Matt_S')).toBeUndefined();
    expect(USERNAME_RE.source).toBe('^[a-z0-9_]{3,20}$');
  });
});
