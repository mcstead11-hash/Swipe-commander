import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { challengeKey, ChallengeKeyHint, cheats } from '../src/ui/Challenge';

describe('Challenge keyboard', () => {
  it('left spins the commander, right the theme, down or space both, enter accepts', () => {
    expect(challengeKey('ArrowLeft')).toBe('commander');
    expect(challengeKey('ArrowRight')).toBe('theme');
    expect(challengeKey('ArrowDown')).toBe('both');
    expect(challengeKey(' ')).toBe('both');
    expect(challengeKey('Enter')).toBe('accept');
    expect(challengeKey('a')).toBeNull();
  });
  it('up spins the partner wheel only when one is out', () => {
    expect(challengeKey('ArrowUp')).toBeNull();
    expect(challengeKey('ArrowUp', { partner: true })).toBe('partner');
  });
  it('key hints follow the keys, Title Case, partner only with a partner', () => {
    const solo = renderToStaticMarkup(<ChallengeKeyHint />);
    expect(solo).toContain('key-hint');
    for (const w of ['Commander', 'Both', 'Space', 'Theme', 'Accept']) expect(solo).toContain(w);
    expect(solo).not.toContain('Partner');
    expect(renderToStaticMarkup(<ChallengeKeyHint partner />)).toContain('Partner');
  });
});

describe('Cheater stamp', () => {
  const clean = { cmdr: false, theme: false, partner: false };
  const rolled = { cmdr: 'Rhuk', theme: 'Extra combats', partner: 'Tana' };
  it('a Both spin nobody touched is clean', () => {
    expect(cheats(rolled, rolled, clean)).toEqual({ cmdr: false, partner: false, any: false });
  });
  it('dragging off the roll cheats, dragging back clears it', () => {
    expect(cheats({ ...rolled, theme: 'Big X spells' }, rolled, clean)).toEqual({ cmdr: true, partner: true, any: true });
    expect(cheats({ ...rolled, theme: 'Extra combats' }, rolled, clean).any).toBe(false);
    expect(cheats({ ...rolled, cmdr: 'Krenko' }, rolled, clean)).toMatchObject({ cmdr: true, partner: false });
    expect(cheats({ ...rolled, partner: 'Kraum' }, rolled, clean)).toMatchObject({ cmdr: false, partner: true, any: true });
  });
  it('rerolling one wheel alone cheats even on its own random result', () => {
    expect(cheats(rolled, rolled, { ...clean, cmdr: true })).toMatchObject({ cmdr: true, any: true });
    expect(cheats(rolled, rolled, { ...clean, theme: true })).toEqual({ cmdr: true, partner: true, any: true });
    expect(cheats(rolled, rolled, { ...clean, partner: true })).toMatchObject({ cmdr: false, partner: true });
  });
  it('no partner out, no partner stamp', () => {
    expect(cheats({ cmdr: 'Rhuk', theme: 'Extra combats' }, rolled, { ...clean, partner: true }).any).toBe(false);
  });
});
