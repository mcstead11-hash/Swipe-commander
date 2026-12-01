import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { scoreCard, excluded } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { rejectSteps, noteReject, notePick, mergeRejected } from '../src/engine/rejected';
import { tuning } from '../src/config/tuning';
import { useStore } from '../src/state/store';
import { card, deck, settings, baseline } from './fixtures';

const bears = card('Grizzly Bears', { identity: ['G'], oracle: '' });

describe('cards you keep saying no to across decks', () => {
  it('one deck is about that deck; each more deck pushes it lower, never hidden', () => {
    seedCards([bears]);
    let s = settings;
    const at = (st: typeof settings) => {
      const d = deck({ id: 'fresh', commanders: [] });
      return scoreCard(bears, undefined, { deck: d, stats: deckStats(d), baseline, settings: st, identity: ['G'] }).score;
    };
    const base = at(s);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) s = swipeDeck(deck({ id }), s, 'Grizzly Bears', 'left').settings;
    expect(rejectSteps(s, 'Grizzly Bears')).toBe(tuning.rejected.maxSteps);
    expect(rejectSteps({ ...settings, rejected: noteReject(undefined, 'Grizzly Bears', 'a') }, 'Grizzly Bears')).toBe(0);
    const two = { ...settings, rejected: noteReject(noteReject(undefined, 'Grizzly Bears', 'a'), 'Grizzly Bears', 'b') };
    expect(at(two)).toBeLessThan(base);
    expect(at(s)).toBeLessThan(at(two));
    const fresh = deck({ id: 'fresh' });
    expect(excluded(bears, fresh, deckStats(fresh), ['G'])).toBeNull();
  });

  it('the same deck counts once, picks win it back, and sync merges both devices', () => {
    let r = noteReject(undefined, 'X', 'a');
    r = noteReject(r, 'X', 'a');
    expect(r.X.decks).toEqual(['a']);
    r = noteReject(r, 'X', 'b');
    expect(rejectSteps({ ...settings, rejected: r }, 'X')).toBe(1);
    expect(rejectSteps({ ...settings, rejected: notePick(r, 'X') }, 'X')).toBe(0);
    const m = mergeRejected(noteReject(undefined, 'X', 'a'), noteReject(undefined, 'X', 'b'))!;
    expect(m.X.decks.sort()).toEqual(['a', 'b']);
  });

  it('undo takes the no back out of the record', () => {
    seedCards([card('Rej Cmdr', { identity: ['G'] }), bears]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Rej Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['G'] });
    s.swipe('Grizzly Bears', 'left');
    expect(useStore.getState().settings.rejected?.['Grizzly Bears']?.decks).toEqual([d.id]);
    s.undo();
    expect(useStore.getState().settings.rejected?.['Grizzly Bears']).toBeUndefined();
  });
});
