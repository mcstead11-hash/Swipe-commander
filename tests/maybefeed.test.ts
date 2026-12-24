import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { maybeShare, maybeCandidates, spellSlotsLeft } from '../src/engine/maybeFeed';
import { wantedCards } from '../src/engine/returns';
import { swipeDeck } from '../src/engine/swipe';
import { spiceLevel } from '../src/engine/score';
import { useStore } from '../src/state/store';
import { tuning } from '../src/config/tuning';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck, settings } from './fixtures';

const id = ['G'] as Card['identity'];
const cmdr = card('Green Cmdr', { typeLine: 'Legendary Creature', identity: id, manaCost: '{G}{G}', mv: 2 });
const spells = Array.from({ length: 80 }, (_, i) => card('Grow ' + i, { identity: ['G'], manaCost: '{1}{G}', mv: 2, typeLine: 'Creature' }));
const maybes = ['Maybe A', 'Maybe B', 'Maybe C'].map((n) => card(n, { identity: ['G'], manaCost: '{2}{G}', mv: 3, typeLine: 'Creature' }));
const offColor = card('Blue Maybe', { identity: ['U'], manaCost: '{U}', mv: 1, typeLine: 'Instant' });
seedCards([cmdr, ...spells, ...maybes, offColor]);

const entry = (name: string, board: 'main' | 'maybe' = 'main'): DeckCard => ({ name, qty: 1, board, addedBy: 'swipe' });
const withSpells = (n: number) => deck({
  commanders: ['Green Cmdr'],
  cards: [...spells.slice(0, n).map((c) => entry(c.name)), ...maybes.map((c) => entry(c.name, 'maybe')), entry('Blue Maybe', 'maybe')],
});

describe('Maybe cards come back near the end', () => {
  it('starts once about 10 spell slots are left, and stops when spells are full', () => {
    const early = withSpells(40);
    expect(spellSlotsLeft(deckStats(early))).toBeGreaterThan(tuning.maybeFeed.slotsLeft);
    expect(maybeShare(early, deckStats(early))).toBe(0);
    // Find the first size where the Maybe pile kicks in: exactly at the threshold.
    let n = 40;
    while (spellSlotsLeft(deckStats(withSpells(n))) > tuning.maybeFeed.slotsLeft) n++;
    const near = withSpells(n);
    expect(spellSlotsLeft(deckStats(near))).toBe(tuning.maybeFeed.slotsLeft);
    expect(maybeShare(near, deckStats(near))).toBe(tuning.maybeFeed.share);
    const full = withSpells(n + tuning.maybeFeed.slotsLeft);
    expect(spellSlotsLeft(deckStats(full))).toBe(0);
    expect(maybeShare(full, deckStats(full))).toBe(0);
    // Upgrade decks don't get it.
    expect(maybeShare({ ...near, mode: 'upgrade' }, deckStats(near))).toBe(0);
  });

  it('offers Maybe cards that are allowed and not in the deck, each once', () => {
    const d = withSpells(55);
    const st = deckStats(d);
    expect(maybeCandidates(d, st, id).map((c) => c.name)).toEqual(['Maybe A', 'Maybe B', 'Maybe C']); // off-color one never
    // Maybe again: stays in the pile but doesn't come back a second time.
    const up = swipeDeck(d, settings, 'Maybe A', 'up').deck;
    expect(up.cards.filter((c) => c.name === 'Maybe A').map((c) => c.board)).toEqual(['maybe']);
    expect(maybeCandidates(up, deckStats(up), id).map((c) => c.name)).toEqual(['Maybe B', 'Maybe C']);
    // Right: into the deck, out of the pile.
    const right = swipeDeck(up, settings, 'Maybe B', 'right').deck;
    expect(right.cards.filter((c) => c.name === 'Maybe B').map((c) => c.board)).toEqual(['main']);
    // Left: stays in the pile as a card you considered, but isn't offered again, even once the swipe leaves the history.
    const left = swipeDeck(right, settings, 'Maybe C', 'left').deck;
    expect(left.cards.filter((c) => c.name === 'Maybe C').map((c) => [c.board, c.passed])).toEqual([['maybe', true]]);
    expect(maybeCandidates({ ...left, history: [], skips: {}, skipped: [] }, deckStats(left), id).map((c) => c.name)).not.toContain('Maybe C');
    expect(wantedCards(left, null).map((w) => w.name)).not.toContain('Maybe C');
    expect(maybeCandidates(left, deckStats(left), id)).toEqual([]);
  });

  it('a card you just sent to the Maybe pile does not come straight back', () => {
    const d = withSpells(55);
    const up = swipeDeck(d, settings, 'Grow 70', 'up').deck; // an ordinary feed card, into the pile
    expect(maybeCandidates(up, deckStats(up), id).map((c) => c.name)).not.toContain('Grow 70');
    // After a rest it can come back for a decision.
    let later = up;
    const others = spells.slice(55).map((c) => c.name).filter((n) => n !== 'Grow 70').slice(0, tuning.maybeFeed.rest);
    for (const n of others) later = swipeDeck(later, settings, n, 'left').deck;
    expect(maybeCandidates(later, deckStats(later), id).map((c) => c.name)).toContain('Grow 70');
  });

  it('undo puts a skipped or added Maybe card back in the pile', () => {
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Green Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: id });
    s.updateDeck({ cards: withSpells(55).cards });
    const get = () => useStore.getState().decks.find((x) => x.id === d.id)!;
    const boards = (n: string) => get().cards.filter((c) => c.name === n).map((c) => c.board);
    s.swipe('Maybe A', 'left');
    expect(boards('Maybe A')).toEqual(['maybe']);
    s.undo();
    expect(boards('Maybe A')).toEqual(['maybe']);
    expect(get().cards.find((c) => c.name === 'Maybe A')!.passed).toBeUndefined();
    // Only taking it out by hand empties the pile, and that undoes too.
    s.removeCard('Maybe A', 'maybe');
    expect(boards('Maybe A')).toEqual([]);
    s.undo();
    expect(boards('Maybe A')).toEqual(['maybe']);
    s.swipe('Maybe B', 'right');
    expect(boards('Maybe B')).toEqual(['main']);
    s.undo();
    expect(boards('Maybe B')).toEqual(['maybe']);
    expect(maybeCandidates(get(), deckStats(get()), id).map((c) => c.name).sort()).toEqual(['Maybe A', 'Maybe B', 'Maybe C']);
  });
});

describe('Default spice', () => {
  it('new decks start at Medium; older decks that never set one stay at Mild', () => {
    const d = useStore.getState().createDeck({ commanders: ['Green Cmdr'] });
    expect(d.spice).toBe(3);
    expect(tuning.spice.levels[spiceLevel(d)].label).toBe('Medium');
    expect(spiceLevel(deck())).toBe(2);
    expect(useStore.getState().createDeck({ commanders: ['Green Cmdr'], spice: 5 }).spice).toBe(5);
  });
});
