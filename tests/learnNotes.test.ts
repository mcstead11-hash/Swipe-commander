import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import type { Card, Deck, DeckAction } from '../src/data/types';
import { tuning } from '../src/config/tuning';
import { forgetLearned, learnedAtHalfway, learnNote, markNote, noteAllowed } from '../src/engine/learnNotes';
import { momentum, steerScore } from '../src/engine/steer';
import { card, deck } from './fixtures';

// Learning notes: only what the feed really learned, rarely, and never about a theme you didn't choose.
const N = tuning.learnNotes;
const sac = (name: string) => card(name, { typeLine: 'Creature — Vampire', oracle: 'Sacrifice another creature: Scry 1.' });
const outlets = Array.from({ length: 12 }, (_, i) => sac('Outlet ' + i));
const filler = Array.from({ length: 80 }, (_, i) => card('Filler ' + i, { oracle: '{T}: Add {C}.' }));
const seer = sac('Viscera Seer');
const pool: Card[] = [seer, ...outlets, ...filler];
seedCards(pool);
const swipe = (name: string, dir: 'left' | 'right', p: object = {}): DeckAction => ({ kind: 'swipe', name, dir, features: [], ...p }) as DeckAction;
const vision = { picks: [], features: ['theme:sacrifice'] };
const added = (p: Partial<Deck> = {}) => deck({ vision, swipeCount: 20, cards: [{ name: seer.name, qty: 1, board: 'main', addedBy: 'swipe' }], history: [swipe(seer.name, 'right')], ...p });
const say = (d: Deck, c: Card = outlets[0], ranked = [...outlets, ...filler]) => learnNote(d, c, ranked, momentum(d, pool));

describe('More X: you added Y', () => {
  it('names the pick that brought the card up, and the theme they share', () => {
    const d = added();
    expect(steerScore(outlets[0], momentum(d, pool)!).because).toBe('Viscera Seer');
    expect(say(d)).toMatchObject({ id: 'more:sacrifice', text: 'More Sacrifice: you added Viscera Seer', why: 'You added Viscera Seer, so more Sacrifice cards are coming up.' });
  });
  it('stays quiet when it would not be true', () => {
    expect(say(added(), filler[0])).toBeUndefined(); // the card on screen has nothing to do with the pick
    expect(say(added(), outlets[0], [outlets[0], ...filler])).toBeUndefined(); // not more of them coming
    expect(say(added({ cards: [] }))).toBeUndefined(); // the pick has left the deck
  });
  it('leaves themes you did not choose, or turned off, to the "You keep picking X" prompt', () => {
    expect(say(added({ vision: { picks: [], features: ['theme:tokens'] } }))).toBeUndefined();
    expect(say(added({ vision: { picks: [], features: [], offThemes: ['theme:sacrifice'] } }))).toBeUndefined();
    expect(say(added({ vision: undefined }))).toBeUndefined();
  });
});

describe('how often', () => {
  it('waits for the first few swipes, then leaves a gap after each note and each prompt', () => {
    expect(noteAllowed(added({ swipeCount: N.firstAfter - 1 }))).toBe(false);
    expect(noteAllowed(added({ mode: 'upgrade' }))).toBe(false);
    for (const id of ['more:tokens', undefined]) {
      const at = { ...added(), learnNotes: markNote(added(), id) };
      expect(noteAllowed({ ...at, swipeCount: 20 + N.every - 1 })).toBe(false);
      expect(noteAllowed({ ...at, swipeCount: 20 + N.every })).toBe(true);
    }
  });
  it('stops after a few per deck, and never says the same thing twice', () => {
    expect(noteAllowed(added({ learnNotes: { at: 0, shown: Array(N.perDeck).fill('x') } }))).toBe(false);
    expect(say(added({ learnNotes: { at: 0, shown: ['more:sacrifice'] } }))).toBeUndefined();
  });
});

describe('Pickier about X', () => {
  const no = (name: string, prev: Record<string, number>) => swipe(name, 'left', { blame: 'quality', prevBars: prev });
  const twice = (p: Partial<Deck> = {}) => deck({ vision, swipeCount: 20, qualityBars: { sacrifice: 1.2, tokens: 3 }, history: [no('Outlet 1', { tokens: 3 }), no('Outlet 2', { sacrifice: 0.6, tokens: 3 })], ...p });
  it('says so when the last skip pushed the bar past the mark, with the real count', () => {
    expect(learnNote(twice(), undefined, [], undefined)).toEqual({ id: 'pickier:sacrifice', text: 'Pickier about Sacrifice now', why: 'You skipped 2 weaker Sacrifice cards, so the feed now favors stronger ones.' });
  });
  it('says nothing when the last swipe was not the one that did it', () => {
    const d = twice();
    expect(learnNote({ ...d, history: [...d.history, swipe('Filler 1', 'left', { blame: 'fit' })] }, undefined, [], undefined)).toBeUndefined();
  });
  it('gives Halfway There its line, and Forget clears it for good, undo included', () => {
    const d = twice();
    expect(learnedAtHalfway(d)).toEqual({ key: 'sacrifice', label: 'Sacrifice' }); // not Tokens: never chosen
    const f = { ...d, ...forgetLearned(d, 'sacrifice') };
    expect(learnedAtHalfway(f)).toBeUndefined();
    expect(f.qualityBars).toEqual({ tokens: 3 });
    expect(f.history.some((a) => a.kind === 'swipe' && a.prevBars?.sacrifice !== undefined)).toBe(false);
  });
});
