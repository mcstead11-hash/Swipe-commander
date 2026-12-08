import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { isStarPick, starFeatures } from '../src/engine/swipe';
import { addCardOtags } from '../src/engine/roles';
import { card } from './fixtures';

describe('star picks in the deck', () => {
  it('a definitely yes is a star pick; Unstar takes it off and drops the themes only it starred', () => {
    seedCards([card('Star Cmdr', { identity: ['U'] }), card('Shiny', { oracle: 'Create a 1/1 Treasure token.' }), card('Plain Pick', { oracle: 'Draw a card.' })]);
    addCardOtags('Shiny', ['treasure-maker']);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Star Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['U'] });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    s.swipe('Shiny', 'right', true);
    s.swipe('Plain Pick', 'right');
    expect(isStarPick(get(), 'Shiny')).toBe(true);
    expect(isStarPick(get(), 'Plain Pick')).toBe(false);
    const starred = starFeatures(cached('Shiny')!);
    expect(starred.length).toBeGreaterThan(0);
    expect(get().vision?.starred).toEqual(expect.arrayContaining(starred));
    s.unstar('Shiny');
    expect(isStarPick(get(), 'Shiny')).toBe(false);
    for (const f of starred) expect(get().vision?.starred ?? []).not.toContain(f);
    expect(get().cards.some((c) => c.name === 'Shiny' && c.board === 'main')).toBe(true); // still in the deck
  });
});

import { visionAdds } from '../src/engine/direction';
describe('vision review Add to Deck', () => {
  const picks = ['Emeria Angel', 'Nesting Dragon', 'Plain Pick', 'Ticked'];
  it('starred picks are added, wherever the star was set', () => {
    expect([...visionAdds(picks, ['Emeria Angel', 'Nesting Dragon'], [])].sort()).toEqual(['Emeria Angel', 'Nesting Dragon']);
  });
  it('unticking a star keeps it as steering only; own ticks survive unstarring', () => {
    const a = visionAdds(picks, ['Emeria Angel'], ['Ticked'], ['Emeria Angel']);
    expect(a.has('Emeria Angel')).toBe(false);
    expect(a.has('Ticked')).toBe(true);
    expect(visionAdds(picks, [], ['Ticked']).has('Ticked')).toBe(true);
    expect(visionAdds(picks, [], []).size).toBe(0);
  });
});
